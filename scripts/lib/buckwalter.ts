/**
 * Buckwalter transliteration → Arabic script.
 *
 * Perseus encoded the whole of Lane's Lexicon in Buckwalter, so every root key
 * and headword in the XML arrives as ASCII: `*` is ذ, `$` is ش, `E` is ع. Nothing
 * in the lexicon can be looked up by an Arabic name until it is converted back.
 */
const MAP: Record<string, string> = {
  "'": 'ء', '|': 'آ', '>': 'أ', '&': 'ؤ', '<': 'إ', '}': 'ئ',
  A: 'ا', b: 'ب', p: 'ة', t: 'ت', v: 'ث', j: 'ج', H: 'ح', x: 'خ',
  d: 'د', '*': 'ذ', r: 'ر', z: 'ز', s: 'س', $: 'ش', S: 'ص', D: 'ض',
  T: 'ط', Z: 'ظ', E: 'ع', g: 'غ', f: 'ف', q: 'ق', k: 'ك', l: 'ل',
  m: 'م', n: 'ن', h: 'ه', w: 'و', Y: 'ى', y: 'ي',
  // Diacritics. Kept so a vowelled headword survives the round trip, then
  // stripped by `bare` for matching.
  F: 'ً', N: 'ٌ', K: 'ٍ', a: 'َ', u: 'ُ', i: 'ِ', '~': 'ّ', o: 'ْ',
  '`': 'ٰ', '{': 'ٱ', _: 'ـ',
}

export function fromBuckwalter(input: string): string {
  let out = ''
  for (const ch of input) {
    // Characters outside the scheme — Perseus uses a few editorial marks such
    // as `^` — are dropped rather than passed through as Latin noise.
    out += MAP[ch] ?? (/[A-Za-z0-9]/.test(ch) ? '' : '')
  }
  return out
}

/**
 * Write a shadda out as a doubled letter.
 *
 * Lane keys geminate roots with one, so stripping diacritics left them two
 * letters long and the length filter then discarded them as alphabet articles.
 * Every geminate root fell out of the inventory that way, taking the roots of
 * Habiba, Bilal and several hundred others with it.
 */
export function expandShadda(arabic: string): string {
  return arabic.replace(/(.)\u0651/g, '$1$1')
}

const DIACRITICS = /[ً-ٰٟـ]/g

/**
 * The form everything is matched on: no harakat, no tatweel, and with the
 * alef/ya/ta-marbuta variants folded together. Name sites are inconsistent
 * about all three, so matching without this folding misses most of the corpus.
 */
export function bare(arabic: string): string {
  return arabic
    .replace(DIACRITICS, '')
    .replace(/[آأإٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^ء-ي]/g, '')
}
