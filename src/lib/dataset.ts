import raw from '~/data/names.json'
import type { Dataset, IslamicName } from '~/data/schema'
import type { Gender } from '~/lib/url-state'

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

export function neighboursOf(slug: string): IslamicName[] {
  return (dataset.neighbours[slug] ?? [])
    .map((s) => byslug.get(s))
    .filter((n): n is IslamicName => Boolean(n))
}

export function primarySpelling(name: IslamicName): string {
  return name.spellings[0]?.latin ?? name.slug
}

export const ORIGIN_LABEL: Record<IslamicName['origin'], string> = {
  quranic: 'Qur’anic',
  hadith: 'From hadith',
  classical: 'Classical Arabic',
  regional: 'Regional',
}
