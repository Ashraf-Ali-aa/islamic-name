import { useMemo, useState } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import { Header, Footer } from '~/components/Chrome'
import { dataset, primarySpelling } from '~/lib/dataset'
import { AXES, AXIS_IDS, type AxisId } from '~/lib/axes'

export const Route = createFileRoute('/names')({
  component: NameList,
  head: () => ({
    meta: [
      { title: 'All Islamic baby names, with meanings' },
      {
        name: 'description',
        content:
          'The full list of names, each with its Arabic form and meaning. Sort by pronounceability, length, meaning or sound.',
      },
    ],
  }),
})

type Sort = AxisId | 'alpha'

/**
 * The list view — a peer to the plane, not a fallback.
 *
 * It carries two jobs the plane cannot. A screen reader cannot "pick a spot",
 * and a crawler cannot follow a click handler on an SVG circle: these <a> tags
 * are what make the prerendered per-name pages reachable rather than orphaned.
 */
function NameList() {
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<Sort>('alpha')
  const [gender, setGender] = useState<'all' | 'boy' | 'girl'>('all')
  // The most useful filter on this dataset: two thirds of it is quoted from
  // name sites and one ninth is corroborated by Lane. Someone who cares about
  // the difference should be able to see only the latter.
  const [source, setSource] = useState<'all' | 'lexicon'>('all')

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return dataset.names
      .filter((n) => {
        if (gender !== 'all' && n.gender !== gender && n.gender !== 'unisex') return false
        if (source === 'lexicon' && !n.lexicon?.agrees) return false
        if (!q) return true
        return (
          n.spellings.some((s) => s.latin.toLowerCase().includes(q)) ||
          n.meaning.short.toLowerCase().includes(q) ||
          n.arabic.plain.includes(q) ||
          (n.root?.latin.toLowerCase().includes(q) ?? false)
        )
      })
      .sort((a, b) => {
        if (sort === 'alpha') return primarySpelling(a).localeCompare(primarySpelling(b))
        // Names with no score on this axis fall to the bottom rather than
        // sorting as if they scored zero.
        const x = a.axes[sort]
        const y = b.axes[sort]
        if (typeof x !== 'number') return typeof y === 'number' ? 1 : 0
        if (typeof y !== 'number') return -1
        return y - x
      })
  }, [query, sort, gender, source])

  return (
    <>
      {/* So returning to the plane lands on the one matching the filter in use. */}
      <Header planeGender={gender === 'all' ? 'boy' : gender} />
      <div className="page">
        <h1>All names</h1>
        <p className="lede">
          {dataset.names.length} names. {dataset.provenance.lexiconBacked} have a
          meaning corroborated by Lane’s <em>Arabic-English Lexicon</em>;{' '}
          {dataset.provenance.lexiconDiffers} are in Lane with a differing
          definition, shown on the name’s page; the remaining{' '}
          {dataset.provenance.quotedOnly} are quoted from name sites only. Search
          by spelling, meaning, Arabic or root.
        </p>

        <div className="toolbar">
          <input
            type="search"
            value={query}
            placeholder="Search names or meanings"
            aria-label="Search names"
            onChange={(e) => setQuery(e.target.value)}
          />
          <select value={gender} onChange={(e) => setGender(e.target.value as typeof gender)} aria-label="Filter by gender">
            <option value="all">All</option>
            <option value="boy">Boys</option>
            <option value="girl">Girls</option>
          </select>
        </div>

        <div className="toolbar">
          <select
            value={source}
            onChange={(e) => setSource(e.target.value as typeof source)}
            aria-label="Filter by how the meaning is sourced"
          >
            <option value="all">Any source</option>
            <option value="lexicon">
              Backed by Lane’s Lexicon ({dataset.provenance.lexiconBacked})
            </option>
          </select>
        </div>

        <div className="toolbar">
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort by">
            <option value="alpha">Sort A–Z</option>
            {AXIS_IDS.map((id) => (
              <option key={id} value={id}>
                Sort by {AXES[id].label.toLowerCase()} — {AXES[id].high.toLowerCase()} first
              </option>
            ))}
          </select>
        </div>

        {rows.length === 0 ? (
          <p className="empty">Nothing matches “{query}”.</p>
        ) : (
          <ul className="name-list">
            {rows.map((n) => (
              <li key={n.slug}>
                <Link className="name-row" to="/name/$slug" params={{ slug: n.slug }}>
                  <span className="name-row-main">
                    <strong>
                      {primarySpelling(n)}
                      {n.lexicon?.agrees && (
                        <span className="lex-mark" title="Meaning corroborated by Lane’s Lexicon">
                          {' '}
                          ✦
                        </span>
                      )}
                    </strong>
                    <small>{n.meaning.short}</small>
                  </span>
                  <span className="ar" lang="ar" dir="rtl">
                    {n.arabic.plain}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}

        <Footer />
      </div>
    </>
  )
}
