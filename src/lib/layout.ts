import type { IslamicName } from '~/data/schema'
import { AXIS_IDS, type AxisId } from '~/lib/axes'

/**
 * Where each name sits on the plane, as 0..1 fractions.
 *
 * NOT the raw axis scores. Raw scores are badly clustered — most classical names
 * score era ≈ 0.05 and pronounceability ≈ 0.8, so plotting them directly leaves
 * four-fifths of the plane empty and crowds everything into one corner, which is
 * unusable with a thumb.
 *
 * So positions are percentile ranks within the names currently shown. Order is
 * preserved exactly; only the spacing changes. The cost is that distance on
 * screen no longer reads as difference in score — two adjacent points may be
 * near-identical or quite far apart. That is the right trade here: the plane is
 * for *finding* names, and the raw scores remain what sorting and similarity use.
 *
 * Ties share a position, so genuinely equal names do not get spread apart.
 */
export type Positions = Record<string, Record<AxisId, number>>

export function computePositions(names: IslamicName[]): Positions {
  const positions: Positions = Object.fromEntries(
    names.map((n) => [n.slug, {} as Record<AxisId, number>]),
  )
  if (names.length === 0) return positions

  for (const axis of AXIS_IDS) {
    const sorted = [...names].sort((a, b) => a.axes[axis] - b.axes[axis])

    let i = 0
    while (i < sorted.length) {
      // Group equal scores and give the whole group the mean of their ranks.
      let j = i
      while (
        j + 1 < sorted.length &&
        sorted[j + 1]!.axes[axis] === sorted[i]!.axes[axis]
      ) {
        j++
      }
      const meanRank = (i + j) / 2
      const fraction = sorted.length === 1 ? 0.5 : meanRank / (sorted.length - 1)
      for (let k = i; k <= j; k++) {
        positions[sorted[k]!.slug]![axis] = fraction
      }
      i = j + 1
    }
  }

  return positions
}
