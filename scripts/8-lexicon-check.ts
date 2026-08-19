/**
 * Step 8 — check every candidate against Lane's Lexicon.
 *
 * This is the step that changes what the site is allowed to claim. Before it,
 * a meaning was "what five name sites say". After it, a meaning that Lane
 * corroborates is backed by the standard scholarly lexicon of classical Arabic,
 * quoted and cited.
 *
 * Three outcomes, and the distinction between them is the whole point:
 *
 *   AGREES     Lane has an entry for this spelling and his definition shares
 *              vocabulary with the sites'. Two independent sources agreeing on
 *              both the spelling and the sense is strong evidence the entry is
 *              right. These carry `verifiedAgainst: ["Lane's Lexicon"]`, gain
 *              Lane's root, and stop being labelled unchecked.
 *
 *   DIFFERS    Lane has an entry but says something else. Reported as a
 *              disagreement, showing both. NOT silently resolved: the scraped
 *              Arabic is sometimes wrong, so a mismatch can mean the sites
 *              mis-transliterated rather than that Lane contradicts them, and
 *              this script cannot tell which. No root is attached, because a
 *              homograph match would attach the wrong one.
 *
 *   ABSENT     Not in Lane. Most modern and non-Arabic names land here, and
 *              they stay exactly as they were: quoted, attributed, unchecked.
 *
 * Nothing here sets `verified: true`. That still means a human read the entry.
 * What this establishes is narrower and honestly labelled: the meaning has been
 * checked against a lexicon, and here is what the lexicon says.
 */
import { resolve } from 'node:path'
import { ROOT, readJson, writeJson, log } from './lib/io.ts'
import { bare } from './lib/buckwalter.ts'
import { buildRootIndex, deriveRoot } from './lib/root.ts'
import type { Lexicon, LexEntry } from './7-build-lexicon.ts'
import type { Candidate } from '../src/data/schema.ts'

const LEXICON = resolve(ROOT, 'data/lexicon.json')
const CANDIDATES = resolve(ROOT, 'data/scraped-candidates.json')

export const LANE = "Lane's Arabic-English Lexicon"

/**
 * Words too common to count as agreement. Without this, "a" and "of" corroborate
 * everything and the check passes for every name it looks at.
 */
const STOPWORDS = new Set([
  'the', 'and', 'that', 'with', 'for', 'from', 'his', 'her', 'its', 'one',
  'who', 'which', 'was', 'were', 'are', 'been', 'has', 'have', 'had', 'not',
  'also', 'such', 'like', 'thing', 'name', 'said', 'says', 'this', 'they',
  'them', 'him', 'she', 'above', 'below', 'used', 'more', 'most', 'very',
  'other', 'another', 'same', 'inf', 'pl', 'fem', 'masc', 'syn', 'contr',
])

/**
 * Loose stem: enough to make "worshiper" and "worshipper" the same word, and
 * "generous" and "generosity" the same word, without pulling in a stemmer.
 * Over-matching here would manufacture agreement, so it stops at six letters.
 */
function stem(word: string): string {
  const w = word.toLowerCase().replace(/[^a-z]/g, '')
  return w.length <= 6 ? w : w.slice(0, 6)
}

function contentWords(text: string): Set<string> {
  const out = new Set<string>()
  for (const w of text.match(/\b[a-zA-Z]{3,}\b/g) ?? []) {
    if (STOPWORDS.has(w.toLowerCase())) continue
    out.add(stem(w))
  }
  return out
}

function sharedWords(a: string, b: string): number {
  const left = contentWords(a)
  const right = contentWords(b)
  let shared = 0
  for (const w of left) if (right.has(w)) shared++
  return shared
}

/** How much of the site's gloss Lane's definition echoes, 0..1. */
function agreement(siteMeaning: string, laneGloss: string): number {
  const mine = contentWords(siteMeaning)
  if (!mine.size) return 0
  return sharedWords(siteMeaning, laneGloss) / mine.size
}

/**
 * Lane lists several senses per spelling. Pick the one that best matches what
 * the sites say — choosing which of a lexicon's senses applies to a name is
 * ordinary lexicography, not cherry-picking, and the alternative is showing the
 * longest sense whether or not it is the relevant one.
 */
function bestSense(
  entries: LexEntry[],
  siteMeaning: string,
): { entry: LexEntry; score: number } {
  let best = { entry: entries[0]!, score: agreement(siteMeaning, entries[0]!.gloss) }
  for (const entry of entries.slice(1)) {
    const score = agreement(siteMeaning, entry.gloss)
    if (score > best.score) best = { entry, score }
  }
  return best
}

/** Agreement on one content word out of a short gloss is real; noise is rarer than that. */
const AGREE_THRESHOLD = 0.25

/** Distinct content words a longer gloss must share with Lane to count. */
const LONG_GLOSS_SHARED = 2

function main() {
  const lexicon = readJson<Lexicon>(LEXICON, {})
  if (!Object.keys(lexicon).length) {
    throw new Error('No lexicon. Run `npm run data:lexicon` first.')
  }
  const candidates = readJson<Candidate[]>(CANDIDATES, [])
  if (!candidates.length) throw new Error('No candidates. Run `npm run data:scraped` first.')

  // Every root Lane attests, as the inventory a derived root must belong to.
  const attestedRoots = new Set<string>()
  for (const senses of Object.values(lexicon)) {
    for (const sense of senses) attestedRoots.add(sense.root.join(''))
  }
  const rootIndex = buildRootIndex(attestedRoots)

  const counts = { agrees: 0, differs: 0, absent: 0 }
  const roots = { lane: 0, derived: 0, none: 0 }

  for (const c of candidates) {
    const key = bare(c.arabic.plain)
    const entries = lexicon[key]

    if (!entries?.length) {
      counts.absent++
      c.lexicon = null
      c.sources.verifiedAgainst = []
      continue
    }


    // Scored against the SHORT gloss only. Including the long one diluted the
    // ratio — "Mahfuz: preserved, safe" against Lane's "kept, preserved,
    // guarded" is plain agreement, but a two-sentence site paragraph dropped
    // the shared fraction under any sane threshold and reported a conflict.
    const short = c.meaning?.short ?? ''
    if (!short) {
      counts.absent++
      c.lexicon = null
      continue
    }
    const { entry, score } = bestSense(entries, short)

    // The long gloss gets a second, count-based chance. Karim is the case that
    // forced it: short is "Giver", which Lane does not say, but the long gloss
    // "kind, generous, benevolent, noble…" shares two distinct content words
    // with Lane's "Generous; liberal; honourable: noble". A ratio over a long
    // gloss is always small; two independent words in common are not chance.
    const long = c.meaning?.long ?? ''
    const agrees =
      score >= AGREE_THRESHOLD ||
      (long.length > 0 && sharedWords(long, entry.gloss) >= LONG_GLOSS_SHARED)

    c.lexicon = {
      source: LANE,
      headword: entry.headword,
      gloss: entry.gloss,
      agrees,
    }

    if (agrees) {
      counts.agrees++
      // Lane's root, stated for this headword. The strongest kind there is.
      c.root = { letters: entry.root, latin: entry.root.join('-'), source: 'lane' }
      c.sources.verifiedAgainst = [LANE]
    } else {
      counts.differs++
      // A mismatch may mean the sites mis-transliterated, so Lane's root for
      // this headword is not trusted and the entry is not treated as checked.
      c.sources.verifiedAgainst = []
    }
  }

  // Second pass: anything still without a root gets one derived from its
  // spelling, checked against the roots Lane attests. This is what takes root
  // coverage from a tenth of the corpus to most of it — and root is half the
  // similarity blend, so it is also what makes "related names" work for the
  // scraped entries at all.
  for (const c of candidates) {
    if (c.root) {
      roots.lane++
      continue
    }
    const letters = deriveRoot(c.arabic.plain, rootIndex)
    if (letters) {
      c.root = { letters, latin: letters.join('-'), source: 'derived' }
      roots.derived++
    } else {
      // No attested Arabic root fits. Usually correct: names borrowed from
      // Hebrew, Persian or Turkish are outside the root system, and inventing
      // three letters for them would be a claim about morphology that is simply
      // untrue. They keep no root rather than a plausible-looking one.
      roots.none++
    }
  }

  writeJson(CANDIDATES, candidates)

  const total = candidates.length
  const pct = (n: number) => `${Math.round((n / total) * 100)}%`
  log('lexicon', `${counts.agrees} agree with Lane (${pct(counts.agrees)}) — now lexicon-backed`)
  log('lexicon', `${counts.differs} found in Lane but differing (${pct(counts.differs)})`)
  log('lexicon', `${counts.absent} not in Lane (${pct(counts.absent)}) — still quoted only`)
  log(
    'lexicon',
    `roots: ${roots.lane} stated by Lane, ${roots.derived} derived from spelling, ${roots.none} with none`,
  )
}

main()
