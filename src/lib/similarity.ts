import type { IslamicName } from '../data/schema.ts'
import { AXIS_IDS } from './axes.ts'

/**
 * Blended similarity: shared triliteral root and meaning category are strong
 * explainable signals; embedding distance breaks ties within them.
 *
 * The ordering of the weights is the design. Root dominance is deliberate —
 * Mahmoud and Ahmad have quite different glosses, so a pure semantic embedding
 * misses their relationship entirely, and that relationship is the one a parent
 * recognises instantly.
 */
const W = {
  root: 0.5,
  category: 0.15,
  axes: 0.2,
  embedding: 0.15,
} as const

export type Reason = 'root' | 'category' | 'axes' | 'semantic'

export interface Neighbour {
  slug: string
  score: number
  /** Why this name surfaced, so the UI can say so rather than gesture at a distance. */
  reason: Reason
}

function sharedRoot(a: IslamicName, b: IslamicName): boolean {
  if (!a.root || !b.root) return false
  if (a.root.letters.length !== b.root.letters.length) return false
  return a.root.letters.every((l, i) => l === b.root!.letters[i])
}

/**
 * Compared over the axes BOTH names carry. Axis coverage is sparse — `tone` is
 * absent wherever the gloss used no vocabulary the term map reads — and treating
 * a missing score as 0 would make two names look alike purely for sharing a gap.
 */
function axisSimilarity(a: IslamicName, b: IslamicName): number {
  let sum = 0
  let shared = 0
  for (const id of AXIS_IDS) {
    const x = a.axes[id]
    const y = b.axes[id]
    if (typeof x !== 'number' || typeof y !== 'number') continue
    sum += (x - y) ** 2
    shared++
  }
  // No overlap means no evidence either way, which is 0, not "identical".
  if (shared === 0) return 0
  return 1 - Math.sqrt(sum) / Math.sqrt(shared)
}

function cosine(a: number[], b: number[]): number {
  let dot = 0
  let na = 0
  let nb = 0
  for (let i = 0; i < a.length; i++) {
    const x = a[i] ?? 0
    const y = b[i] ?? 0
    dot += x * y
    na += x * x
    nb += y * y
  }
  if (na === 0 || nb === 0) return 0
  // Map -1..1 into 0..1; embeddings rarely go negative but clamping is free.
  return (dot / (Math.sqrt(na) * Math.sqrt(nb)) + 1) / 2
}

export function scorePair(
  a: IslamicName,
  b: IslamicName,
  embeddings?: Record<string, number[]>,
): Neighbour {
  const root = sharedRoot(a, b)
  const category = a.category === b.category
  const axes = axisSimilarity(a, b)

  const ea = embeddings?.[a.slug]
  const eb = embeddings?.[b.slug]
  const semantic = ea && eb ? cosine(ea, eb) : 0

  const score =
    (root ? W.root : 0) +
    (category ? W.category : 0) +
    W.axes * axes +
    W.embedding * semantic

  // The reason shown to the user is the strongest *explainable* contributor.
  // "Semantic" is the honest label when nothing structural connects them, and
  // it is deliberately last — an unexplainable reason is the weakest one to give.
  const reason: Reason = root
    ? 'root'
    : category
      ? 'category'
      : axes > semantic
        ? 'axes'
        : 'semantic'

  return { slug: b.slug, score, reason }
}

export function neighboursFor(
  name: IslamicName,
  pool: IslamicName[],
  embeddings?: Record<string, number[]>,
  limit = 5,
): Neighbour[] {
  return pool
    .filter((other) => other.slug !== name.slug)
    // A neighbour on the other gender plane cannot be jumped to, so it is not
    // a neighbour. Unisex names bridge both.
    .filter(
      (other) =>
        other.gender === name.gender ||
        other.gender === 'unisex' ||
        name.gender === 'unisex',
    )
    .map((other) => scorePair(name, other, embeddings))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
}

export const REASON_LABEL: Record<Reason, string> = {
  root: 'Shares a root',
  category: 'Similar meaning',
  axes: 'Similar feel',
  semantic: 'Related',
}
