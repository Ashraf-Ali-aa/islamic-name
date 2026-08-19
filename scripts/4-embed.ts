/**
 * Step 4 — embeddings, used only as the tiebreak inside the similarity blend.
 *
 * Anthropic has no embeddings endpoint; Voyage is their recommended partner.
 * This step is OPTIONAL by design: embeddings carry 15% of the similarity
 * weight, and root + category + axis distance carry the other 85%. Without a
 * VOYAGE_API_KEY the app still gives good, and more explainable, neighbours.
 */
import { paths, readJson, writeJson, log, chunk } from './lib/io.ts'
import type { Candidate } from '../src/data/schema.ts'

const MODEL = 'voyage-3'
const ENDPOINT = 'https://api.voyageai.com/v1/embeddings'

/**
 * What gets embedded. Meaning carries the semantic signal; the transliteration
 * and Arabic are included because the user asked for spelling and script to
 * inform similarity. Axis scores are deliberately excluded — they already have
 * their own term in the blend, and double-counting would drown the semantics.
 */
function embeddingText(c: Candidate): string {
  return [
    c.spellings.map((s) => s.latin).join(', '),
    c.arabic.plain,
    c.meaning?.short ?? '',
    c.meaning?.long ?? '',
  ]
    .filter(Boolean)
    .join(' — ')
}

async function embed(texts: string[], apiKey: string): Promise<number[][]> {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ model: MODEL, input: texts, input_type: 'document' }),
  })
  if (!res.ok) throw new Error(`Voyage ${res.status}: ${await res.text()}`)
  const json = (await res.json()) as { data: Array<{ embedding: number[]; index: number }> }
  return json.data.sort((a, b) => a.index - b.index).map((d) => d.embedding)
}

async function main() {
  const apiKey = process.env.VOYAGE_API_KEY
  if (!apiKey) {
    log('embed', 'VOYAGE_API_KEY not set — skipping.')
    log('embed', 'Similarity falls back to root + category + axis distance (85% of the blend).')
    return
  }

  const candidates = readJson<Candidate[]>(paths.candidates, [])
  const withMeaning = candidates.filter((c) => c.meaning?.short)
  if (!withMeaning.length) throw new Error('No drafted candidates. Run `npm run data:enrich` first.')

  const cache = readJson<Record<string, number[]>>(paths.embeddings, {})
  const todo = withMeaning.filter((c) => !cache[c.slug])
  log('embed', `${withMeaning.length} candidates, ${todo.length} to embed`)

  for (const batch of chunk(todo, 64)) {
    const vectors = await embed(batch.map(embeddingText), apiKey)
    batch.forEach((c, i) => {
      const v = vectors[i]
      if (v) cache[c.slug] = v
    })
    writeJson(paths.embeddings, cache)
    log('embed', `${Object.keys(cache).length}/${withMeaning.length}`)
  }

  log('embed', `wrote ${Object.keys(cache).length} vectors to ${paths.embeddings}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
