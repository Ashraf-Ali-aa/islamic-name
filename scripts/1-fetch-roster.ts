/**
 * Step 1 — assemble the candidate roster from Wikidata.
 *
 * Wikidata rather than scraping: it is CC0, has a public SPARQL endpoint, needs
 * no ToS gymnastics, and already carries the Arabic label and a gender class.
 * It also carries two *observed* signals — Wikipedia sitelinks and how many
 * people in Wikidata bear the name — which order the review queue.
 *
 * That prominence signal never reaches the client. It measures famous historical
 * figures, not babies born last year, and shipping it would invite users to read
 * it as a popularity statistic. It exists only to decide what gets verified first.
 */
import { paths, politeFetch, writeJson, slugify, log, chunk, sleep } from './lib/io.ts'

const ENDPOINT = 'https://query.wikidata.org/sparql'

const NAME_CLASSES = {
  boy: 'Q12308941', // male given name
  girl: 'Q11879590', // female given name
  unisex: 'Q3409032', // unisex given name
} as const

const ARABIC_LANG = 'Q13955' // "language of work or name" = Arabic

/**
 * Two ways an item declares itself an Arabic name, and both are needed.
 *
 * The obvious one — a native label (P1705) tagged `ar` — misses Yusuf, Maryam,
 * Fatima, Omar, Layla and Bilal, because those items tag P1705 as `mul` and
 * store the LATIN transliteration in it. Requiring P407 = Arabic catches them,
 * and their Arabic-language rdfs:label supplies the script form.
 */
const ROSTER_QUERY = `
SELECT ?item ?itemLabel ?native ?arLabel ?class (COUNT(DISTINCT ?sitelink) AS ?sitelinks) WHERE {
  VALUES ?class { wd:${NAME_CLASSES.boy} wd:${NAME_CLASSES.girl} wd:${NAME_CLASSES.unisex} }
  ?item wdt:P31 ?class .
  {
    ?item wdt:P1705 ?native .
    FILTER(LANG(?native) = "ar")
  } UNION {
    ?item wdt:P407 wd:${ARABIC_LANG} .
  }
  OPTIONAL { ?item rdfs:label ?arLabel . FILTER(LANG(?arLabel) = "ar") }
  OPTIONAL { ?sitelink schema:about ?item . }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en" }
}
GROUP BY ?item ?itemLabel ?native ?arLabel ?class
ORDER BY DESC(?sitelinks)
`

/**
 * Bearer counts, batched over known items. An ungrouped count over every human
 * with a P735 statement times out on the public endpoint; VALUES keeps it cheap.
 */
function bearersQuery(qids: string[]): string {
  return `
SELECT ?item (COUNT(DISTINCT ?human) AS ?bearers) WHERE {
  VALUES ?item { ${qids.map((q) => `wd:${q}`).join(' ')} }
  ?human wdt:P735 ?item .
}
GROUP BY ?item
`
}

interface Binding {
  [key: string]: { value: string } | undefined
}

async function sparql(query: string): Promise<Binding[]> {
  // POST rather than a query string: WDQS treats long GET URLs less kindly, and
  // the bearer-count batches exceed comfortable URL lengths anyway.
  const res = await politeFetch(ENDPOINT, {
    method: 'POST',
    headers: {
      Accept: 'application/sparql-results+json',
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ query }).toString(),
  })
  const json = (await res.json()) as { results: { bindings: Binding[] } }
  return json.results.bindings
}

const qid = (uri: string) => uri.split('/').pop() ?? uri

const ARABIC_SCRIPT = /[\u0600-\u06FF]/

export interface RosterEntry {
  qid: string
  slug: string
  english: string
  arabic: string
  gender: 'boy' | 'girl' | 'unisex'
  sitelinks: number
  bearers: number
  prominence: number
  wikidata: string
  /**
   * True when the item states an Arabic-script native label (P1705@ar) — a
   * deliberate assertion that this is an Arabic name. False means it arrived via
   * the looser P407 route, which also admits European names that merely have an
   * Arabic rendering (Jessica, Maria, Eva all claim P407 = Arabic). Step 2 uses
   * an Arabic Wiktionary entry as the second opinion on those.
   */
  strictArabic: boolean
  /**
   * Two distinct names can flatten to the same slug — Ali (علي) and Aali (عالي)
   * are different names sharing a transliteration. The higher-prominence one
   * keeps the bare slug; the rest are suffixed and flagged so the reviewer
   * assigns a real slug rather than shipping `ali-2`.
   */
  needsSlugReview?: boolean
}

async function main() {
  log('roster', 'querying Wikidata for Arabic given names…')
  const rows = await sparql(ROSTER_QUERY)
  log('roster', `${rows.length} raw rows`)

  const byQid = new Map<string, RosterEntry>()
  for (const row of rows) {
    const uri = row.item?.value
    const english = row.itemLabel?.value
    const cls = row.class?.value
    // P1705@ar is the more deliberate statement, so it wins; the Arabic label is
    // the fallback that rescues the mul-tagged items.
    const nativeAr = row.native?.value
    const arabic =
      nativeAr && ARABIC_SCRIPT.test(nativeAr) ? nativeAr : row.arLabel?.value
    if (!uri || !english || !arabic || !cls) continue

    // Wikidata labels fall back to the Q-id when no English label exists.
    if (/^Q\d+$/.test(english)) continue
    // Some native labels are tagged `ar` but hold Latin text (e.g. "Sultan").
    // The language tag is not a guarantee about the script.
    if (!ARABIC_SCRIPT.test(arabic)) continue

    const id = qid(uri)
    const genderClass = qid(cls)
    const gender =
      genderClass === NAME_CLASSES.boy
        ? 'boy'
        : genderClass === NAME_CLASSES.girl
          ? 'girl'
          : 'unisex'

    const existing = byQid.get(id)
    // A later row may carry the stricter signal for an item already seen.
    if (existing && !existing.strictArabic && nativeAr && ARABIC_SCRIPT.test(nativeAr)) {
      existing.strictArabic = true
      existing.arabic = nativeAr
    }
    // An item asserted as both male and female given name is unisex in practice.
    if (existing && existing.gender !== gender) {
      existing.gender = 'unisex'
      continue
    }
    if (existing) continue

    byQid.set(id, {
      qid: id,
      slug: slugify(english),
      english,
      arabic,
      gender,
      strictArabic: Boolean(nativeAr && ARABIC_SCRIPT.test(nativeAr)),
      sitelinks: Number(row.sitelinks?.value ?? 0),
      bearers: 0,
      prominence: 0,
      wikidata: `https://www.wikidata.org/wiki/${id}`,
    })
  }

  // Wikidata holds redundant items for the same name (two Habibs, two Husseins).
  // Merge on the Arabic form, keeping the better-documented item.
  const byArabic = new Map<string, RosterEntry>()
  for (const entry of byQid.values()) {
    const key = `${entry.arabic}|${entry.gender}`
    const seen = byArabic.get(key)
    if (!seen || entry.sitelinks > seen.sitelinks) byArabic.set(key, entry)
  }
  const merged = byQid.size - byArabic.size
  if (merged > 0) log('roster', `merged ${merged} duplicate Wikidata items on identical Arabic forms`)

  const entries = [...byArabic.values()]
  log('roster', `${entries.length} distinct names; fetching bearer counts…`)

  for (const batch of chunk(entries, 200)) {
    const rows = await sparql(bearersQuery(batch.map((e) => e.qid)))
    const counts = new Map(
      rows.map((r) => [qid(r.item?.value ?? ''), Number(r.bearers?.value ?? 0)]),
    )
    for (const entry of batch) entry.bearers = counts.get(entry.qid) ?? 0
    log('roster', `bearer counts: ${batch.length} names`)
    await sleep(1200)
  }

  // Log-scaled so a handful of extremely well-documented names don't flatten the
  // rest of the queue into a tie at zero.
  for (const e of entries) {
    e.prominence = Math.log1p(e.sitelinks) * 2 + Math.log1p(e.bearers)
  }
  entries.sort((a, b) => b.prominence - a.prominence)

  // Slugs are the public URL and the join key for every later step, so they must
  // be unique. Assign after sorting: prominence decides who keeps the bare slug.
  const taken = new Set<string>()
  let conflicts = 0
  for (const entry of entries) {
    if (!taken.has(entry.slug)) {
      taken.add(entry.slug)
      continue
    }
    conflicts++
    entry.needsSlugReview = true
    let n = 2
    while (taken.has(`${entry.slug}-${n}`)) n++
    entry.slug = `${entry.slug}-${n}`
    taken.add(entry.slug)
  }
  if (conflicts > 0) {
    log('roster', `${conflicts} slug conflicts suffixed and flagged for review`)
  }

  writeJson(paths.roster, entries)
  const strict = entries.filter((e) => e.strictArabic).length
  log('roster', `wrote ${entries.length} names (${strict} with an Arabic native label) to ${paths.roster}`)
  log('roster', 'run `npm run data:etymology` next — it decides the rest on Wiktionary evidence')
  log('roster', `top of the review queue: ${entries.slice(0, 8).map((e) => e.english).join(', ')}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
