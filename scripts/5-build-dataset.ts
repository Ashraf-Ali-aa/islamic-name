/**
 * Step 5 — compile the shipped bundle.
 *
 * Three things happen here that matter:
 *
 *  1. An entry ships only if it is VERIFIED or ATTRIBUTED. A bare unverified
 *     entry is a model's draft of a religious claim about someone's child's
 *     name; it does not go out under a label the reader will read as fact.
 *     `ALLOW_UNVERIFIED=1` exists for local UI work and is refused in CI.
 *  2. `prominence` and `embedding` are STRIPPED. Prominence would be read as a
 *     popularity statistic, which it is not. Embeddings are build-time input.
 *  3. Neighbours are precomputed, so the client ships a lookup rather than an
 *     O(n²) scorer and a vector file.
 */
import { resolve } from 'node:path'
import { ROOT, paths, readJson, writeJson, log } from './lib/io.ts'
import { NameSchema, DatasetSchema, type IslamicName, type Candidate } from '../src/data/schema.ts'
import { neighboursFor } from '../src/lib/similarity.ts'

const ALLOW_UNVERIFIED = process.env.ALLOW_UNVERIFIED === '1'
const IS_CI = process.env.CI === 'true'

/**
 * An entry whose meaning is quoted from named sources, with URLs, makes a
 * different claim from one a model drafted: "these sites say this" rather than
 * "this is what it means". The card renders that attribution, so the reader is
 * never told the meaning is checked when it is not. That is why attributed
 * entries are allowed through the production gate and model drafts are not.
 */
function isAttributed(c: Candidate): boolean {
  return (c.sources.scrapedFrom?.length ?? 0) > 0
}

function main() {
  const enriched = readJson<Candidate[]>(paths.candidates, [])
  const scraped = readJson<Candidate[]>(resolve(ROOT, 'data/scraped-candidates.json'), [])
  const candidates = [...enriched, ...scraped]
  if (!candidates.length) {
    throw new Error('No candidates. Run `npm run data:enrich` or `npm run data:scraped` first.')
  }

  if (ALLOW_UNVERIFIED && IS_CI) {
    throw new Error(
      'ALLOW_UNVERIFIED=1 is refused in CI. Unverified drafts must not reach production.',
    )
  }

  const publishable = candidates.filter((c) => c.verified || isAttributed(c))
  const held = candidates.length - publishable.length

  // Collapse slug collisions only AFTER the gate. Deduping first would let a
  // held-back draft shadow an entry that was allowed to ship, silently losing
  // the name entirely rather than falling back to the version that qualifies.
  const shipping: Candidate[] = []
  const seen = new Set<string>()
  for (const c of ALLOW_UNVERIFIED ? candidates : publishable) {
    if (seen.has(c.slug)) continue
    seen.add(c.slug)
    shipping.push(c)
  }

  const verifiedCount = shipping.filter((c) => c.verified).length
  const attributedCount = shipping.filter((c) => !c.verified && isAttributed(c)).length

  if (ALLOW_UNVERIFIED) {
    log('build', `⚠ ALLOW_UNVERIFIED — shipping ${held} unattributed drafts too. Local use only.`)
  } else if (held > 0) {
    log('build', `${held} unverified, unattributed drafts held back`)
  }
  log('build', `${verifiedCount} verified · ${attributedCount} attributed to source sites`)

  if (!shipping.length) {
    throw new Error(
      'Nothing publishable. Review data/candidates.json and set verified: true, ' +
        'run `npm run data:scraped` for attributed entries, ' +
        'or run with ALLOW_UNVERIFIED=1 for local UI work.',
    )
  }

  const names: IslamicName[] = []
  const problems: string[] = []
  for (const c of shipping) {
    // Strip the review-only fields by omission rather than deletion, so a new
    // pipeline field never leaks to the client just because nobody remembered.
    const candidate = {
      slug: c.slug,
      arabic: c.arabic,
      spellings: c.spellings,
      meaning: c.meaning,
      root: c.root,
      gender: c.gender,
      category: c.category,
      origin: c.origin,
      axes: c.axes,
      lexicon: c.lexicon ?? null,
      notes: c.notes,
      sources: c.sources,
    }
    const parsed = NameSchema.safeParse(candidate)
    if (!parsed.success) {
      problems.push(`${c.slug}: ${parsed.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`)
      continue
    }
    names.push(parsed.data)
  }

  if (problems.length) {
    log('build', `${problems.length} entries failed validation:`)
    for (const p of problems) log('build', `  ✗ ${p}`)
    throw new Error('Fix the entries above, then rebuild.')
  }

  const embeddings = readJson<Record<string, number[]>>(paths.embeddings, {})
  const embeddingCount = names.filter((n) => embeddings[n.slug]).length
  log(
    'build',
    embeddingCount
      ? `${embeddingCount}/${names.length} have embeddings (similarity tiebreak active)`
      : 'no embeddings — similarity uses root + category + axes only',
  )

  const neighbours: Record<string, string[]> = {}
  for (const name of names) {
    neighbours[name.slug] = neighboursFor(name, names, embeddings, 5).map((n) => n.slug)
  }

  const provenance = {
    lexiconBacked: names.filter((n) => n.lexicon?.agrees).length,
    lexiconDiffers: names.filter((n) => n.lexicon && !n.lexicon.agrees).length,
    quotedOnly: names.filter((n) => !n.lexicon).length,
  }

  const dataset = DatasetSchema.parse({
    version: 1,
    provenance,
    // Date only: a timestamp would churn the diff on every rebuild.
    generatedAt: new Date().toISOString().slice(0, 10),
    unverified: shipping.some((c) => !c.verified),
    names,
    neighbours,
  })

  writeJson(paths.dataset, dataset)
  const byGender = names.reduce<Record<string, number>>((acc, n) => {
    acc[n.gender] = (acc[n.gender] ?? 0) + 1
    return acc
  }, {})
  log(
    'build',
    `lexicon: ${provenance.lexiconBacked} backed by Lane, ${provenance.lexiconDiffers} differing, ${provenance.quotedOnly} quoted only`,
  )
  log('build', `wrote ${names.length} names → ${paths.dataset}`)
  log('build', `boys ${byGender.boy ?? 0} · girls ${byGender.girl ?? 0} · unisex ${byGender.unisex ?? 0}`)
}

main()
