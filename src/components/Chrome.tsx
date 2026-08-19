import { Link, useNavigate, useRouterState } from '@tanstack/react-router'
import { AXES, AXIS_IDS, type AxisId } from '~/lib/axes'
import { useShortlist } from '~/lib/shortlist'
import { dataset } from '~/lib/dataset'
import { DEFAULT_X, DEFAULT_Y, type Gender } from '~/lib/url-state'

/**
 * Shown whenever the bundle contains unchecked drafts. Deliberately not
 * dismissible: the whole point of the site is that the meanings are trustworthy,
 * so while they are not, that has to be visible on every screen.
 */
export function DraftBanner() {
  if (!dataset.unverified) return null
  return (
    <p className="draft-banner">
      {dataset.provenance.lexiconBacked} of {dataset.names.length} meanings are
      backed by Lane’s <em>Arabic-English Lexicon</em>; the rest are quoted from
      name sites and not yet checked. Every name page says which it is.
    </p>
  )
}

export function Header({
  gender,
  onGender,
  /** Which plane to return to from a page that has no plane of its own. */
  planeGender = 'boy',
}: {
  gender?: Gender
  onGender?: (g: Gender) => void
  planeGender?: Gender
}) {
  const { slugs } = useShortlist()
  // On the list itself, a "List" button is a link to the page you are already
  // on — a dead end, and the only route back was the brand, which returns to the
  // gender gate rather than the plane you came from. So the control is a toggle.
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const onList = pathname.replace(/\/$/, '').endsWith('/names')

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

      {onList ? (
        <Link
          to="/explore"
          search={{ g: planeGender, x: DEFAULT_X, y: DEFAULT_Y }}
          className="icon-btn"
          aria-label="Back to the plane"
        >
          Plane
        </Link>
      ) : (
        <Link to="/names" className="icon-btn" aria-label="Browse all names as a list">
          List
        </Link>
      )}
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
  coverage,
  total,
  onChange,
}: {
  x: AxisId
  y: AxisId
  /** How many names on this plane carry a score for each axis. */
  coverage: Record<AxisId, number>
  total: number
  onChange: (next: { x: AxisId; y: AxisId }) => void
}) {
  // An axis scored for only part of the corpus still works, but choosing it
  // shrinks the plane. Saying so in the option label is the difference between
  // a user understanding why points vanished and assuming the site is broken.
  const optionLabel = (id: AxisId) =>
    coverage[id] >= total ? AXES[id].label : `${AXES[id].label} (${coverage[id]} names)`

  // An axis nothing is scored on is not a choice, it is an empty plane. It stays
  // in AXES because the enrichment pipeline fills it in; it just is not offered
  // until something does. The currently selected axes are always listed, so a
  // hand-edited URL still renders a coherent control.
  const offered = AXIS_IDS.filter((id) => coverage[id] > 0 || id === x || id === y)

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
          {offered.map((id) => (
            <option key={id} value={id}>
              {optionLabel(id)}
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
          {offered.map((id) => (
            <option key={id} value={id}>
              {optionLabel(id)}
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
        Definitions marked as from Lane come from Edward William Lane’s{' '}
        <em>An Arabic-English Lexicon</em> (London, 1863–1893), which is in the
        public domain. Text provided by the{' '}
        <a href="https://www.perseus.tufts.edu" rel="noopener">
          Perseus Digital Library
        </a>
        , with funding from The U.S. Department of Education and The Max Planck
        Society, as corrected by the{' '}
        <a href="https://laneslexicon.github.io" rel="noopener">
          Lane’s Lexicon project
        </a>
        .
      </p>
      <p>
        Meanings and many of the Arabic forms are quoted from{' '}
        <a href="https://muslimnames.com" rel="noopener nofollow">muslimnames.com</a>,{' '}
        <a href="https://www.muslimname.info" rel="noopener nofollow">muslimname.info</a>,{' '}
        <a href="https://www.searchtruth.com/baby_names/names.php" rel="noopener nofollow">searchtruth.com</a>,{' '}
        <a href="https://humanappeal.org.uk/news/2026/03/most-popular-muslim-baby-names" rel="noopener nofollow">Human Appeal</a>{' '}
        and{' '}
        <a href="https://earabiclearning.com/blog/2025/06/islamic-baby-girl-names/" rel="noopener nofollow">eArabic Learning</a>.
        Each entry links the sites it came from; where they disagree, the page
        says so rather than picking a winner.
      </p>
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
        Lexicon</em> and Hans Wehr before an entry is marked as verified.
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
