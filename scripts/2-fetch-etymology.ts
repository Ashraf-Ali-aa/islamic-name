/**
 * Step 2 — triliteral roots from Wiktionary (CC BY-SA, attributed in the footer).
 *
 * The root is the single most valuable field in this dataset. It is what makes
 * "similar names" explainable — Muhammad, Ahmad, Hamid and Mahmoud all sit on
 * ح-م-د, a relationship a parent recognises instantly and that no embedding of
 * their English glosses would ever surface, because the glosses differ.
 *
 * Roots found here are treated as ground truth. Where Wiktionary has no entry
 * the LLM proposes one in step 3, and those are marked so review can prioritise
 * them — a proposed root is exactly the kind of confident-looking detail that
 * deserves suspicion.
 */
import { paths, readJson, writeJson, politeFetch, log, chunk, sleep } from './lib/io.ts'
import { resolve } from 'node:path'
import { ROOT } from './lib/io.ts'

// Raw wikitext is cached so changing the parser costs nothing. Gitignored: it is
// a fetch cache, not data, and it is large.
const CACHE = resolve(ROOT, 'data/.wikitext-cache.json')
import type { RosterEntry } from './1-fetch-roster.ts'

const API = 'https://en.wiktionary.org/w/api.php'

export interface Etymology {
  slug: string
  title: string
  root: { letters: string[]; latin: string } | null
  /** Vowelled Arabic as written by Wiktionary, when the entry supplies it. */
  vowelled: string | null
  /**
   * Whether the page has an Arabic section at all. This is the precision filter
   * on the roster: an item claiming P407 = Arabic because the name has an Arabic
   * rendering (Jessica → جيسيكا) has no Arabic lemma; يوسف does.
   */
  isArabicLemma: boolean
  /**
   * Arabic Wiktionary sections exist for borrowed European names too — مارسيل
   * (Marcel) has one, which is how Marcel reached the top of the review queue.
   * Borrowings FROM European languages disqualify; borrowings from Persian,
   * Turkish, Urdu, Hebrew and Aramaic do not, since those are the legitimate
   * substrate of Islamic naming.
   */
  borrowedFrom: string | null
  /**
   * True when every definition line is just a wikilink to a Latin-script term.
   * مارسيل's whole entry is `# [[Marcel]]` — a transliteration stub with no
   * borrowing template to catch it. An Arabic word glosses to a meaning; a
   * transliterated foreign name glosses to the foreign name.
   */
  isTransliterationStub: boolean
  wiktionary: string | null
}

/** Source languages whose borrowings are not Islamic names in any useful sense. */
const EUROPEAN_SOURCES = new Set([
  'fr', 'en', 'de', 'it', 'es', 'pt', 'nl', 'la', 'grc', 'el', 'ru', 'pl', 'sv', 'da', 'no',
])

// {{bor|ar|fr|Marcel}}, {{ubor|ar|en|...}}, {{der|ar|la|...}}
const BORROW = /\{\{u?(?:bor|der|inh)\+?\s*\|\s*ar\s*\|\s*([a-z-]+)\s*[|}]/gi

// {{ar-rootbox|ح م د}} separates letters with SPACES; {{root|ar|ح|م|د}} with pipes.
// Both forms occur, so the parser accepts either separator.
const ROOT_PATTERNS = [
  /\{\{\s*ar-rootbox\s*\|([^}]+)\}\}/i,
  /\{\{\s*root\s*\|\s*ar\s*\|([^}]+)\}\}/i,
  /\{\{\s*ar-root\s*\|([^}]+)\}\}/i,
]

// Headword templates carry the vowelled form. Sourced harakat is worth far more
// than harakat a model adds from memory, so this is preferred over the LLM's.
const HEADWORD_PATTERNS = [
  /\{\{\s*ar-proper noun\s*\|([^|}]+)/i,
  /\{\{\s*ar-pr\s*\|([^|}]+)/i,
  /\{\{\s*ar-noun\s*\|([^|}]+)/i,
  /\{\{\s*ar-adj\+?\s*\|([^|}]+)/i,
]

const HARAKAT = /[\u064B-\u0652\u0670]/

const ARABIC_LETTER = /^[ء-ي]$/
const ARABIC_SECTION = /^==\s*Arabic\s*==\s*$/m
// Wiktionary headwords sometimes arrive wrapped in wiki-links:
// {{ar-pr|[[عَبْد]] [[الرَّحْمٰن]]}} must render as عَبْد الرَّحْمٰن.
const WIKILINK = /\[\[([^\]|]*\|)?([^\]]+)\]\]/g

/** Rough transliteration, for display next to the Arabic root only. */
const TRANSLIT: Record<string, string> = {
  'ء': "'", 'ا': 'ā', 'ب': 'b', 'ت': 't', 'ث': 'th', 'ج': 'j', 'ح': 'ḥ', 'خ': 'kh',
  'د': 'd', 'ذ': 'dh', 'ر': 'r', 'ز': 'z', 'س': 's', 'ش': 'sh', 'ص': 'ṣ', 'ض': 'ḍ',
  'ط': 'ṭ', 'ظ': 'ẓ', 'ع': 'ʿ', 'غ': 'gh', 'ف': 'f', 'ق': 'q', 'ك': 'k', 'ل': 'l',
  'م': 'm', 'ن': 'n', 'ه': 'h', 'و': 'w', 'ي': 'y',
}

function parseVowelled(wikitext: string): string | null {
  for (const pattern of HEADWORD_PATTERNS) {
    const head = pattern
      .exec(wikitext)?.[1]
      ?.replace(WIKILINK, (_m, _pipe, text) => text)
      .trim()
    // A headword without diacritics tells us nothing we don't already have.
    if (head && HARAKAT.test(head)) return head
  }
  return null
}

function parseRoot(wikitext: string): { letters: string[]; latin: string } | null {
  for (const pattern of ROOT_PATTERNS) {
    const match = pattern.exec(wikitext)
    if (!match?.[1]) continue
    const letters = match[1]
      .split(/[|\s]+/)
      .map((part) => part.trim())
      // Named template params (sort=, nocat=) are not root letters.
      .filter((part) => !part.includes('='))
      .filter((part) => ARABIC_LETTER.test(part))
    if (letters.length >= 2 && letters.length <= 4) {
      return { letters, latin: letters.map((l) => TRANSLIT[l] ?? l).join('-') }
    }
  }
  return null
}

const DEFINITION = /^#\s+(.+)$/gm
const LATIN_LINK_ONLY = /^\[\[[A-Za-z][A-Za-z\s'’-]*\]\]\.?$/

function parseTransliterationStub(wikitext: string): boolean {
  const defs = [...wikitext.matchAll(DEFINITION)].map((m) => m[1]?.trim() ?? '')
  if (!defs.length) return false
  return defs.every((d) => LATIN_LINK_ONLY.test(d))
}

function parseBorrowing(wikitext: string): string | null {
  for (const match of wikitext.matchAll(BORROW)) {
    const source = match[1]?.toLowerCase()
    if (source && EUROPEAN_SOURCES.has(source)) return source
  }
  return null
}

async function fetchWikitext(titles: string[]): Promise<Map<string, string>> {
  const params = new URLSearchParams({
    action: 'query',
    prop: 'revisions',
    rvprop: 'content',
    rvslots: 'main',
    format: 'json',
    formatversion: '2',
    titles: titles.join('|'),
  })
  const res = await politeFetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  })
  const json = (await res.json()) as {
    query?: { pages?: Array<{ title: string; missing?: boolean; revisions?: Array<{ slots: { main: { content: string } } }> }> }
  }
  const out = new Map<string, string>()
  for (const page of json.query?.pages ?? []) {
    const content = page.revisions?.[0]?.slots.main.content
    if (content) out.set(page.title, content)
  }
  return out
}

async function main() {
  const roster = readJson<RosterEntry[]>(paths.roster, [])
  if (!roster.length) throw new Error('No roster. Run `npm run data:roster` first.')

  const cache = readJson<Record<string, string>>(CACHE, {})
  const todo = roster.filter((e) => cache[e.arabic] === undefined)
  log('etymology', `${Object.keys(cache).length} pages cached, ${todo.length} to fetch`)

  // Titles must be the unvowelled Arabic form; Wikidata's native label already is.
  for (const batch of chunk(todo, 40)) {
    const pages = await fetchWikitext(batch.map((e) => e.arabic))
    // Empty string records "fetched, no page" so misses are not retried forever.
    for (const entry of batch) cache[entry.arabic] = pages.get(entry.arabic) ?? ''
    writeJson(CACHE, cache)
    log('etymology', `fetched ${Object.keys(cache).length}/${roster.length} pages`)
    await sleep(800)
  }

  const all: Etymology[] = roster.map((entry) => {
    const wikitext = cache[entry.arabic] || null
    return {
      slug: entry.slug,
      title: entry.arabic,
      root: wikitext ? parseRoot(wikitext) : null,
      isArabicLemma: wikitext ? ARABIC_SECTION.test(wikitext) : false,
      borrowedFrom: wikitext ? parseBorrowing(wikitext) : null,
      isTransliterationStub: wikitext ? parseTransliterationStub(wikitext) : false,
      vowelled: wikitext ? parseVowelled(wikitext) : null,
      wiktionary: wikitext
        ? `https://en.wiktionary.org/wiki/${encodeURIComponent(entry.arabic)}`
        : null,
    }
  })
  writeJson(paths.etymology, all)
  const withRoot = all.filter((e) => e.root).length
  const withVowels = all.filter((e) => e.vowelled).length
  const lemmas = all.filter((e) => e.isArabicLemma).length
  const borrowed = all.filter((e) => e.borrowedFrom).length
  const stubs = all.filter((e) => e.isTransliterationStub).length
  log('etymology', `wrote ${all.length} · ${withRoot} roots · ${withVowels} vowelled · ${lemmas} Arabic lemmas`)
  log('etymology', `disqualified: ${borrowed} European borrowings · ${stubs} transliteration stubs`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
