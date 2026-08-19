/**
 * A small hand-written stand-in for step 3, so the UI can be built and checked
 * before anyone spends API budget. These entries are DRAFTS in exactly the sense
 * step 3 produces drafts: `verified` is false, and `npm run data:build` refuses
 * to ship them without ALLOW_UNVERIFIED=1, which is in turn refused in CI.
 *
 * Delete this file once the real enrichment has run.
 */
import { paths, readJson, writeJson, log } from './lib/io.ts'
import type { RosterEntry } from './1-fetch-roster.ts'
import type { Etymology } from './2-fetch-etymology.ts'
import type { Candidate } from '../src/data/schema.ts'

type Axes = Candidate['axes']
type Draft = {
  slug: string
  spellings: [string, number][]
  short: string
  long: string
  category: string
  origin: 'quranic' | 'hadith' | 'classical' | 'regional'
  axes: [number, number, number, number, number] // pron, length, era, tone, sound
  notes?: Candidate['notes']
}

const DRAFTS: Draft[] = [
  { slug: 'muhammad', spellings: [['Muhammad', 1], ['Mohammed', 0.9], ['Mohammad', 0.7], ['Muhammed', 0.4]],
    short: 'Praised, worthy of praise', long: 'The passive participle of the root ḥ-m-d, "to praise" — one who is repeatedly praised. The name of the Prophet.',
    category: 'devotion', origin: 'quranic', axes: [0.72, 0.55, 0.05, 0.2, 0.5] },
  { slug: 'ahmad', spellings: [['Ahmad', 1], ['Ahmed', 0.85]],
    short: 'Most praiseworthy', long: 'The elative of the root ḥ-m-d — more or most praised. Shares its root with Muhammad, Hamid and Mahmoud.',
    category: 'devotion', origin: 'quranic', axes: [0.85, 0.35, 0.08, 0.25, 0.45] },
  { slug: 'ali', spellings: [['Ali', 1], ['Aly', 0.2]],
    short: 'High, elevated', long: 'From the root ʿ-l-y, height or elevation. Al-ʿAlī is also a divine attribute; used as a given name it carries the ordinary adjectival sense.',
    category: 'virtue', origin: 'classical', axes: [0.95, 0.25, 0.1, 0.35, 0.3],
    notes: [{ kind: 'scholarly-disagreement', text: 'Al-ʿAlī is among the names of Allah. Scholars differ on whether the bare adjectival form is affected; it has been in continuous use as a given name since the earliest generation.', sources: [] }] },
  { slug: 'ibrahim', spellings: [['Ibrahim', 1], ['Ibraheem', 0.5], ['Ebrahim', 0.3]],
    short: 'The prophet Abraham', long: 'A name of Hebrew origin carried into Arabic through scripture rather than derived from an Arabic root. Borne by the prophet Ibrāhīm.',
    category: 'lineage', origin: 'quranic', axes: [0.6, 0.75, 0.05, 0.25, 0.4] },
  { slug: 'yusuf', spellings: [['Yusuf', 1], ['Yousef', 0.8], ['Yusef', 0.5], ['Youssef', 0.6]],
    short: 'The prophet Joseph', long: 'Hebrew in origin, "God increases". The subject of the twelfth sūra, described there as the most beautiful of stories.',
    category: 'lineage', origin: 'quranic', axes: [0.75, 0.45, 0.08, 0.3, 0.35] },
  { slug: 'hamza', spellings: [['Hamza', 1], ['Hamzah', 0.6]],
    short: 'Lion; steadfast', long: 'From ḥ-m-z, sharpness or pungency, and used of a lion. The name of the Prophet’s uncle, killed at Uhud.',
    category: 'strength', origin: 'hadith', axes: [0.7, 0.4, 0.12, 0.7, 0.75] },
  { slug: 'karim', spellings: [['Karim', 1], ['Kareem', 0.9]],
    short: 'Generous, noble', long: 'From k-r-m, generosity and nobility of character. Al-Karīm is a divine attribute; the adjectival form is in ordinary use.',
    category: 'virtue', origin: 'classical', axes: [0.9, 0.4, 0.3, 0.5, 0.4] },
  { slug: 'tariq', spellings: [['Tariq', 1], ['Tareq', 0.5], ['Tarek', 0.6]],
    short: 'One who knocks; the morning star', long: 'From ṭ-r-q, to knock or strike. Al-Ṭāriq is the night-visitor of sūra 86, understood as a piercing star.',
    category: 'light', origin: 'quranic', axes: [0.68, 0.4, 0.2, 0.45, 0.7] },
  { slug: 'bilal', spellings: [['Bilal', 1], ['Belal', 0.4]],
    short: 'Moisture; that which wets the throat', long: 'From b-l-l. Bilāl ibn Rabāḥ, the first muezzin, gives the name its standing.',
    category: 'nature', origin: 'hadith', axes: [0.85, 0.4, 0.15, 0.4, 0.5] },
  { slug: 'rahman', spellings: [['Rahman', 1], ['Rehman', 0.6]],
    short: 'The Most Merciful', long: 'Ar-Raḥmān, from r-ḥ-m, is a name of Allah used in the Qur’an as an alternative to the divine name itself.',
    category: 'devotion', origin: 'quranic', axes: [0.78, 0.45, 0.05, 0.02, 0.5],
    notes: [{ kind: 'requires-abd-prefix', text: 'Ar-Raḥmān is a name of Allah and is not used bare as a given name. The correct form is Abd al-Rahman — servant of the Most Merciful.', sources: [] }] },
  { slug: 'abdullah', spellings: [['Abdullah', 1], ['Abdallah', 0.6], ['Abdulla', 0.4]],
    short: 'Servant of God', long: 'The construct ʿabd + Allāh. Reported as among the names most beloved to God, and the name of the Prophet’s father.',
    category: 'devotion', origin: 'hadith', axes: [0.62, 0.8, 0.05, 0.02, 0.45] },
  { slug: 'fatima', spellings: [['Fatima', 1], ['Fatimah', 0.8], ['Fatema', 0.3]],
    short: 'One who weans', long: 'From f-ṭ-m, to wean. The name of the Prophet’s daughter.',
    category: 'lineage', origin: 'hadith', axes: [0.82, 0.55, 0.05, 0.4, 0.35] },
  { slug: 'khadija', spellings: [['Khadija', 1], ['Khadijah', 0.8], ['Kadija', 0.2]],
    short: 'Early child', long: 'From kh-d-j. The Prophet’s first wife and the first to accept his message.',
    category: 'lineage', origin: 'hadith', axes: [0.5, 0.6, 0.03, 0.4, 0.4] },
  { slug: 'aisha', spellings: [["A'isha", 1], ['Aisha', 0.95], ['Ayesha', 0.7], ['Aysha', 0.4]],
    short: 'Living, alive', long: 'The active participle of ʿ-y-sh, to live. Borne by the Prophet’s wife, a major transmitter of hadith.',
    category: 'virtue', origin: 'hadith', axes: [0.6, 0.5, 0.05, 0.45, 0.3] },
  { slug: 'amina', spellings: [['Amina', 1], ['Aminah', 0.6], ['Ameena', 0.3]],
    short: 'Trustworthy, secure', long: 'From ’-m-n, safety and trust — the same root as īmān. The name of the Prophet’s mother.',
    category: 'virtue', origin: 'classical', axes: [0.88, 0.5, 0.15, 0.35, 0.25] },
  { slug: 'zaynab', spellings: [['Zaynab', 1], ['Zainab', 0.9], ['Zeinab', 0.4]],
    short: 'A fragrant flowering tree', long: 'Understood as the name of a sweet-smelling desert plant. Borne by a daughter of the Prophet.',
    category: 'nature', origin: 'hadith', axes: [0.65, 0.45, 0.08, 0.6, 0.5] },
  { slug: 'huda', spellings: [['Huda', 1], ['Hoda', 0.5]],
    short: 'Right guidance', long: 'From h-d-y, to guide. Hudā is the guidance the Qur’an describes itself as offering.',
    category: 'devotion', origin: 'quranic', axes: [0.85, 0.3, 0.15, 0.1, 0.35] },
  { slug: 'salma', spellings: [['Salma', 1], ['Selma', 0.4]],
    short: 'Safe, unharmed', long: 'From s-l-m, soundness and peace — the root of islām and salām.',
    category: 'virtue', origin: 'classical', axes: [0.92, 0.35, 0.25, 0.4, 0.3] },
  { slug: 'amira', spellings: [['Amira', 1], ['Ameera', 0.5]],
    short: 'Princess; one who commands', long: 'The feminine of amīr, from ’-m-r, to command.',
    category: 'strength', origin: 'classical', axes: [0.88, 0.5, 0.4, 0.7, 0.3] },
  { slug: 'jamila', spellings: [['Jamila', 1], ['Jameela', 0.5]],
    short: 'Beautiful', long: 'The feminine of jamīl, from j-m-l, beauty — the root behind jamāl.',
    category: 'beauty', origin: 'classical', axes: [0.85, 0.55, 0.3, 0.75, 0.3] },
  { slug: 'zahra', spellings: [['Zahra', 1], ['Zahrah', 0.4]],
    short: 'Blossom; radiant', long: 'From z-h-r, to shine or flower. Az-Zahrāʾ is an epithet of Fāṭima.',
    category: 'light', origin: 'classical', axes: [0.8, 0.35, 0.15, 0.55, 0.45] },
  { slug: 'yasmin', spellings: [['Yasmin', 1], ['Yasmine', 0.8], ['Jasmin', 0.3]],
    short: 'Jasmine', long: 'The flower, borrowed into Arabic from Persian. No Arabic root; its use as a given name is largely modern.',
    category: 'nature', origin: 'regional', axes: [0.9, 0.5, 0.75, 0.95, 0.25] },
  { slug: 'iman', spellings: [['Iman', 1], ['Eman', 0.4]],
    short: 'Faith', long: 'From ’-m-n, the same root as amīna — trust made into belief.',
    category: 'devotion', origin: 'quranic', axes: [0.88, 0.4, 0.3, 0.12, 0.3] },
  { slug: 'malika', spellings: [['Malika', 1], ['Maleeka', 0.3]],
    short: 'Queen', long: 'The feminine of malik, from m-l-k, to own or rule.',
    category: 'strength', origin: 'classical', axes: [0.85, 0.55, 0.35, 0.7, 0.35] },
  { slug: 'samir', spellings: [['Samir', 1], ['Sameer', 0.7]],
    short: 'Companion in evening conversation', long: 'From s-m-r, to talk together by night — one whose company makes the evening pass.',
    category: 'virtue', origin: 'classical', axes: [0.88, 0.4, 0.45, 0.8, 0.35] },
]

const AXIS_KEYS = ['pronounceability', 'syllableWeight', 'era', 'tone', 'sound'] as const

function main() {
  const roster = new Map(readJson<RosterEntry[]>(paths.roster, []).map((e) => [e.slug, e]))
  const etymology = new Map(readJson<Etymology[]>(paths.etymology, []).map((e) => [e.slug, e]))
  const existing = readJson<Candidate[]>(paths.candidates, [])
  const bySlug = new Map(existing.map((c) => [c.slug, c]))

  const missing: string[] = []
  for (const d of DRAFTS) {
    const entry = roster.get(d.slug)
    if (!entry) {
      missing.push(d.slug)
      continue
    }
    const ety = etymology.get(d.slug)
    const axes = Object.fromEntries(AXIS_KEYS.map((k, i) => [k, d.axes[i]])) as Axes

    bySlug.set(d.slug, {
      slug: d.slug,
      arabic: { vowelled: ety?.vowelled ?? entry.arabic, plain: entry.arabic },
      spellings: d.spellings.map(([latin, commonness]) => ({ latin, commonness })),
      meaning: { short: d.short, long: d.long },
      root: ety?.root ?? null,
      gender: entry.gender,
      category: d.category,
      origin: d.origin,
      axes,
      notes: d.notes ?? [],
      sources: { wikidata: entry.wikidata, wiktionary: ety?.wiktionary ?? null, verifiedAgainst: [], scrapedFrom: [] },
      prominence: entry.prominence,
      verified: false,
      embedding: null,
    } as Candidate)
  }

  writeJson(paths.candidates, [...bySlug.values()])
  log('seed', `wrote ${bySlug.size} draft candidates (verified: false)`)
  if (missing.length) log('seed', `not in roster, skipped: ${missing.join(', ')}`)
}

main()
