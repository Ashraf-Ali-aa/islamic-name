/**
 * Step 5 — compile the shipped bundle.
 *
 * Three things happen here that matter:
 *
 *  1. Only VERIFIED candidates ship. An unverified entry is a model's draft of a
 *     religious claim about someone's child's name; it does not go out under a
 *     label the reader will read as fact. `ALLOW_UNVERIFIED=1` exists for local
 *     UI work and is refused when building for production.
 *  2. `prominence` and `embedding` are STRIPPED. Prominence would be read as a
 *     popularity statistic, which it is not. Embeddings are build-time input.
 *  3. Neighbours are precomputed, so the client ships a lookup rather than an
 *     O(n²) scorer and a vector file.
 */
import { paths, readJson, writeJson, log } from './lib/io.ts'
import { NameSchema, DatasetSchema, type IslamicName, type Candidate } from '../src/data/schema.ts'
import { neighboursFor } from '../src/lib/similarity.ts'

const ALLOW_UNVERIFIED = process.env.ALLOW_UNVERIFIED === '1'
const IS_CI = process.env.CI === 'true'

function main() {
  const candidates = readJson<Candidate[]>(paths.candidates, [])
  if (!candidates.length) throw new Error('No candidates. Run `npm run data:enrich` first.')

  if (ALLOW_UNVERIFIED && IS_CI) {
    throw new Error(
      'ALLOW_UNVERIFIED=1 is refused in CI. Unverified drafts must not reach production.',
    )
  }

  const verified = candidates.filter((c) => c.verified)
  const unverified = candidates.length - verified.length
  const shipping = ALLOW_UNVERIFIED ? candidates : verified

  if (ALLOW_UNVERIFIED) {
    log('build', `⚠ ALLOW_UNVERIFIED — shipping ${unverified} UNVERIFIED drafts. Local use only.`)
  } else if (unverified > 0) {
    log('build', `${unverified} unverified candidates held back; ${verified.length} shipping`)
  }

  if (!shipping.length) {
    throw new Error(
      'Nothing verified yet. Review data/candidates.json and set verified: true, ' +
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

  const dataset = DatasetSchema.parse({
    version: 1,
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
  log('build', `wrote ${names.length} names → ${paths.dataset}`)
  log('build', `boys ${byGender.boy ?? 0} · girls ${byGender.girl ?? 0} · unisex ${byGender.unisex ?? 0}`)
}

main()
