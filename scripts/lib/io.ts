import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

export const ROOT = resolve(import.meta.dirname, '..', '..')

/** Pipeline working files. Committed, so every enrichment run is a reviewable diff. */
export const paths = {
  roster: resolve(ROOT, 'data/roster.json'),
  etymology: resolve(ROOT, 'data/etymology.json'),
  candidates: resolve(ROOT, 'data/candidates.json'),
  embeddings: resolve(ROOT, 'data/embeddings.json'),
  /** The only file the app imports. */
  dataset: resolve(ROOT, 'src/data/names.json'),
}

export function readJson<T>(path: string, fallback: T): T {
  if (!existsSync(path)) return fallback
  return JSON.parse(readFileSync(path, 'utf8')) as T
}

export function writeJson(path: string, value: unknown) {
  mkdirSync(dirname(path), { recursive: true })
  // Stable two-space JSON with a trailing newline: the diff is the review surface,
  // so it has to stay readable and free of spurious churn.
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`)
}

export function slugify(latin: string): string {
  return latin
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’ʿʼ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

/** Wikimedia asks for a descriptive User-Agent; sending one is the price of access. */
export const USER_AGENT =
  'islamic-name-dataset/0.1 (https://github.com/Ashraf-Ali-aa/islamic-name; offline dataset build)'

export async function politeFetch(
  url: string,
  init?: RequestInit,
  attempt = 0,
): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: { 'User-Agent': USER_AGENT, ...(init?.headers ?? {}) },
  })

  // The public Wikimedia endpoints are shared infrastructure and throttle by IP.
  // Backing off is the cost of using them for free; hammering through is not an
  // option we get to take.
  if ((res.status === 429 || res.status >= 500) && attempt < 6) {
    const retryAfter = Number(res.headers.get('retry-after'))
    const waitMs = Number.isFinite(retryAfter) && retryAfter > 0
      ? retryAfter * 1000
      : Math.min(60_000, 2 ** attempt * 1500)
    log('http', `${res.status} — waiting ${Math.round(waitMs / 1000)}s (attempt ${attempt + 1}/6)`)
    await sleep(waitMs)
    return politeFetch(url, init, attempt + 1)
  }

  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`)
  return res
}

export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms))
}

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

export function log(step: string, message: string) {
  console.log(`[${step}] ${message}`)
}
