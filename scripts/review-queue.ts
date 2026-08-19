/**
 * The review queue — what to verify next, and in what order.
 *
 * Verification is the scarce resource in this project, not code and not tokens.
 * This decides where it goes. See scripts/lib/select.ts for why the ordering is
 * stratified rather than a straight prominence ranking.
 */
import { paths, readJson, log } from './lib/io.ts'
import { loadSelection } from './lib/select.ts'
import type { Candidate } from '../src/data/schema.ts'

const TARGET = Number(process.argv[2] ?? 150)

function main() {
  const { selected, stats } = loadSelection(TARGET)
  const candidates = readJson<Candidate[]>(paths.candidates, [])
  const verified = new Set(candidates.filter((c) => c.verified).map((c) => c.slug))
  const drafted = new Set(candidates.map((c) => c.slug))

  log('queue', `${stats.roster} in roster → ${stats.qualified} qualify as Arabic names`)
  log('queue', `target ${TARGET}: ${stats.perGender} boys + ${stats.perGender} girls + ${stats.unisexShare} unisex`)
  log('queue', `${verified.size} verified · ${drafted.size} drafted · ${selected.length - verified.size} pending`)
  console.log()

  let n = 0
  for (const { entry, etymology } of selected) {
    if (verified.has(entry.slug)) continue
    n++
    const marks = [
      drafted.has(entry.slug) ? 'drafted' : 'not-drafted',
      etymology?.root ? `root ${etymology.root.latin}` : 'no sourced root',
      entry.needsSlugReview ? 'SLUG CONFLICT' : '',
    ]
      .filter(Boolean)
      .join(' · ')
    console.log(
      `${String(n).padStart(3)}. ${entry.gender.padEnd(7)} ${entry.english.padEnd(18)} ${entry.arabic.padEnd(14)} ${marks}`,
    )
    console.log(`     ${entry.wikidata}${etymology?.wiktionary ? `  ·  ${etymology.wiktionary}` : ''}`)
  }
}

main()
