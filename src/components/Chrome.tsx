import { Link, useNavigate } from '@tanstack/react-router'
import { AXES, AXIS_IDS, type AxisId } from '~/lib/axes'
import { useShortlist } from '~/lib/shortlist'
import { dataset } from '~/lib/dataset'
import type { Gender } from '~/lib/url-state'

/**
 * Shown whenever the bundle contains unchecked drafts. Deliberately not
 * dismissible: the whole point of the site is that the meanings are trustworthy,
 * so while they are not, that has to be visible on every screen.
 */
export function DraftBanner() {
  if (!dataset.unverified) return null
  return (
    <p className="draft-banner">
      Draft data — meanings have not yet been checked against a lexicon.
    </p>
  )
}

export function Header({
  gender,
  onGender,
}: {
  gender?: Gender
  onGender?: (g: Gender) => void
}) {
  const { slugs } = useShortlist()
  return (
    <header className="header">
      <Link to="/" className="brand">
        Islamic Names
      </Link>

      {gender && onGender && (
        <div className="seg" role="group" aria-label="Show names for">
          <button aria-pressed={gender === 'boy'} onClick={() => onGender('boy')}>
            Boy
          </button>
          <button aria-pressed={gender === 'girl'} onClick={() => onGender('girl')}>
            Girl
          </button>
        </div>
      )}

      <Link to="/names" className="icon-btn" aria-label="Browse all names as a list">
        List
      </Link>
      <Link
        to="/shortlist"
        search={{ list: undefined }}
        className="icon-btn"
        data-count={slugs.length}
        aria-label={`Shortlist, ${slugs.length} saved`}
      >
        ♥
      </Link>
    </header>
  )
}

/**
 * The axis picker is what makes this a criteria tool rather than a scatter plot.
 * Choosing the same axis twice would collapse the plane onto a diagonal, so
 * picking a duplicate swaps the two rather than refusing.
 */
export function AxisPicker({
  x,
  y,
  onChange,
}: {
  x: AxisId
  y: AxisId
  onChange: (next: { x: AxisId; y: AxisId }) => void
}) {
  return (
    <div className="axis-picker">
      <label>
        Across
        <select
          value={x}
          onChange={(e) => {
            const next = e.target.value as AxisId
            onChange(next === y ? { x: next, y: x } : { x: next, y })
          }}
        >
          {AXIS_IDS.map((id) => (
            <option key={id} value={id}>
              {AXES[id].label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Up
        <select
          value={y}
          onChange={(e) => {
            const next = e.target.value as AxisId
            onChange(next === x ? { x: y, y: next } : { x, y: next })
          }}
        >
          {AXIS_IDS.map((id) => (
            <option key={id} value={id}>
              {AXES[id].label}
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}

export function Footer() {
  return (
    <footer className="footer">
      <p>
        Name roster and Arabic forms from{' '}
        <a href="https://www.wikidata.org" rel="noopener">
          Wikidata
        </a>{' '}
        (CC0). Roots and vowelled forms from{' '}
        <a href="https://en.wiktionary.org" rel="noopener">
          Wiktionary
        </a>{' '}
        (CC BY-SA 4.0). Meanings are checked against Lane’s <em>Arabic-English
        Lexicon</em> and Hans Wehr before publication.
      </p>
      <p>
        Where scholars differ on a name, this site says so and does not take a
        side. It is a reference, not a ruling — ask someone qualified.
      </p>
    </footer>
  )
}

export function useGenderSwap(current: Gender, search: Record<string, unknown>) {
  const navigate = useNavigate()
  return (next: Gender) => {
    // Axes and selection are preserved deliberately: switching planes should not
    // feel like starting over.
    navigate({ to: '/explore', search: { ...search, g: next } as never })
  }
}
