/**
 * Does an Arabic form plausibly spell this Latin name?
 *
 * muslimnames.com publishes لتي as the Arabic for Lina, Noor, Arwa, Hamza and
 * 38 other unrelated names — a placeholder in their data that a scraper has no
 * way to recognise as one. Checking the Arabic against the Latin spelling does
 * recognise it: whatever لتي is, it is not how you write "Noor".
 *
 * The test is deliberately coarse. Transliteration of Arabic into English is
 * not a function — ʿUthmān is written Usman, Uthman and Othman — so this asks
 * only whether the consonants line up at all, and every letter that routinely
 * vanishes in transliteration is exempt from the count.
 */

/**
 * Arabic consonant → the Latin letters it is written with. Several letters map
 * to more than one because the transliteration traditions differ: ث is "th" in
 * Arabic-facing spellings and "s" in Urdu-facing ones, ش is "sh" or "ch".
 */
const CONSONANTS: Record<string, string> = {
  ب: 'b', ت: 't', ث: 'ts', ج: 'jg', ح: 'h', خ: 'kh',
  د: 'd', ذ: 'dzt', ر: 'r', ز: 'z', س: 's', ش: 'sc',
  ص: 's', ض: 'dz', ط: 't', ظ: 'zd', ف: 'fv', غ: 'g',
  ق: 'qkgc', ك: 'kc', ل: 'l', م: 'm', ن: 'n', ه: 'h',
}

// ا و ي ء ع ة are absent on purpose: they are vowels, or silent, or written
// with an apostrophe or nothing at all. Requiring them would fail Layla/ليلة
// and Sara/سارة, which are perfectly correct.

const DIACRITICS = /[ً-ْٰـ]/g

function normalise(arabic: string): string {
  let s = arabic.replace(DIACRITICS, '')
  for (const [from, to] of [
    ['أ', 'ا'], ['إ', 'ا'], ['آ', 'ا'], ['ٱ', 'ا'],
    ['ؤ', 'و'], ['ئ', 'ي'], ['ى', 'ي'],
  ] as const) {
    s = s.replaceAll(from, to)
  }
  return s
}

/** Fraction of the Arabic form's consonants that show up in the Latin spelling. */
export function transliterationAgreement(arabic: string, latin: string): number {
  const letters = [...normalise(arabic)].filter((c) => c in CONSONANTS)
  if (!letters.length) return 1
  const target = new Set(latin.toLowerCase())
  const matched = letters.filter((c) =>
    [...CONSONANTS[c]!].some((option) => target.has(option)),
  ).length
  return matched / letters.length
}

/**
 * Below this, the Arabic is not a spelling of the name. Set from the observed
 * distribution: 97% of the corpus scores 1.0, real transliteration variance
 * bottoms out around 0.67, and the placeholder rows sit at 0.
 */
export const MIN_AGREEMENT = 0.6

/**
 * Do the Arabic form's consonants appear in the Latin spelling IN ORDER?
 *
 * The unordered check treats اذان and "Nadia" as a perfect match — both carry a
 * d and an n — when the Arabic reads adhan and the name reads na-di-a. Order is
 * what separates a spelling of the name from a word built out of the same
 * letters, and it costs one pass to check.
 */
export function transliterationOrdered(arabic: string, latin: string): boolean {
  const letters = [...normalise(arabic)].filter((c) => c in CONSONANTS)
  if (!letters.length) return true
  const target = latin.toLowerCase()
  let from = 0
  for (const letter of letters) {
    let at = -1
    for (const option of CONSONANTS[letter]!) {
      const found = target.indexOf(option, from)
      if (found !== -1 && (at === -1 || found < at)) at = found
    }
    if (at === -1) return false
    from = at + 1
  }
  return true
}

/** The best score across every spelling the sites gave for this name. */
export function bestAgreement(arabic: string, spellings: string[]): number {
  return spellings.reduce(
    (best, latin) => Math.max(best, transliterationAgreement(arabic, latin)),
    0,
  )
}
