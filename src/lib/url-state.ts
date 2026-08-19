import { AXIS_IDS, isAxisId, type AxisId } from '~/lib/axes'

export type Gender = 'boy' | 'girl'

export interface ExploreSearch {
  g: Gender
  x: AxisId
  y: AxisId
  /** Selected name slug. Absent means nothing selected yet. */
  n?: string
}

const DEFAULT_X: AxisId = 'pronounceability'
const DEFAULT_Y: AxisId = 'era'

/**
 * Every view is linkable: gender, both axes and the selection all live in the
 * URL. That is what makes "look at this one" work over a message, and it is
 * also what lets the prerenderer reach these states.
 */
export function validateExploreSearch(input: Record<string, unknown>): ExploreSearch {
  const g: Gender = input.g === 'girl' ? 'girl' : 'boy'
  const x = isAxisId(input.x) ? input.x : DEFAULT_X
  let y = isAxisId(input.y) ? input.y : DEFAULT_Y
  // A plane of one axis against itself is a straight line. Silently fix rather
  // than error — this is reachable by hand-editing a URL.
  if (y === x) y = AXIS_IDS.find((id) => id !== x) ?? DEFAULT_Y
  const n = typeof input.n === 'string' && /^[a-z0-9-]+$/.test(input.n) ? input.n : undefined
  return { g, x, y, ...(n ? { n } : {}) }
}
