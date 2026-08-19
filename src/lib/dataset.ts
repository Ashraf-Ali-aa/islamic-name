import raw from '~/data/names.json'
import type { Dataset, IslamicName } from '~/data/schema'
import type { Gender } from '~/lib/url-state'
import { AXIS_IDS, type AxisId } from '~/lib/axes'

/**
 * The dataset is a build-time import: ~150 names is small enough to ship whole,
 * and shipping it whole is what lets the plane, the list and the prerendered
 * per-name pages all read from one source with no fetching.
 */
export const dataset = raw as unknown as Dataset

export const byslug = new Map(dataset.names.map((n) => [n.slug, n]))

export function getName(slug: string): IslamicName | undefined {
  return byslug.get(slug)
}

/** Unisex names appear on both planes — that is the point of the category. */
export function namesFor(gender: Gender): IslamicName[] {
  return dataset.names.filter((n) => n.gender === gender || n.gender === 'unisex')
}

/**
 * Only the names that carry a score for BOTH chosen axes. Axis coverage is
 * sparse — see the note on `axes` in the schema — so the plane is a view over a
 * subset, and the caller is expected to say how large that subset is rather
 * than quietly showing fewer points than the user asked for.
 */
export function namesOnPlane(
  names: IslamicName[],
  x: AxisId,
  y: AxisId,
): IslamicName[] {
  return names.filter(
    (n) => typeof n.axes[x] === 'number' && typeof n.axes[y] === 'number',
  )
}

/** How many names in the whole dataset carry a score for each axis. */
export function axisCoverage(names: IslamicName[]): Record<AxisId, number> {
  const counts = Object.fromEntries(AXIS_IDS.map((id) => [id, 0])) as Record<AxisId, number>
  for (const n of names) {
    for (const id of AXIS_IDS) if (typeof n.axes[id] === 'number') counts[id]++
  }
  return counts
}

export function neighboursOf(slug: string): IslamicName[] {
  return (dataset.neighbours[slug] ?? [])
    .map((s) => byslug.get(s))
    .filter((n): n is IslamicName => Boolean(n))
}

export function primarySpelling(name: IslamicName): string {
  return name.spellings[0]?.latin ?? name.slug
}

export const ORIGIN_LABEL: Record<NonNullable<IslamicName['origin']>, string> = {
  quranic: 'Qur’anic',
  hadith: 'From hadith',
  classical: 'Classical Arabic',
  regional: 'Regional',
}
