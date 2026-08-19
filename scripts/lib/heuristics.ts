/**
 * Deterministic axis and category scoring for scraped names.
 *
 * These are NOT a substitute for the model rubric in `rubric.ts`. They exist
 * because the scraped corpus arrives with a spelling, an Arabic form and a
 * meaning sentence, and nothing else — and shipping names with no position at
 * all would leave the plane empty.
 *
 * What makes them defensible rather than invented: the plane plots PERCENTILE
 * RANK, not raw score (see `src/lib/layout.ts`). Only the ordering these
 * functions produce is ever visible. A function of the spelling can order names
 * by how many unfamiliar graphemes they contain; it cannot tell you the true
 * difficulty, and it does not claim to.
 *
 * The line this file does not cross: it scores nothing it cannot read. Whether a
 * name is attested among the first generations or coined last decade is a
 * historical fact, not a property of its letters — there was an `era` axis, and
 * it was removed rather than filled with a guess. `tone` follows the same rule:
 * a gloss using no vocabulary the term map recognises gets no tone score at all,
 * and the name is simply left off any plane using that axis.
 *
 * When `3-enrich.ts` runs with a real key, model scores replace everything
 * here wholesale — these are the floor, not the ceiling.
 */
import type { CategoryId } from '../../src/lib/axes.ts'

const clamp = (n: number) => Math.max(0.02, Math.min(0.98, n))

/** Relative frequency of each letter in English text, per mille. */
const ENGLISH_LETTER_FREQ: Record<string, number> = {
  e: 111, a: 85, r: 76, i: 75, o: 72, t: 70, n: 67, s: 57, l: 55, c: 45,
  u: 36, d: 34, p: 32, m: 30, h: 30, g: 25, b: 21, f: 18, y: 18, w: 13,
  k: 11, v: 10, x: 3, z: 3, j: 2, q: 2,
}
const MAX_LETTER_FREQ = 111

/**
 * How readily an English reader gets it right on sight.
 *
 * Penalties attach to specific graphemes that are known to mislead English
 * readers — the Arabic consonants with no English letter, the digraphs English
 * already uses for a different sound, and the transliteration apostrophes that
 * stand for ʿayn and hamza.
 */
export function pronounceability(latin: string): number {
  const s = latin.toLowerCase()
  let score = 1

  // Sounds English has no letter for, so the reader guesses.
  for (const [pattern, cost] of [
    [/kh/g, 0.09],
    [/gh/g, 0.09],
    [/dh/g, 0.08],
    [/th/g, 0.05],
    [/q(?!u)/g, 0.09],
    [/['’ʿʼ]/g, 0.12],
    // Doubled vowels mark length in Arabic and nothing in English.
    [/(aa|ee|ii|oo|uu)/g, 0.05],
    // A doubled consonant is a real gemination the reader will not hold.
    [/([bcdfgjklmnprstvwyz])\1/g, 0.04],
    // Three consonants running is where English readers stall outright.
    [/[bcdfgjklmnpqrstvwxz]{3}/g, 0.09],
  ] as [RegExp, number][]) {
    score -= (s.match(pattern)?.length ?? 0) * cost
  }

  // Length costs, but only past the point where it starts to matter.
  const letters = s.replace(/[^a-z]/g, '')
  score -= Math.max(0, letters.length - 5) * 0.03

  // A small continuous term for how ordinary the letters are in English.
  // Without it the score is a sum of a handful of fixed penalties, which gave
  // only ~30 distinct values across 1800 names and plotted the corpus as three
  // dozen vertical stripes. Letter frequency is a real property of the spelling
  // and it breaks those ties in the right direction: q, z and x genuinely do
  // slow an English reader down.
  if (letters.length) {
    let familiarity = 0
    for (const ch of letters) familiarity += ENGLISH_LETTER_FREQ[ch] ?? 0
    score -= (1 - familiarity / letters.length / MAX_LETTER_FREQ) * 0.12
  }

  return clamp(score)
}

/** Syllable count, weighted so closed syllables count for more than open ones. */
export function syllableWeight(latin: string): number {
  const s = latin.toLowerCase().replace(/[^a-z]/g, '')
  const groups = s.match(/[aeiouy]+/g) ?? []
  const syllables = Math.max(1, groups.length)
  // A name ending in a consonant lands heavier than one ending in a vowel.
  const closed = /[bcdfgjklmnpqrstvwxz]$/.test(s) ? 0.5 : 0
  return clamp((syllables - 1 + closed) / 3.5)
}

/**
 * Phonetic character: 0 flowing and open, 1 emphatic and closed.
 *
 * Split on the ordinary sonorant/obstruent line, with the Arabic emphatics and
 * uvulars counted as strong because that is what they sound like to the ear
 * the axis is describing.
 */
export function sound(latin: string): number {
  const s = latin.toLowerCase()
  let strong = 0
  let soft = 0
  for (const [pattern, weight] of [
    [/kh|gh|q|dh/g, 2],
    [/[qkgtdbjzr]/g, 1],
  ] as [RegExp, number][]) {
    strong += (s.match(pattern)?.length ?? 0) * weight
  }
  for (const [pattern, weight] of [
    [/[lmnwyh]/g, 1],
    [/[aeiou]/g, 0.6],
    [/[sfv]/g, 0.5],
  ] as [RegExp, number][]) {
    soft += (s.match(pattern)?.length ?? 0) * weight
  }
  if (strong + soft === 0) return 0.5
  return clamp(strong / (strong + soft) + 0.15)
}

// ---------------------------------------------------------------------------
// meaning-driven scoring
// ---------------------------------------------------------------------------

/**
 * Category keywords, checked in this order — the first match wins, so the more
 * specific categories are listed before the general ones. `devotion` goes first
 * because a meaning that mentions Allah is about devotion whatever else it says.
 */
/**
 * Category keywords, checked in this order — the first match wins, so the more
 * specific categories come before the general ones. `devotion` leads because a
 * gloss that mentions Allah is about devotion whatever else it also says.
 *
 * Note the boundary: `\b` on the LEFT only. Most entries are stems — `beaut`,
 * `radian`, `knowledg` — and a trailing `\b` would stop every one of them from
 * ever matching the word it was written for ("beauty" does not end after
 * "beaut"). Stems that would over-match as prefixes are spelled out in full
 * instead.
 */
const CATEGORY_WORDS: [CategoryId, RegExp][] = [
  [
    'devotion',
    /\b(allah|god|worship|devout|devotion|faith|pray|pious|piety|servant|slave of|believ|quran|qur.an|religio|divine|holy|sacred|angel|prophet|paradise|heaven|blessing|blessed|mercy|merciful|forgiv|repent|shrine|pilgrim|praised|praiseworthy|chosen|exalted)/i,
  ],
  [
    'knowledge',
    /\b(knowledg|wise|wisdom|learn|scholar|teach|intellig|understand|reason|thinker|aware|percept|eloquen|articulate|book|writer|written|sage|scribe|studious|jurist|advisor|counsel|mentor|instructor)/i,
  ],
  [
    'light',
    /\b(light|radian|shining|bright|glow|luminous|moon|sun\b|sunlight|star|dawn|daybreak|sunrise|morning|illuminat|gleam|sparkl|lamp|dazzl)/i,
  ],
  [
    'strength',
    /\b(strong|strength|mighty|might\b|power|brave|bravery|courage|warrior|lion|hero|valian|bold\b|steadfast|fearless|victor|conquer|champion|defender|protector|commander|king\b|ruler|sword|pillar|firm\b|success|successful|winner|triumph|prosper|prince|princess|queen\b|chief\b|lofty|summit|height)/i,
  ],
  [
    'nature',
    /\b(flower|blossom|rose\b|jasmine|tree|garden|rain|cloud|river|sea\b|ocean|breeze|mountain|bird|dove|gazelle|deer\b|pearl|dew\b|fruit|palm|branch|water|fragran|musk|amber|meadow|blooming|\blife\b|living|\bsoul\b)/i,
  ],
  [
    'beauty',
    /\b(beaut|lovely|pretty|graceful|grace\b|elegan|charm|handsome|delicate|tender|sweet|adorn|ornament|jewel|gem\b|gold|silver|precious|smile|joy|happ|delight|cheerful|pleasant|melod|lively|beloved|\blove|loving|affection|\bdear\b|friend|unique|rare\b|matchless)/i,
  ],
  [
    'lineage',
    /\b(son of|daughter of|descend|father|mother|family|tribe|clan\b|ancestor|firstborn|heir\b|companion of|wife of|lineage|noble birth|narrator of)/i,
  ],
  [
    'virtue',
    /\b(kind|generous|generosity|honest|truth|trust|loyal|patien|humble|humility|justice|righteous|virtue|virtuous|noble|honour|honor|pure|purity|chaste|sincere|gentle|content|peace|calm|modest|dignif|grateful|thankful|charit|helper|obedien|forbear)/i,
  ],
]

/**
 * What `categoryFor` returns when nothing matched. `virtue` is the broadest
 * bucket and the least misleading colour for an unreadable gloss, but callers
 * that need to know the difference between "this is a virtue name" and "we
 * could not tell" compare against this.
 */
export const UNMATCHED_CATEGORY: CategoryId = 'virtue'

export function categoryFor(meaning: string): CategoryId {
  for (const [id, pattern] of CATEGORY_WORDS) {
    if (pattern.test(meaning)) return id
  }
  return UNMATCHED_CATEGORY
}

/** How worldly each semantic field is. The poles of the `tone` axis, per category. */
const WORLDLINESS: Record<CategoryId, number> = {
  devotion: 0.05,
  virtue: 0.34,
  knowledge: 0.45,
  lineage: 0.52,
  light: 0.63,
  strength: 0.72,
  beauty: 0.85,
  nature: 0.93,
}

/**
 * Per-TERM worldliness, for the words that actually turn up in these glosses.
 *
 * Scoring by category alone snapped every single-category gloss to one value,
 * and since most glosses are three words long, that was most of the corpus:
 * the plane drew two dense horizontal lines where 740 "virtue" names and 336
 * "devotion" names each landed on an identical y. Terms differ in degree —
 * "Allah" is not as far along this axis as "blessed", and "lion" is not as far
 * as "rose" — so scoring the words is both more accurate and continuous.
 *
 * Terms absent here fall back to their category's value, so the map only has to
 * cover the common vocabulary, not the tail.
 */
const TERM_WORLDLINESS: [RegExp, number][] = [
  [/\ballah|\bgod\b|divine|\bholy|sacred/i, 0.02],
  [/worship|\bpray|pious|piety|devout|servant|slave of/i, 0.05],
  [/faith|believ|quran|qur.an|religio|prophet|angel|paradise|heaven/i, 0.1],
  [/mercy|merciful|forgiv|repent|blessing|blessed|shrine|pilgrim/i, 0.18],
  [/righteous|virtue|virtuous|chaste|purity|\bpure\b|sincere|obedien/i, 0.28],
  [/humble|humility|patien|modest|grateful|thankful|forbear|content/i, 0.33],
  [/honest|truth|trust|loyal|justice|\bkind|generous|generosity|charit/i, 0.38],
  [/noble|honour|honor|dignif|peace|calm|gentle|helper/i, 0.43],
  [/wise|wisdom|knowledg|scholar|learn|teach|sage|studious|book/i, 0.46],
  [/intellig|understand|reason|aware|percept|eloquen|articulate|thinker/i, 0.5],
  [/son of|daughter of|father|mother|family|tribe|clan|ancestor|lineage|wife of|companion of|narrator of|descend|heir\b|firstborn/i, 0.55],
  [/light|radian|luminous|illuminat|bright|shining|glow|lamp/i, 0.6],
  [/moon|\bsun\b|sunlight|star|dawn|daybreak|sunrise|morning|gleam|sparkl|dazzl/i, 0.68],
  [/strong|strength|mighty|might\b|power|firm\b|steadfast|pillar/i, 0.7],
  [/brave|bravery|courage|bold\b|fearless|valian|hero|warrior|victor|conquer|champion/i, 0.74],
  [/king\b|ruler|commander|leader|defender|protector|sword|lion/i, 0.78],
  [/joy|happ|delight|cheerful|smile|lively|pleasant|sweet|melod/i, 0.82],
  [/beaut|lovely|pretty|graceful|grace\b|elegan|charm|handsome|delicate|tender/i, 0.86],
  [/jewel|gem\b|gold|silver|precious|pearl|adorn|ornament|amber|musk/i, 0.88],
  [/flower|blossom|rose\b|jasmine|blooming|garden|tree|palm|branch|fruit|meadow/i, 0.92],
  [/rain|cloud|river|\bsea\b|ocean|breeze|mountain|water|\bdew\b|fragran/i, 0.94],
  [/bird|dove|gazelle|deer\b/i, 0.95],
  // A second pass, added from the words that actually appeared in the 598
  // glosses the first list failed to match at all. Guessing at vocabulary
  // produced a lexicon that missed a third of the corpus; reading the misses
  // fixed it.
  [/praised|praiseworthy|chosen|exalted|\bsaint|blessing upon/i, 0.15],
  [/worthy|deserving|\bright\b|guidance|guided|upright/i, 0.3],
  [/\bgood\b|excellent|\bbest\b|superior|distinguished|great\b|remarkable/i, 0.4],
  [/friend|companion|beloved|\blove|loving|affection|heart\b|dear\b/i, 0.47],
  [/jurist|advisor|counsel|guide\b|mentor|instructor/i, 0.48],
  [/\blife\b|living|\bsoul\b|breath|\bhope\b|desire|wish\b|longing/i, 0.56],
  [/\bgift\b|bestow|granted|endow|fortune|\bshare\b|portion/i, 0.6],
  [/success|successful|winner|triumph|prosper|thriving|attain/i, 0.66],
  [/protected|guarded|shelter|refuge|safe|secure|preserved/i, 0.64],
  [/prince|princess|queen\b|chief|noble rank|height|lofty|\bhigh\b|summit/i, 0.76],
  [/\bnews\b|glad tidings|tidings|herald|announce/i, 0.7],
  [/unique|rare\b|matchless|incomparable|singular/i, 0.8],
]

/**
 * 0 devotional, 1 worldly, or UNDEFINED when the gloss uses no vocabulary this
 * can read.
 *
 * Returning a default was the obvious thing and the wrong one: it stacked every
 * unreadable gloss on a single y and drew a solid line across the plane, which
 * is both ugly and a claim — it asserts those hundreds of names share a tone.
 * They do not share anything except our inability to score them, and the plane
 * already knows how to leave a name off an axis it has no score for.
 */
export function tone(meaning: string): number | undefined {
  let weighted = 0
  let total = 0

  for (const [pattern, value] of TERM_WORLDLINESS) {
    const hits = meaning.match(new RegExp(pattern.source, 'gi'))?.length ?? 0
    if (!hits) continue
    weighted += value * hits
    total += hits
  }

  if (total > 0) return clamp(weighted / total)

  // The category net is wider than the term map; try it before giving up.
  const category = categoryFor(meaning)
  return category === UNMATCHED_CATEGORY ? undefined : WORLDLINESS[category]
}

/**
 * `quranic` is the only origin a gloss can attest to on its own — several of
 * these sites say so in the meaning text. Everything else stays null rather
 * than defaulting to `classical`, which would be a claim nobody made.
 */
export function originFor(meaning: string): 'quranic' | null {
  return /\b(qur.?an|surah?|surat|ayah|verse of the)\b/i.test(meaning) ? 'quranic' : null
}
