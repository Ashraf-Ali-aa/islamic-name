/**
 * Step 7 — build a lookup index from Lane's *Arabic-English Lexicon*.
 *
 * Source: the Perseus Digital Library TEI XML, as corrected by the Lane's
 * Lexicon project (https://laneslexicon.github.io). Lane (London, 1863–1893) is
 * public domain; the Perseus availability statement asks that we credit Perseus
 * whenever the text is used and leave that statement intact, and the site
 * footer does exactly that.
 *
 * The XML is 80MB of Buckwalter-encoded ASCII, so it is a build input, not
 * something the site ships. What ships is the index this produces: for each
 * Arabic headword, the root it belongs to and the opening of Lane's own
 * definition.
 *
 * Structure being parsed:
 *
 *   <div2 n="ROOT" type="root">          root key, Buckwalter
 *     <entryFree key="HEADWORD">         one sense-group
 *       <form><orth lang="ar">…</orth>   the headword(s), Buckwalter
 *       …definition text, with <foreign> spans in Buckwalter…
 *
 * Only the first sentences of a definition are kept. Lane's entries run to
 * thousands of words of citation and grammatical argument; a baby-name card
 * needs the gloss, and the citation link goes to the full entry.
 */
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { ROOT, log, writeJson } from './lib/io.ts'
import { fromBuckwalter, bare, expandShadda } from './lib/buckwalter.ts'

const XML_DIR = resolve(ROOT, 'data/.lane-cache')
const OUT = resolve(ROOT, 'data/lexicon.json')

export interface LexEntry {
  /** Root letters in Arabic, e.g. ['ع','ب','د']. */
  root: string[]
  /** The headword as Lane prints it, vowelled where the source has vowels. */
  headword: string
  /** The opening of Lane's definition, cleaned of markup and transliteration. */
  gloss: string
}

/** bare(headword) -> entries. A form can belong to more than one root. */
export type Lexicon = Record<string, LexEntry[]>

/**
 * Lane's own English definition is marked up: `<hi rend="ital">` is the gloss,
 * everything around it is his apparatus — the chain of authorities "(S, M, Msb,
 * K;)", the dialectal variants, the grammatical argument. Taking the italic
 * runs and discarding the rest turns a paragraph of scholarship into the
 * sentence a reader wants, and does it by following the source's own structure
 * rather than by guessing at punctuation.
 */
function definitionText(body: string): string {
  // Everything up to the end of <form> is the headword block.
  const formEnd = body.lastIndexOf('</form>')
  const after = formEnd === -1 ? body : body.slice(formEnd + 7)

  const italics = [...after.matchAll(/<hi\b[^>]*rend="ital"[^>]*>([\s\S]*?)<\/hi>/g)].map((m) =>
    m[1]!.replace(/<[^>]+>/g, ' '),
  )

  return italics
    .join(' ')
    .replace(/&amp;/g, '&')
    .replace(/&[a-z]+;/g, ' ')
    // Perseus paragraph markers and the variant-form arrow.
    .replace(/-[A-Z]\d+-|↓/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,;:.])/g, '$1')
    // Lane opens many senses with a lowercase continuation; a gloss should not
    // begin with punctuation left behind by the stripping above.
    .replace(/^[\s,;:.&]+/, '')
    .trim()
}

/** Keep the first sentence or two, up to a readable length. */
function firstSenses(text: string, limit = 220): string {
  if (text.length <= limit) return text
  const cut = text.slice(0, limit)
  const stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('; '))
  return `${(stop > 50 ? cut.slice(0, stop) : cut).trimEnd()}…`
}

/** A gloss that is only apparatus or cross-reference, and says nothing. */
function usableGloss(text: string): boolean {
  if (text.length < 12) return false
  if (/^(see|q\. v|as above|the same as)\b/i.test(text)) return false
  const words = text.match(/\b[a-z]{3,}\b/gi) ?? []
  return words.length >= 3
}

const WEAK = new Set(['ا', 'و', 'ي', 'ء', 'ه'])

/**
 * Does this headword plausibly belong to this root?
 *
 * Lane's articles are full of cross-references — an entry under root ب ل may
 * mention ليلة in passing — and indexing those put "Layla" under the root for
 * "moisture". Every STRONG root letter has to actually appear in the headword.
 * Weak letters are exempt because they routinely vanish in derivation: صفو
 * yields صفا, and rejecting that would throw away correct entries.
 */
function belongsToRoot(headword: string, root: string[]): boolean {
  const letters = new Set([...headword])
  return root.every((l) => WEAK.has(l) || letters.has(l))
}

function main() {
  const files = readdirSync(XML_DIR).filter((f) => f.endsWith('.xml'))
  if (!files.length) {
    throw new Error(
      `No XML in ${XML_DIR}. Fetch it first — see the lexicon section of the README.`,
    )
  }

  const lexicon: Lexicon = {}
  let entries = 0
  let dropped = 0
  let crossRefs = 0

  for (const file of files) {
    const xml = readFileSync(resolve(XML_DIR, file), 'utf8')

    for (const div of xml.matchAll(/<div2\b([^>]*)>([\s\S]*?)<\/div2>/g)) {
      const rootKey = div[1]!.match(/\bn="([^"]*)"/)?.[1]
      if (!rootKey) continue
      // Shadda first: a geminate root is written with one and would otherwise
      // arrive two letters long and be dropped as an alphabet article.
      const rootArabic = expandShadda(fromBuckwalter(rootKey))
      // Single letters are the alphabet articles, not roots.
      let letters = [...bare(rootArabic)]
      if (letters.length < 2 || letters.length > 4) continue
      // Lane files a geminate root under its two distinct letters — ح ب for
      // ح ب ب — which is the classical convention. Written out, so that Habiba
      // and Bilal can find a three-letter root like every other name.
      if (letters.length === 2) letters = [letters[0]!, letters[1]!, letters[1]!]

      for (const entry of div[2]!.matchAll(/<entryFree\b[^>]*>([\s\S]*?)<\/entryFree>/g)) {
        const body = entry[1]!
        const gloss = firstSenses(definitionText(body))
        if (!usableGloss(gloss)) {
          dropped++
          continue
        }

        // Headwords come only from inside <form>. The <orth type="arrow"> spans
        // scattered through a definition are variant forms being cited, not
        // entries — indexing them filed half the lexicon under wrong headwords.
        const formBlock = body.match(/<form\b[^>]*>([\s\S]*?)<\/form>/)?.[1] ?? ''
        const forms = [...formBlock.matchAll(/<orth\b[^>]*>([\s\S]*?)<\/orth>/g)].map((m) =>
          fromBuckwalter(m[1]!.replace(/<[^>]+>/g, '')),
        )

        for (const form of forms) {
          const key = bare(form)
          // Two letters or fewer matches half the corpus by accident.
          if (key.length < 3) continue
          if (!belongsToRoot(key, letters)) {
            crossRefs++
            continue
          }
          const list = (lexicon[key] ??= [])
          if (list.some((e) => e.headword === form)) continue
          list.push({ root: letters, headword: form, gloss })
          entries++
        }
      }
    }
  }

  // Longest, most specific gloss first, so a lookup that takes entry [0] gets
  // the fullest definition rather than whichever sense parsed first.
  for (const list of Object.values(lexicon)) {
    list.sort((a, b) => b.gloss.length - a.gloss.length)
    // Three senses is enough to show; the citation covers the rest.
    list.splice(3)
  }

  writeJson(OUT, lexicon)
  log('lexicon', `${files.length} files → ${Object.keys(lexicon).length} headwords, ${entries} senses`)
  log('lexicon', `${dropped} entries had no usable English gloss`)
  log('lexicon', `${crossRefs} forms rejected as cross-references into another root`)
}

main()
