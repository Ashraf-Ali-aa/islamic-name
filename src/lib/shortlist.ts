import { useCallback, useEffect, useState } from 'react'

const KEY = 'islamic-name:shortlist:v1'

/**
 * The shortlist is the only thing in the app that produces a result rather than
 * an experience, and choosing a name is a negotiation between two people — so
 * it has to leave the device. With no server, the list travels in the URL.
 */
function read(): string[] {
  if (typeof localStorage === 'undefined') return []
  try {
    const raw = localStorage.getItem(KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.filter((s) => typeof s === 'string') : []
  } catch {
    return []
  }
}

// Cross-component sync without a store: localStorage's own event only fires in
// *other* tabs, so same-tab listeners need their own nudge.
const CHANGED = 'islamic-name:shortlist-changed'

function write(slugs: string[]) {
  localStorage.setItem(KEY, JSON.stringify(slugs))
  window.dispatchEvent(new Event(CHANGED))
}

export function useShortlist() {
  // Starts empty on both server and first client render; localStorage is read
  // in an effect. Reading it during render would mismatch the prerendered HTML.
  const [slugs, setSlugs] = useState<string[]>([])

  useEffect(() => {
    const sync = () => setSlugs(read())
    sync()
    window.addEventListener(CHANGED, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(CHANGED, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])

  const toggle = useCallback((slug: string) => {
    const next = read()
    const i = next.indexOf(slug)
    if (i === -1) next.push(slug)
    else next.splice(i, 1)
    write(next)
  }, [])

  const merge = useCallback((incoming: string[]) => {
    const next = read()
    for (const slug of incoming) if (!next.includes(slug)) next.push(slug)
    write(next)
  }, [])

  const clear = useCallback(() => write([]), [])

  return { slugs, toggle, merge, clear, has: (s: string) => slugs.includes(s) }
}

/** Slugs are already URL-safe, so the share link stays readable and diffable. */
export function encodeShortlist(slugs: string[]): string {
  return slugs.join('.')
}

export function decodeShortlist(value: string | undefined): string[] {
  if (!value) return []
  return value.split('.').filter((s) => /^[a-z0-9-]+$/.test(s))
}
