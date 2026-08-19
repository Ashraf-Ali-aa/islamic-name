import { paths, readJson } from './io.ts'
import type { RosterEntry } from '../1-fetch-roster.ts'
import type { Etymology } from '../2-fetch-etymology.ts'

/**
 * Which names are in scope, and in what order.
 *
 * Two filters and one ordering rule, all of which exist because of something the
 * data actually did:
 *
 *  - PRECISION. The broad Wikidata query admits any name with an Arabic
 *    rendering, which is how Jessica, Maria and Eva reached the top of the
 *    queue. A name qualifies only if Wikidata asserts an Arabic native label or
 *    Wiktionary has an actual Arabic lemma for it.
 *
 *  - BALANCE. Prominence is dominated by documented historical figures, who are
 *    overwhelmingly men: the top 150 by raw prominence is 130 boys to 20 girls.
 *    Selection is therefore stratified by gender, ranked within each.
 */
export interface Selection {
  entry: RosterEntry
  etymology: Etymology | undefined
}

export function loadSelection(limit: number): {
  selected: Selection[]
  stats: { roster: number; qualified: number; perGender: number; unisexShare: number }
} {
  const roster = readJson<RosterEntry[]>(paths.roster, [])
  if (!roster.length) throw new Error('No roster. Run `npm run data:roster` first.')

  const etymology = new Map(readJson<Etymology[]>(paths.etymology, []).map((e) => [e.slug, e]))

  const qualified = roster.filter((entry) => {
    const ety = etymology.get(entry.slug)
    // A European borrowing is disqualified however it got here — مارسيل has a
    // perfectly real Arabic Wiktionary section, and is not an Islamic name.
    if (ety?.borrowedFrom) return false
    if (ety?.isTransliterationStub) return false
    if (entry.strictArabic) return true
    return ety?.isArabicLemma ?? false
  })

  const pools = {
    boy: qualified.filter((e) => e.gender === 'boy'),
    girl: qualified.filter((e) => e.gender === 'girl'),
    unisex: qualified.filter((e) => e.gender === 'unisex'),
  }

  // Unisex names appear on both planes, so they get their own slice rather than
  // competing against either gender's budget.
  const unisexShare = Math.min(pools.unisex.length, Math.round(limit * 0.1))
  const perGender = Math.floor((limit - unisexShare) / 2)

  const selected = [
    ...pools.boy.slice(0, perGender),
    ...pools.girl.slice(0, perGender),
    ...pools.unisex.slice(0, unisexShare),
  ].map((entry) => ({ entry, etymology: etymology.get(entry.slug) }))

  return {
    selected,
    stats: { roster: roster.length, qualified: qualified.length, perGender, unisexShare },
  }
}
