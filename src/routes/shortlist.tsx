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
  const [revealed, setRevealed] = useState(false)
  // Read after mount: the prerendered HTML has no location, and building the
  // link during render would bake the build machine's origin into the page.
  const [{ origin, pathname }, setLocation] = useState({ origin: '', pathname: '' })
  useEffect(() => {
    setLocation({ origin: window.location.origin, pathname: window.location.pathname })
  }, [])

  // A shared link merges into whatever is already saved rather than replacing
  // it: the recipient usually has their own picks, and losing them would be rude.
  useEffect(() => {
    const incoming = decodeShortlist(list)
    if (incoming.length) merge(incoming)
  }, [list, merge])

  const names = slugs.map(getName).filter((n) => n !== undefined)

  const shareUrl = `${origin}${pathname}?list=${encodeShortlist(slugs)}`

  /**
   * Share sheet, then clipboard, then show the link and let them copy it.
   *
   * The third step is not paranoia. `navigator.share` is missing outside a
   * secure context and rejects when the user dismisses the sheet, and
   * `navigator.clipboard` is undefined on plain http — so on a device where
   * both fail, the old code threw inside an unawaited promise and the button
   * did nothing at all, silently. A shortlist you cannot get off the device is
   * the one feature here that has to work.
   */
  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Our name shortlist', url: shareUrl })
        return
      } catch {
        // Dismissed, or unavailable — fall through.
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2200)
      return
    } catch {
      // Fall through.
    }
    setRevealed(true)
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

            {revealed && (
              <div className="share-fallback">
                <label htmlFor="share-url">Copy this link</label>
                <input
                  id="share-url"
                  readOnly
                  value={shareUrl}
                  onFocus={(e) => e.currentTarget.select()}
                />
              </div>
            )}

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
