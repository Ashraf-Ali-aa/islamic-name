import { useEffect, useState } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import { Header, Footer } from '~/components/Chrome'
import { getName, primarySpelling } from '~/lib/dataset'
import { useShortlist, decodeShortlist, encodeShortlist } from '~/lib/shortlist'

export const Route = createFileRoute('/shortlist')({
  validateSearch: (input: Record<string, unknown>) => ({
    list: typeof input.list === 'string' ? input.list : undefined,
  }),
  component: Shortlist,
  head: () => ({ meta: [{ title: 'Your shortlist' }] }),
})

/**
 * The shortlist, and the only thing here that produces a result rather than an
 * experience. Choosing a name is a negotiation between two people, so the list
 * has to leave the device — with no server, it travels in the URL.
 */
function Shortlist() {
  const { list } = Route.useSearch()
  const { slugs, toggle, merge, clear } = useShortlist()
  const [copied, setCopied] = useState(false)

  // A shared link merges into whatever is already saved rather than replacing
  // it: the recipient usually has their own picks, and losing them would be rude.
  useEffect(() => {
    const incoming = decodeShortlist(list)
    if (incoming.length) merge(incoming)
  }, [list, merge])

  const names = slugs.map(getName).filter((n) => n !== undefined)

  const share = async () => {
    const url = `${window.location.origin}${window.location.pathname}?list=${encodeShortlist(slugs)}`
    const payload = { title: 'Our name shortlist', url }
    if (navigator.share) {
      try {
        await navigator.share(payload)
        return
      } catch {
        // Cancelled or unavailable — fall through to the clipboard.
      }
    }
    await navigator.clipboard.writeText(url)
    setCopied(true)
    setTimeout(() => setCopied(false), 2200)
  }

  return (
    <>
      <Header />
      <div className="page">
        <h1>Your shortlist</h1>

        {names.length === 0 ? (
          <>
            <p className="lede">
              Nothing saved yet. Add names from the plane or from any name’s page,
              then share the list with whoever you are deciding with.
            </p>
            <div className="actions" style={{ paddingTop: 0 }}>
              <Link to="/explore" search={{ g: 'boy', x: 'pronounceability', y: 'tone' }}>
                Start exploring
              </Link>
            </div>
          </>
        ) : (
          <>
            <p className="lede">
              {names.length} saved. Saved on this device only — use the share link
              to send them to someone else.
            </p>

            <ul className="name-list">
              {names.map((n) => (
                <li key={n.slug}>
                  <Link className="name-row" to="/name/$slug" params={{ slug: n.slug }}>
                    <span className="name-row-main">
                      <strong>{primarySpelling(n)}</strong>
                      <small>{n.meaning.short}</small>
                    </span>
                    <span className="ar" lang="ar" dir="rtl">
                      {n.arabic.plain}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>

            <div className="actions">
              <button onClick={share}>{copied ? 'Link copied' : 'Share this list'}</button>
              <button onClick={clear}>Clear</button>
            </div>

            <p className="section-title" style={{ marginTop: 20 }}>
              Remove a name
            </p>
            <div className="chips" style={{ justifyContent: 'flex-start' }}>
              {names.map((n) => (
                <button key={n.slug} className="chip" onClick={() => toggle(n.slug)}>
                  {primarySpelling(n)} ✕
                </button>
              ))}
            </div>
          </>
        )}

        <Footer />
      </div>
    </>
  )
}
