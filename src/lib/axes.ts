/**
 * The four axes of the plane.
 *
 * Chosen for low mutual correlation — a plane of two correlated axes collapses
 * into a diagonal with empty corners.
 *
 * Notably absent: popularity/familiarity. A model cannot know naming frequency,
 * and asking it produces a confident fabrication. Wikidata prominence orders the
 * review queue instead, and never reaches the UI.
 *
 * Also absent: era (classical vs contemporary). It was here, and it was removed
 * because nothing could score it. The corpus is built from name-site glosses,
 * and no property of a spelling or a gloss reveals when a name came into use —
 * so the axis was offered, scored for nothing, and drew an empty plane. An axis
 * the data cannot support is worse than one less axis. If a future enrichment
 * pass establishes era for a real share of the corpus, it belongs back here.
 *
 * All scores are 0..1. Pole labels are what the user actually sees on the axis
 * picker, so they are part of the product, not documentation.
 */
export const AXES = {
  pronounceability: {
    id: 'pronounceability',
    label: 'Pronounceability',
    low: 'Takes practice',
    high: 'Easy to say',
    help: 'How readily an English speaker gets it right on first sight.',
  },
  syllableWeight: {
    id: 'syllableWeight',
    label: 'Length',
    low: 'Short',
    high: 'Long',
    help: 'Syllable count and weight, not letter count.',
  },
  tone: {
    id: 'tone',
    label: 'Meaning',
    low: 'Devotional',
    high: 'Worldly',
    help: 'Whether the meaning points to worship and the divine, or to the world — beauty, nature, strength.',
  },
  sound: {
    id: 'sound',
    label: 'Sound',
    low: 'Soft',
    high: 'Strong',
    help: 'The phonetic character of the name — flowing and open, or emphatic and closed.',
  },
} as const

export type AxisId = keyof typeof AXES
export const AXIS_IDS = Object.keys(AXES) as AxisId[]

export function isAxisId(value: unknown): value is AxisId {
  return typeof value === 'string' && value in AXES
}

/**
 * Meaning category drives point colour, giving the plane a third dimension for
 * free. It is categorical, which is exactly why it cannot be an axis.
 */
export const CATEGORIES = {
  devotion: { label: 'Devotion', hue: 262 },
  virtue: { label: 'Virtue', hue: 158 },
  knowledge: { label: 'Knowledge', hue: 199 },
  light: { label: 'Light', hue: 43 },
  beauty: { label: 'Beauty', hue: 330 },
  nature: { label: 'Nature', hue: 122 },
  strength: { label: 'Strength', hue: 12 },
  lineage: { label: 'Lineage', hue: 25 },
} as const

export type CategoryId = keyof typeof CATEGORIES
export const CATEGORY_IDS = Object.keys(CATEGORIES) as CategoryId[]

export function categoryColor(id: CategoryId, opts?: { muted?: boolean }) {
  const { hue } = CATEGORIES[id]
  return opts?.muted
    ? `oklch(0.72 0.055 ${hue})`
    : `oklch(0.63 0.155 ${hue})`
}
