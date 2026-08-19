/**
 * Step 3 — draft meanings, axis scores, spellings and notes with Claude.
 *
 * This step produces a DRAFT. Nothing it writes is publishable until a human has
 * checked it against Lane's Lexicon / Hans Wehr and set `verified`. The whole
 * point of committing the output as JSON is that the review is an ordinary diff.
 *
 * Two design constraints shape the request:
 *
 *  1. Names are scored in BATCHES against a frozen rubric with fixed anchors.
 *     Scoring one at a time yields numbers that look comparable and are not.
 *  2. The rubric and system prompt are byte-stable across the run and cached.
 *     Anything volatile after the cache breakpoint would invalidate it.
 */
import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { z } from 'zod'
import { paths, readJson, writeJson, log, chunk } from './lib/io.ts'
import { renderRubric, SCORING_SYSTEM_PROMPT, RUBRIC_VERSION } from './lib/rubric.ts'
import type { RosterEntry } from './1-fetch-roster.ts'
import type { Etymology } from './2-fetch-etymology.ts'
import { CATEGORY_IDS } from '../src/lib/axes.ts'
import type { Candidate } from '../src/data/schema.ts'

const MODEL = 'claude-opus-5'
const BATCH_SIZE = 12

const DraftSchema = z.object({
  names: z.array(
    z.object({
      slug: z.string(),
      arabicVowelled: z.string().describe('The name in Arabic with full harakat.'),
      spellings: z
        .array(
          z.object({
            latin: z.string(),
            commonness: z
              .number()
              .describe(
                'Relative frequency of THIS transliteration among transliterations of THIS name, 0..1. Not a claim about the popularity of the name itself.',
              ),
          }),
        )
        .describe('Common English transliterations, most common first. Include the given one.'),
      meaningShort: z.string().describe('Three to six words.'),
      meaningLong: z.string().describe('One or two sentences. Say what the word denotes and, where relevant, its Quranic or classical use.'),
      rootLetters: z
        .array(z.string())
        .describe('Triliteral root letters in Arabic, or an empty array for names with no Arabic root.'),
      category: z.enum(CATEGORY_IDS as [string, ...string[]]),
      origin: z.enum(['quranic', 'hadith', 'classical', 'regional']),
      axes: z.object({
        pronounceability: z.number(),
        syllableWeight: z.number(),
        tone: z.number(),
        sound: z.number(),
      }),
      notes: z.array(
        z.object({
          kind: z.enum([
            'requires-abd-prefix',
            'scholarly-disagreement',
            'cross-language',
            'usage',
          ]),
          text: z.string(),
        }),
      ),
      uncertain: z
        .array(z.string())
        .describe('Fields you are not confident about, so review can prioritise them.'),
    }),
  ),
})

interface Input {
  slug: string
  english: string
  arabic: string
  gender: string
  sourcedRoot: string | null
  sourcedVowelled: string | null
}

function buildBatchPrompt(items: Input[]): string {
  const rows = items.map((i) => {
    const facts = [
      `slug: ${i.slug}`,
      `english label: ${i.english}`,
      `arabic (unvowelled): ${i.arabic}`,
      `gender class: ${i.gender}`,
      i.sourcedRoot ? `root (sourced from Wiktionary — treat as correct): ${i.sourcedRoot}` : null,
      i.sourcedVowelled
        ? `vowelled form (sourced from Wiktionary — reuse verbatim): ${i.sourcedVowelled}`
        : null,
    ].filter(Boolean)
    return `- ${facts.join('\n  ')}`
  })

  return `Draft entries for the following ${items.length} names.\n\n${rows.join('\n\n')}\n\nReturn one object per name, echoing the slug exactly.`
}

async function main() {
  const limit = Number(process.env.LIMIT ?? 150)
  const roster = readJson<RosterEntry[]>(paths.roster, [])
  const etymology = new Map(
    readJson<Etymology[]>(paths.etymology, []).map((e) => [e.slug, e]),
  )
  if (!roster.length) throw new Error('No roster. Run `npm run data:roster` first.')

  const existing = readJson<Candidate[]>(paths.candidates, [])
  const byslug = new Map(existing.map((c) => [c.slug, c]))

  // Same stratification as the review queue: prominence alone would draft
  // 130 boys and 20 girls.
  const pools = {
    boy: roster.filter((e) => e.gender === 'boy'),
    girl: roster.filter((e) => e.gender === 'girl'),
    unisex: roster.filter((e) => e.gender === 'unisex'),
  }
  const unisexShare = Math.min(pools.unisex.length, Math.round(limit * 0.1))
  const perGender = Math.floor((limit - unisexShare) / 2)
  const wanted = [
    ...pools.boy.slice(0, perGender),
    ...pools.girl.slice(0, perGender),
    ...pools.unisex.slice(0, unisexShare),
  ]

  const todo = wanted.filter((e) => !byslug.has(e.slug))
  log('enrich', `${wanted.length} in scope, ${byslug.size} already drafted, ${todo.length} to draft`)
  if (!todo.length) return

  const client = new Anthropic()
  const rubric = renderRubric()

  for (const [index, batch] of chunk(todo, BATCH_SIZE).entries()) {
    const inputs: Input[] = batch.map((e) => {
      const ety = etymology.get(e.slug)
      return {
        slug: e.slug,
        english: e.english,
        arabic: e.arabic,
        gender: e.gender,
        sourcedRoot: ety?.root ? ety.root.letters.join(' ') : null,
        sourcedVowelled: ety?.vowelled ?? null,
      }
    })

    const response = await client.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      thinking: { type: 'adaptive' },
      system: [
        { type: 'text', text: SCORING_SYSTEM_PROMPT },
        // Cache breakpoint sits after the rubric: it is identical on every
        // request, and the per-batch name list follows it.
        { type: 'text', text: rubric, cache_control: { type: 'ephemeral' } },
      ],
      messages: [{ role: 'user', content: buildBatchPrompt(inputs) }],
      output_config: { format: zodOutputFormat(DraftSchema) },
    })

    const parsed = response.parsed_output
    if (!parsed) {
      log('enrich', `batch ${index + 1}: no parsed output, skipping`)
      continue
    }

    for (const draft of parsed.names) {
      const source = batch.find((e) => e.slug === draft.slug)
      if (!source) {
        log('enrich', `  ! model returned unknown slug "${draft.slug}" — dropped`)
        continue
      }
      const ety = etymology.get(source.slug)
      // A sourced root always wins over a proposed one.
      const root = ety?.root
        ? { ...ety.root, source: 'lane' as const }
        : draft.rootLetters.length >= 2
          ? { letters: draft.rootLetters, latin: draft.rootLetters.join('-'), source: 'derived' as const }
          : null

      byslug.set(source.slug, {
        slug: source.slug,
        arabic: {
          vowelled: ety?.vowelled ?? draft.arabicVowelled,
          plain: source.arabic,
        },
        spellings: draft.spellings.sort((a, b) => b.commonness - a.commonness),
        meaning: { short: draft.meaningShort, long: draft.meaningLong },
        root,
        gender: source.gender,
        category: draft.category,
        origin: draft.origin,
        axes: draft.axes,
        // Filled in by 8-lexicon-check.ts.
        lexicon: null,
        notes: draft.notes.map((n) => ({ ...n, sources: [] })),
        sources: {
          wikidata: source.wikidata,
          wiktionary: ety?.wiktionary ?? null,
          verifiedAgainst: [],
          scrapedFrom: [],
        },
        prominence: source.prominence,
        // Never set by this script. Only a human sets this.
        verified: false,
        embedding: null,
      } satisfies Candidate)
    }

    const usage = response.usage
    log(
      'enrich',
      `batch ${index + 1}: ${parsed.names.length} drafted · cache read ${usage.cache_read_input_tokens ?? 0} tok`,
    )
    // Written after every batch so an interrupted run keeps its work.
    writeJson(paths.candidates, [...byslug.values()])
  }

  const all = [...byslug.values()]
  const flagged = all.filter((c) => c.notes.some((n) => n.kind === 'requires-abd-prefix'))
  log('enrich', `wrote ${all.length} candidates (rubric v${RUBRIC_VERSION})`)
  log('enrich', `${flagged.length} carry an Abd- prefix note: ${flagged.map((f) => f.slug).join(', ')}`)
  log('enrich', 'NOTHING here is verified. Review the diff, then set verified: true per entry.')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
