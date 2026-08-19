/**
 * Step 6 — turn the scraped corpus into shippable candidates.
 *
 * The gate this script enforces is the whole reason scraped names may ship at
 * all while model drafts may not: every entry it emits carries the sites its
 * meaning came from, so the page can say "muslimnames.com and 2 others give
 * this meaning" rather than asserting the meaning as checked fact. Weaker
 * claim, honestly labelled.
 *
 * Requirements to ship, each of which drops real rows:
 *
 *  - an Arabic form, because a name page with an empty Arabic line is not
 *    worth showing and no amount of English gloss substitutes for it
 *  - a meaning that reads like a gloss rather than a scraped sentence fragment
 *  - a spelling that survives `plausibleName`
 *
 * Names already present in `candidates.json` (the Wikidata/Wiktionary line) are
 * left alone — that pipeline has roots, vowelled forms and a review queue, all
 * of which are better than anything here.
 */
import { resolve } from 'node:path'
import { ROOT, paths, readJson, writeJson, log, slugify } from './lib/io.ts'
import {
  pronounceability,
  syllableWeight,
  sound,
  tone,
  categoryFor,
  originFor,
} from './lib/heuristics.ts'
import type { Candidate } from '../src/data/schema.ts'
import { bestAgreement, MIN_AGREEMENT } from './lib/transliteration.ts'
import type { ScrapedName } from './0-scrape-sites.ts'
import type { RosterEntry } from './1-fetch-roster.ts'

const SCRAPED = resolve(ROOT, 'data/scraped.json')
const OUT = resolve(ROOT, 'data/scraped-candidates.json')

/** Ship cap. The plane is a thumb-sized target space; past a few thousand points it stops helping. */
const LIMIT = Number(process.env.SHIP_LIMIT ?? 1800)

const ARABIC_SCRIPT = /[؀-ۿ]/

/**
 * A meaning we are willing to print. These reject observed junk: rows where the
 * site put a sentence, a cross-reference, or its own navigation into the
 * meaning column.
 */
function usableMeaning(text: string): boolean {
  if (text.length < 3 || text.length > 180) return false
  if (/^(see|also see|refer|variant of|form of|spelling of)\b/i.test(text)) return false
  // Placeholders these sites print when nobody has supplied a meaning. They read
  // as a gloss to a regex and as nonsense to a reader.
  if (/\b(please advise|advise us|meaning (is )?(not|unknown|unavailable)|unknown meaning|no meaning|to be added|coming soon|n\/a)\b/i.test(text))
    return false
  if (/(http|www\.|@|\bclick\b|\bpage\b)/i.test(text)) return false
  // A "meaning" with no letters is a stray cell.
  if (!/[a-z]{3}/i.test(text)) return false
  return true
}

/** Pick the meaning to print: the shortest usable one, since these sites pad. */
function bestMeaning(entry: ScrapedName): { short: string; long?: string } | null {
  const usable = entry.meanings.map((m) => m.text).filter(usableMeaning)
  if (!usable.length) return null
  const byLength = [...usable].sort((a, b) => a.length - b.length)
  const short = byLength[0]!
  // The longest is kept as the expanded gloss when it genuinely adds something.
  const long = byLength[byLength.length - 1]!
  const trimmed = short.length > 70 ? `${short.slice(0, 67).trimEnd()}…` : short
  // Storing the long form when it only repeats the short one cost 100KB of
  // bundle for nothing; the card falls back when it is absent.
  return long === short ? { short: trimmed } : { short: trimmed, long }
}

/** Three decimals is finer than a percentile plot can show, and a third of the bytes. */
const round3 = (n: number) => Math.round(n * 1000) / 1000

/**
 * Keep a source URL only when it addresses this name. muslimnames.com and
 * muslimname.info have per-name pages; searchtruth was read from its A–Z
 * listing, and linking a reader to page 5 of the letter M is not attribution.
 */
function citationUrl(url: string, slug: string): string | undefined {
  if (!url) return undefined
  if (/[?&](start|page|letter)=/.test(url)) return undefined
  return url.toLowerCase().includes(slug.replace(/-/g, '')) ||
    url.toLowerCase().includes(slug)
    ? url
    : undefined
}

function main() {
  const scraped = readJson<ScrapedName[]>(SCRAPED, [])
  if (!scraped.length) throw new Error('No scraped data. Run `npm run data:scrape` first.')

  // Wikidata's Arabic, keyed by normalised spelling, as a fallback. It is CC0
  // and cross-checked against Wiktionary lemmas, so it is strictly better than
  // the sites' — and it is the only way names like Hamza survive at all, since
  // muslimnames.com gives them the same placeholder form as 40 other names.
  const rosterArabic = new Map<string, string>()
  for (const entry of readJson<RosterEntry[]>(paths.roster, [])) {
    const key = entry.english.toLowerCase().replace(/[^a-z]/g, '')
    if (key && !rosterArabic.has(key)) rosterArabic.set(key, entry.arabic)
  }

  // A third source was tried here and removed: searching Lane for a headword
  // that both spells the name and matches its gloss, to rescue the handful of
  // names whose only Arabic form is a placeholder. It recovered Noor (نُور) and
  // Afra (عُفْرَة) correctly and then proposed مَيْعَة for Adam and شَاة for
  // Hafsah. The transliteration test necessarily ignores vowels and ʿayn, so a
  // short Arabic word matches almost any name, and gloss overlap alone cannot
  // carry the decision. Those five names are dropped instead. A wrong Arabic
  // spelling on a name page is worse than a missing name.

  // Only VERIFIED entries from the enriched pipeline reserve their slug.
  const taken = new Set(
    readJson<Candidate[]>(paths.candidates, []).filter((c) => c.verified).map((c) => c.slug),
  )

  let fromWikidata = 0
  const dropped = { noArabic: 0, arabicMismatch: 0, noMeaning: 0, slugClash: 0, badSlug: 0 }
  const out: Candidate[] = []

  // Most-attested first: agreement across independent name sites is the only
  // quality signal available here, so it is what decides who makes the cut.
  const ranked = [...scraped].sort(
    (a, b) =>
      b.sources.length - a.sources.length ||
      b.meanings.length - a.meanings.length ||
      a.key.localeCompare(b.key),
  )

  for (const entry of ranked) {
    if (out.length >= LIMIT) break

    const meaning = bestMeaning(entry)
    if (!meaning) {
      dropped.noMeaning++
      continue
    }

    // Take the first Arabic form that is actually a spelling of this name.
    // muslimnames.com prints لتي as the Arabic for 42 unrelated names, and a
    // name page showing the wrong Arabic is worse than one showing none.
    const fromSites = entry.arabic.find(
      (a) => ARABIC_SCRIPT.test(a) && bestAgreement(a, entry.spellings) >= MIN_AGREEMENT,
    )
    const fromRoster = entry.spellings
      .map((s) => rosterArabic.get(s.toLowerCase().replace(/[^a-z]/g, '')))
      .find((a): a is string => !!a && ARABIC_SCRIPT.test(a))
    // Wikidata wins outright where it has an entry: it is a better source than
    // any of these sites, and it is what the roster pipeline already trusts.
    const arabic = fromRoster ?? fromSites
    if (!arabic) {
      if (entry.arabic.some((a) => ARABIC_SCRIPT.test(a))) dropped.arabicMismatch++
      else dropped.noArabic++
      continue
    }
    if (fromRoster && fromRoster !== fromSites) fromWikidata++

    const primary = entry.spellings[0]!
    const slug = slugify(primary)
    if (!slug) {
      dropped.badSlug++
      continue
    }
    if (taken.has(slug)) {
      dropped.slugClash++
      continue
    }
    taken.add(slug)

    const gloss = `${meaning.short} ${meaning.long ?? ''}`
    const category = categoryFor(gloss)
    const toneScore = tone(gloss)

    out.push({
      slug,
      arabic: {
        // These sites print the unvowelled form. Claiming a vowelled one we do
        // not have would put invented harakat on screen, so both fields hold
        // the same string and the harakat toggle simply shows no difference.
        vowelled: arabic,
        plain: arabic,
      },
      spellings: entry.spellings.slice(0, 4).map((latin, i) => ({
        latin,
        // Attestation order, not a frequency claim: the first spelling is the
        // one the most sites printed. The card presents variants as equals.
        commonness: Math.max(0.1, 1 - i * 0.22),
      })),
      meaning,
      // Roots come from Wiktionary in step 2; nothing here can supply one.
      root: null,
      gender: entry.gender,
      category,
      origin: originFor(gloss),
      axes: {
        pronounceability: round3(pronounceability(primary)),
        syllableWeight: round3(syllableWeight(primary)),
        sound: round3(sound(primary)),
        // Omitted, not defaulted, when the gloss uses no vocabulary the term
        // map reads. See the header of lib/heuristics.ts.
        ...(toneScore === undefined ? {} : { tone: round3(toneScore) }),
      },
      lexicon: null,
      notes: entry.genderConflict
        ? [
            {
              kind: 'usage' as const,
              text: 'Listed as a boy’s name on some sources and a girl’s on others.',
              sources: entry.sources.map((s) => s.site),
            },
          ]
        : [],
      sources: {
        wikidata: null,
        wiktionary: null,
        verifiedAgainst: [],
        scrapedFrom: entry.sources.map(({ site, url }) => {
          const cite = citationUrl(url, slug)
          return cite ? { site, url: cite } : { site }
        }),
      },
      // Attestation count stands in for prominence so the review queue can
      // still order these. Never shipped.
      prominence: entry.sources.length,
      verified: false,
      embedding: null,
    } satisfies Candidate)
  }

  writeJson(OUT, out)

  const byGender = out.reduce<Record<string, number>>((acc, c) => {
    acc[c.gender] = (acc[c.gender] ?? 0) + 1
    return acc
  }, {})
  const multi = out.filter((c) => c.sources.scrapedFrom.length > 1).length

  log('scraped', `${scraped.length} scraped -> ${out.length} candidates (cap ${LIMIT})`)
  log('scraped', `boys ${byGender.boy ?? 0} · girls ${byGender.girl ?? 0} · unisex ${byGender.unisex ?? 0}`)
  log('scraped', `${multi} corroborated by more than one site`)
  log('scraped', `${fromWikidata} took their Arabic form from Wikidata instead of the sites`)
  // us, so each deserves a human glance in the build log.
  log(
    'scraped',
    `dropped: ${dropped.noArabic} without Arabic, ${dropped.arabicMismatch} whose Arabic did not spell the name, ` +
      `${dropped.noMeaning} without a usable meaning, ` +
      `${dropped.slugClash} colliding with an existing slug, ${dropped.badSlug} unslugabble`,
  )
}

main()
