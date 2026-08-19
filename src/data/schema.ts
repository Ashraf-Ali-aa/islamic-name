import { z } from 'zod'
import { AXIS_IDS, CATEGORY_IDS } from '../lib/axes.ts'

const unit = z.number().min(0).max(1)

/**
 * A note attached to a name. Per the design decision, notes render inline in
 * the card only — there is no marker on the plane point. That places the whole
 * burden of being noticed on this text, so it is written plainly and without
 * hedging, and `kind` exists so the card can order the important ones first.
 */
export const NoteSchema = z.object({
  kind: z.enum([
    // Divine names: not used bare, only in the `Abd al-` construction.
    'requires-abd-prefix',
    // Known scholarly disagreement. States the disagreement; never adjudicates it.
    'scholarly-disagreement',
    // Fine in Arabic, unfortunate in another language the family may speak.
    'cross-language',
    // Anything else worth saying about usage.
    'usage',
  ]),
  text: z.string().min(1),
  /** Where the claim comes from. Empty means unsourced, which the card shows. */
  sources: z.array(z.string()).default([]),
})

export const SpellingSchema = z.object({
  latin: z.string().min(1),
  /**
   * Estimated commonness in English-speaking countries, 0..1. An estimate, and
   * used only to order the variant carousel — the UI presents variants as
   * equals ("also written as"), never as default-plus-alternatives.
   */
  commonness: unit,
})

export const NameSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/),

  /** Both forms are stored so the harakat toggle is a lookup, not a regex. */
  arabic: z.object({
    vowelled: z.string().min(1),
    plain: z.string().min(1),
  }),

  /** Ordered by `commonness`. The first is shown first; it is not "correct". */
  spellings: z.array(SpellingSchema).min(1),

  meaning: z.object({
    short: z.string().min(1),
    long: z.string().min(1),
  }),

  /**
   * Triliteral (occasionally quadriliteral) root, as individual letters.
   * The strongest similarity signal in this domain and the one users find
   * delightful — Muhammad/Ahmad/Hamid/Mahmoud all sit on ح-م-د.
   */
  root: z
    .object({ letters: z.array(z.string()).min(2).max(4), latin: z.string() })
    .nullable(),

  gender: z.enum(['boy', 'girl', 'unisex']),
  category: z.enum(CATEGORY_IDS as [string, ...string[]]),
  origin: z.enum(['quranic', 'hadith', 'classical', 'regional']),

  axes: z.object(
    Object.fromEntries(AXIS_IDS.map((id) => [id, unit])) as Record<
      (typeof AXIS_IDS)[number],
      typeof unit
    >,
  ),

  notes: z.array(NoteSchema).default([]),

  /** Provenance for the roster half of the record. */
  sources: z.object({
    wikidata: z.string().nullable(),
    wiktionary: z.string().nullable(),
    /** What the meaning was checked against. Empty array => not yet verified. */
    verifiedAgainst: z.array(z.string()).default([]),
  }),
})

export type IslamicName = z.infer<typeof NameSchema>
export type Note = z.infer<typeof NoteSchema>
export type Spelling = z.infer<typeof SpellingSchema>

/** The shipped bundle. Verified entries only; prominence is stripped. */
export const DatasetSchema = z.object({
  version: z.number().int(),
  generatedAt: z.string(),
  /**
   * True when the bundle contains model drafts nobody has checked. The app must
   * not claim entries are verified when they are not — the claim is the whole
   * value of the entry, and a false one is worse than no claim at all.
   */
  unverified: z.boolean().default(false),
  names: z.array(NameSchema),
  /** slug -> neighbour slugs, precomputed at build time. */
  neighbours: z.record(z.string(), z.array(z.string())),
})

export type Dataset = z.infer<typeof DatasetSchema>

/**
 * The pipeline-side record. Carries the fields that exist to serve the review
 * process rather than the reader, and which must not reach the client.
 */
export const CandidateSchema = NameSchema.partial({
  meaning: true,
  axes: true,
  category: true,
  origin: true,
}).extend({
  /**
   * Wikipedia sitelink + bearer counts from Wikidata. Real observed data, but a
   * proxy for historical prominence, not for how many babies are named this.
   * Orders the review queue. Never shipped, never rendered.
   */
  prominence: z.number(),
  verified: z.boolean().default(false),
  /** Float vector for the similarity tiebreak. Stripped before shipping. */
  embedding: z.array(z.number()).nullable().default(null),
})

export type Candidate = z.infer<typeof CandidateSchema>
