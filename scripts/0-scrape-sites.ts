/**
 * Step 0 — scrape the five name sites the project was pointed at.
 *
 * This is a SEPARATE corpus from the Wikidata roster, and it stays separate on
 * purpose. The roster is CC0 and its Arabic forms are cross-checked against
 * Wiktionary lemmas; these sites are user-contributed name lists whose meanings
 * carry no provenance and whose licences are all-rights-reserved. Mixing them
 * into `roster.json` would launder one into the other. So:
 *
 *  - output lands in its own file, `data/scraped.json`
 *  - every entry keeps the exact URL it came from, per source
 *  - nothing from here is ever `verified: true`
 *
 * Only the five hosts below are ever requested. There is no link-following, so
 * an ad or an outbound link on any of these pages cannot pull the crawl
 * elsewhere: the URL list is computed up front from known path patterns.
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { ROOT, log, sleep, writeJson } from './lib/io.ts'

/** The complete allow-list. A URL not matching one of these is never fetched. */
const ALLOWED_HOSTS = new Set([
  'muslimnames.com',
  'www.muslimname.info',
  'humanappeal.org.uk',
  'earabiclearning.com',
  'www.searchtruth.com',
])

const UA =
  'islamic-name-dataset/0.1 (+https://github.com/Ashraf-Ali-aa/islamic-name; baby-name corpus research; contact via repo issues)'

const CACHE_DIR = resolve(ROOT, 'data/.scrape-cache')
const LETTERS = 'abcdefghijklmnopqrstuvwxyz'.split('')

export type Gender = 'boy' | 'girl' | 'unisex'

export interface ScrapedRecord {
  /** As printed on the page, before any normalisation. */
  latin: string
  arabic: string | null
  meaning: string
  gender: Gender
  site: string
  url: string
}

export interface ScrapedName {
  /** Normalised key: lowercase, unaccented, punctuation-free. */
  key: string
  /** Every distinct printed spelling seen, most-attested first. */
  spellings: string[]
  arabic: string[]
  /** One meaning per site, so disagreement stays visible rather than averaged. */
  meanings: { site: string; text: string }[]
  gender: Gender
  /** Set when sites disagreed on gender and the tie was resolved to unisex. */
  genderConflict: boolean
  /**
   * Site and the page on that site, as PAIRS. These were once two parallel
   * arrays deduped independently, which silently paired each site with another
   * site's URL — a citation pointing at the wrong publisher is worse than no
   * citation, so the pairing is structural now and cannot drift again.
   */
  sources: { site: string; url: string }[]
}

// ---------------------------------------------------------------------------
// fetching
// ---------------------------------------------------------------------------

/**
 * Every page is cached to disk on first fetch. Re-running the parsers — which
 * is most of the iteration — then costs nothing and sends no traffic. The cache
 * is gitignored; it is a build artefact, not data.
 */
async function getPage(url: string): Promise<string> {
  const host = new URL(url).hostname
  if (!ALLOWED_HOSTS.has(host)) throw new Error(`refusing to fetch off-list host: ${host}`)

  mkdirSync(CACHE_DIR, { recursive: true })
  const cacheFile = resolve(CACHE_DIR, `${createHash('sha1').update(url).digest('hex')}.html`)
  if (existsSync(cacheFile)) return readFileSync(cacheFile, 'utf8')

  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow' })
      if (res.status === 404) {
        writeFileSync(cacheFile, '')
        return ''
      }
      if (res.status === 429 || res.status >= 500) {
        const wait = Math.min(30_000, 2 ** attempt * 1200)
        log('scrape', `${res.status} on ${url} — waiting ${Math.round(wait / 1000)}s`)
        await sleep(wait)
        continue
      }
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`)
      const body = await res.text()
      writeFileSync(cacheFile, body)
      // These are small independent sites, not CDN-fronted infrastructure. The
      // pause is what keeps a few thousand page reads from looking like an
      // attack on someone's shared host.
      await sleep(400)
      return body
    } catch (err) {
      if (attempt === 4) {
        log('scrape', `giving up on ${url}: ${(err as Error).message}`)
        return ''
      }
      await sleep(2 ** attempt * 1200)
    }
  }
  return ''
}

// ---------------------------------------------------------------------------
// html helpers
// ---------------------------------------------------------------------------

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  rsquo: '’',
  lsquo: '‘',
  ldquo: '“',
  rdquo: '”',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  eacute: 'é',
}

function decode(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, d) => String.fromCodePoint(parseInt(d, 16)))
    .replace(/&([a-z]+);/gi, (m, name) => ENTITIES[name.toLowerCase()] ?? m)
}

function text(html: string): string {
  return decode(html.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()
}

// ---------------------------------------------------------------------------
// cleaning
// ---------------------------------------------------------------------------

const ARABIC_SCRIPT = /[؀-ۿݐ-ݿ]/

/**
 * Reject the things that are not names. Each pattern here was added against an
 * observed row, not imagined: nav labels, "Read more", numbered list residue,
 * and rows where the site printed a whole sentence into the name column.
 */
function plausibleName(latin: string): boolean {
  if (latin.length < 2 || latin.length > 34) return false
  if (!/^[A-Za-z]/.test(latin)) return false
  if (!/^[A-Za-z' ’ʿʼ.\-]+$/.test(latin)) return false
  if (latin.split(/\s+/).length > 4) return false
  if (/\b(name|meaning|click|here|more|page|next|list|search|home|baby|muslim|islamic)\b/i.test(latin))
    return false
  return true
}

function cleanMeaning(raw: string): string {
  let m = text(raw)
  // Lists render the separator as part of the cell on several of these sites.
  m = m.replace(/^[—–\-:,;\s]+/, '').replace(/[\s.,;]+$/, '')
  m = m.replace(/^(?:with\s+the\s+)?meaning\s+/i, '')
  m = m.replace(/\s*\(?\bclick here\b.*$/i, '')
  return m.trim()
}

/** Strip a parenthetical variant — "Eman (Iman)" — and return both forms. */
function splitVariants(raw: string): string[] {
  const out: string[] = []
  const cleaned = decode(raw).replace(/\s+/g, ' ').trim()
  const paren = cleaned.match(/^(.+?)\s*[([](.+?)[)\]]\s*$/)
  if (paren) {
    out.push(paren[1]!.trim(), paren[2]!.trim())
  } else {
    out.push(cleaned)
  }
  return out
    .flatMap((v) => v.split(/\s*\/\s*/))
    .map((v) => v.replace(/[\s.,;:]+$/, '').trim())
    .filter(Boolean)
}

function normaliseKey(latin: string): string {
  return latin
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’ʿʼ`]/g, '')
    .replace(/[^a-z]+/g, '')
}

function cleanArabic(raw: string): string | null {
  const a = text(raw).replace(/[[\]]/g, '').trim()
  return a && ARABIC_SCRIPT.test(a) ? a : null
}

// ---------------------------------------------------------------------------
// per-site scrapers
// ---------------------------------------------------------------------------

function push(out: ScrapedRecord[], rec: Omit<ScrapedRecord, 'latin'> & { latin: string }) {
  for (const latin of splitVariants(rec.latin)) {
    if (!plausibleName(latin)) continue
    if (!rec.meaning) continue
    out.push({ ...rec, latin })
  }
}

/** muslimnames.com — A–Z index pages, 30 rows each, `?page=N`. Richest source: it prints Arabic. */
async function scrapeMuslimNames(): Promise<ScrapedRecord[]> {
  const out: ScrapedRecord[] = []
  const ROW =
    /<div class="name_row">\s*<a href="([^"]*)"[^>]*class="name_(boys|girls)"[^>]*>([^<]*)<\/a>\s*(?:<b class="name_arabic">([^<]*)<\/b>)?\s*<br>\s*([\s\S]*?)<\/div>/g

  for (const gender of ['boy', 'girl'] as const) {
    for (const letter of LETTERS) {
      const base = `https://muslimnames.com/${gender}-names-${letter}`
      const first = await getPage(base)
      if (!first) continue
      // The page prints the full pager, so the last page number is knowable
      // without walking forward one page at a time.
      const pages = [...first.matchAll(/\?page=(\d+)"/g)].map((m) => Number(m[1]))
      const last = pages.length ? Math.max(...pages) : 1

      for (let page = 1; page <= last; page++) {
        const url = page === 1 ? base : `${base}?page=${page}`
        const html = page === 1 ? first : await getPage(url)
        if (!html) continue
        for (const m of html.matchAll(ROW)) {
          push(out, {
            latin: text(m[3]!),
            arabic: m[4] ? cleanArabic(m[4]) : null,
            meaning: cleanMeaning(m[5]!),
            gender: m[2] === 'boys' ? 'boy' : 'girl',
            site: 'muslimnames.com',
            url: m[1] || url,
          })
        }
      }
      log('scrape', `muslimnames ${gender} ${letter}: ${last} page(s), running total ${out.length}`)
    }
  }
  return out
}

/** muslimname.info — one page per letter per gender; the meaning is in the cell's title attribute. */
async function scrapeMuslimNameInfo(): Promise<ScrapedRecord[]> {
  const out: ScrapedRecord[] = []
  const ROW = /<td rel="tooltip" title="([^"]*)">\s*<a href="\/meaning\/of\/([^"]*)">([^<]*)<\/a>/g

  for (const [gender, seg] of [
    ['boy', 'Boy'],
    ['girl', 'Girl'],
  ] as const) {
    for (const letter of LETTERS) {
      const url = `https://www.muslimname.info/babyname/startingWith/${letter.toUpperCase()}-${seg}`
      const html = await getPage(url)
      if (!html) continue
      let n = 0
      for (const m of html.matchAll(ROW)) {
        push(out, {
          latin: text(m[3]!),
          arabic: null,
          meaning: cleanMeaning(m[1]!),
          gender,
          site: 'muslimname.info',
          url: `https://www.muslimname.info/meaning/of/${m[2]}`,
        })
        n++
      }
      log('scrape', `muslimname.info ${gender} ${letter}: ${n} rows`)
    }
  }
  return out
}

/** searchtruth.com — `?ntype=m|f&find=2&letter=X&start=N`, 25 rows a page. */
async function scrapeSearchTruth(): Promise<ScrapedRecord[]> {
  const out: ScrapedRecord[] = []
  const ROW =
    /<td itemprop="name">\s*<a href="[^"]*">([^<]*)<\/a>\s*<\/td>\s*<td itemprop="description">\s*([\s\S]*?)<\/td>/g

  for (const [gender, ntype] of [
    ['boy', 'm'],
    ['girl', 'f'],
  ] as const) {
    for (const letter of LETTERS) {
      const base = `https://www.searchtruth.com/baby_names/names.php?ntype=${ntype}&find=2&letter=${letter.toUpperCase()}`
      const first = await getPage(base)
      if (!first) continue
      const starts = [...first.matchAll(/&start=(\d+)/g)].map((m) => Number(m[1]))
      const lastStart = starts.length ? Math.max(...starts) : 0

      for (let start = 0; start <= lastStart; start += 25) {
        const url = start === 0 ? base : `${base}&start=${start}`
        const html = start === 0 ? first : await getPage(url)
        if (!html) continue
        for (const m of html.matchAll(ROW)) {
          push(out, {
            latin: text(m[1]!),
            arabic: null,
            meaning: cleanMeaning(m[2]!),
            gender,
            site: 'searchtruth.com',
            url,
          })
        }
      }
      log('scrape', `searchtruth ${gender} ${letter}: through start=${lastStart}, total ${out.length}`)
    }
  }
  return out
}

/**
 * Slice an article into gendered regions by its own headings, so a name is
 * filed by the section it sits under rather than by a guess.
 */
function genderRegions(html: string, fallback: Gender): { start: number; end: number; gender: Gender }[] {
  const marks: { at: number; gender: Gender }[] = []
  for (const m of html.matchAll(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/g)) {
    const t = text(m[1]!)
    const gender: Gender | null = /\bunisex\b/i.test(t)
      ? 'unisex'
      : /\b(girl|female|daughter)/i.test(t)
        ? 'girl'
        : /\b(boy|male|son)/i.test(t)
          ? 'boy'
          : null
    if (gender) marks.push({ at: m.index!, gender })
  }
  if (!marks.length) return [{ start: 0, end: html.length, gender: fallback }]
  return marks.map((mark, i) => ({
    start: mark.at,
    end: i + 1 < marks.length ? marks[i + 1]!.at : html.length,
    gender: mark.gender,
  }))
}

/** An editorial article: `<strong>Name</strong> — meaning` bullets, plus Name/Meaning tables. */
function scrapeArticle(
  html: string,
  site: string,
  url: string,
  fallback: Gender,
): ScrapedRecord[] {
  const out: ScrapedRecord[] = []
  // The FAQ and footer repeat name words in prose; cutting there avoids them.
  const body = html.split(/<h2[^>]*>[^<]*(?:FAQ|Featured Stories|Related Articles)/i)[0] ?? html

  for (const region of genderRegions(body, fallback)) {
    const seg = body.slice(region.start, region.end)

    for (const li of seg.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)) {
      const m = li[1]!.match(/<strong[^>]*>([\s\S]*?)<\/strong>([\s\S]*)/)
      if (!m) continue
      push(out, {
        latin: text(m[1]!),
        arabic: cleanArabic(m[1]!),
        meaning: cleanMeaning(m[2]!),
        gender: region.gender,
        site,
        url,
      })
    }

    for (const row of seg.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
      const cells = [...row[1]!.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map((c) => text(c[1]!))
      if (cells.length < 2) continue
      const latin = cells[0]!
      // The last cell is the meaning; a middle "Origin" column is dropped.
      const meaning = cells[cells.length - 1]!
      if (/^name$/i.test(latin)) continue
      push(out, {
        latin,
        arabic: cleanArabic(cells[0]!),
        meaning: cleanMeaning(meaning),
        gender: region.gender,
        site,
        url,
      })
    }
  }
  return out
}

async function scrapeHumanAppeal(): Promise<ScrapedRecord[]> {
  const url = 'https://humanappeal.org.uk/news/2026/03/most-popular-muslim-baby-names'
  const html = await getPage(url)
  const rows = scrapeArticle(html, 'humanappeal.org.uk', url, 'unisex')
  log('scrape', `humanappeal: ${rows.length} rows`)
  return rows
}

async function scrapeEArabic(): Promise<ScrapedRecord[]> {
  const url = 'https://earabiclearning.com/blog/2025/06/islamic-baby-girl-names/'
  const html = await getPage(url)
  // The whole article is girl names; its H2s are thematic, not gendered.
  const rows = scrapeArticle(html, 'earabiclearning.com', url, 'girl').map((r) => ({
    ...r,
    gender: 'girl' as const,
  }))
  log('scrape', `earabiclearning: ${rows.length} rows`)
  return rows
}

// ---------------------------------------------------------------------------
// dedupe
// ---------------------------------------------------------------------------

/**
 * Merge on the normalised key, so "Aaliyah", "Aliyah" and "'Aliyah" collapse
 * while genuinely different names stay apart. Nothing is discarded in the
 * merge: every spelling, meaning and source URL is carried onto the survivor,
 * because which of them is right is a question for review, not for this script.
 */
function dedupe(records: ScrapedRecord[]): ScrapedName[] {
  const byKey = new Map<string, ScrapedRecord[]>()
  for (const rec of records) {
    const key = normaliseKey(rec.latin)
    if (key.length < 2) continue
    const bucket = byKey.get(key)
    if (bucket) bucket.push(rec)
    else byKey.set(key, [rec])
  }

  const out: ScrapedName[] = []
  for (const [key, group] of byKey) {
    const spellingCount = new Map<string, number>()
    for (const r of group) spellingCount.set(r.latin, (spellingCount.get(r.latin) ?? 0) + 1)
    const spellings = [...spellingCount.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([s]) => s)

    const votes = { boy: 0, girl: 0, unisex: 0 }
    for (const r of group) votes[r.gender]++
    // A name attested as both is unisex — that is what the disagreement means.
    const gendered = votes.boy > 0 && votes.girl > 0
    const gender: Gender = gendered
      ? 'unisex'
      : votes.unisex >= Math.max(votes.boy, votes.girl)
        ? 'unisex'
        : votes.boy > votes.girl
          ? 'boy'
          : 'girl'

    // One meaning per site: the longest that site offered, as the short ones
    // are usually a truncated repeat of it.
    const bySite = new Map<string, string>()
    for (const r of group) {
      const prev = bySite.get(r.site)
      if (!prev || r.meaning.length > prev.length) bySite.set(r.site, r.meaning)
    }

    // One URL per site: the first page on that site that mentioned this name.
    const urlBySite = new Map<string, string>()
    for (const r of group) if (!urlBySite.has(r.site)) urlBySite.set(r.site, r.url)

    out.push({
      key,
      spellings,
      arabic: [...new Set(group.map((r) => r.arabic).filter((a): a is string => !!a))],
      meanings: [...bySite.entries()].map(([site, text]) => ({ site, text })),
      gender,
      genderConflict: gendered,
      sources: [...urlBySite.entries()]
        .map(([site, url]) => ({ site, url }))
        .sort((a, b) => a.site.localeCompare(b.site)),
    })
  }

  return out.sort(
    (a, b) => b.sources.length - a.sources.length || a.key.localeCompare(b.key),
  )
}

// ---------------------------------------------------------------------------

async function main() {
  const only = process.env.ONLY?.split(',').map((s) => s.trim())
  const jobs: [string, () => Promise<ScrapedRecord[]>][] = [
    ['muslimnames', scrapeMuslimNames],
    ['muslimname-info', scrapeMuslimNameInfo],
    ['searchtruth', scrapeSearchTruth],
    ['humanappeal', scrapeHumanAppeal],
    ['earabiclearning', scrapeEArabic],
  ]

  const records: ScrapedRecord[] = []
  for (const [id, run] of jobs) {
    if (only && !only.includes(id)) continue
    const rows = await run()
    log('scrape', `${id}: ${rows.length} usable rows`)
    records.push(...rows)
  }

  const names = dedupe(records)
  const multi = names.filter((n) => n.sources.length > 1).length
  writeJson(resolve(ROOT, 'data/scraped.json'), names)

  log('scrape', `${records.length} rows -> ${names.length} distinct names`)
  log('scrape', `${multi} attested by more than one site`)
  for (const site of new Set(records.map((r) => r.site))) {
    log('scrape', `  ${site}: ${records.filter((r) => r.site === site).length} rows`)
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
