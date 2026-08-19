import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { motion, useMotionValue, animate } from 'motion/react'
import type { IslamicName, Note } from '~/data/schema'
import { CATEGORIES, categoryColor, type CategoryId } from '~/lib/axes'
import { ORIGIN_LABEL, neighboursOf, primarySpelling } from '~/lib/dataset'
import { useShortlist } from '~/lib/shortlist'
import { useHarakat } from '~/lib/harakat'

const NOTE_LABEL: Record<Note['kind'], string> = {
  'requires-abd-prefix': 'How this name is used',
  'scholarly-disagreement': 'Scholars differ',
  'cross-language': 'In other languages',
  usage: 'Usage',
}

const SPRING = { type: 'spring', stiffness: 420, damping: 40 } as const

/**
 * Where to point a source that has no page about this specific name — an
 * article or an A–Z listing. Linking the publisher is honest; linking page 5 of
 * the letter M and calling it a citation is not.
 */
const SITE_HOME: Record<string, string> = {
  'searchtruth.com': 'https://www.searchtruth.com/baby_names/names.php',
  'humanappeal.org.uk':
    'https://humanappeal.org.uk/news/2026/03/most-popular-muslim-baby-names',
  'earabiclearning.com':
    'https://earabiclearning.com/blog/2025/06/islamic-baby-girl-names/',
  'muslimname.info': 'https://www.muslimname.info',
  'muslimnames.com': 'https://muslimnames.com',
}

// Order matters: the note that changes whether you'd use the name at all goes
// first. Notes live in the card only — there is no marker on the plane point —
// so their position inside the card is doing all the work of being seen.
const NOTE_ORDER: Note['kind'][] = [
  'requires-abd-prefix',
  'scholarly-disagreement',
  'cross-language',
  'usage',
]

export function NameCard({
  name,
  onSelectNeighbour,
}: {
  name: IslamicName
  /** Absent on the standalone per-name page, where neighbours are links. */
  onSelectNeighbour?: (slug: string) => void
}) {
  const [variant, setVariant] = useState(0)
  const { has, toggle } = useShortlist()
  const { show: showHarakat, toggle: toggleHarakat } = useHarakat()
  const viewport = useRef<HTMLDivElement>(null)
  const dragX = useMotionValue(0)
  const [width, setWidth] = useState(0)

  const spellings = name.spellings
  const count = spellings.length

  // Reset to the first spelling when the name changes, or a 4-variant name
  // followed by a 1-variant name would land on an index that does not exist.
  useEffect(() => {
    setVariant(0)
    dragX.set(0)
  }, [name.slug, dragX])

  useEffect(() => {
    const el = viewport.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => setWidth(entry?.contentRect.width ?? 0))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Snapping is driven from here rather than from a `variant` effect: a drag
  // that ends on the slide it started from leaves `variant` unchanged, so an
  // effect keyed on it would never fire and the track would stay wherever the
  // finger let go.
  const goto = useCallback(
    (next: number) => {
      const clamped = Math.max(0, Math.min(count - 1, next))
      setVariant(clamped)
      animate(dragX, -clamped * width, SPRING)
    },
    [count, width, dragX],
  )

  // Width changes (rotation, sheet resize) re-place the track without a spring —
  // an animation here would read as drift, not as a swipe.
  useEffect(() => {
    dragX.set(-variant * width)
    // `variant` is deliberately not a dependency: this is a re-measure, not a move.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, dragX])

  const notes = [...name.notes].sort(
    (a, b) => NOTE_ORDER.indexOf(a.kind) - NOTE_ORDER.indexOf(b.kind),
  )
  const neighbours = neighboursOf(name.slug)
  const saved = has(name.slug)

  return (
    <>
      <div className="variant-viewport" ref={viewport}>
        <motion.div
          className="variant-track"
          style={{ x: dragX }}
          drag={count > 1 ? 'x' : false}
          dragConstraints={{ left: -(count - 1) * width, right: 0 }}
          dragElastic={0.12}
          // Momentum would coast past the snap and fight the spring back to it.
          dragMomentum={false}
          onDragEnd={(_, info) => {
            // Velocity as well as distance, so a quick flick counts even when it
            // covers only a little ground. Clamped to one slide per gesture:
            // without it a hard flick skips past several spellings unread.
            const throw_ = info.offset.x + info.velocity.x * 0.12
            const steps = Math.max(-1, Math.min(1, Math.round(-throw_ / Math.max(width, 1))))
            goto(variant + steps)
          }}
        >
          {spellings.map((spelling) => (
            <div className="variant-slide" key={spelling.latin}>
              <h2 className="latin">{spelling.latin}</h2>
              <p className="arabic" lang="ar" dir="rtl">
                {showHarakat ? name.arabic.vowelled : name.arabic.plain}
              </p>
            </div>
          ))}
        </motion.div>
      </div>

      {count > 1 && (
        <>
          <div className="variant-dots" role="tablist" aria-label="Spellings">
            {spellings.map((s, i) => (
              <button
                key={s.latin}
                role="tab"
                aria-current={i === variant}
                aria-label={s.latin}
                onClick={() => goto(i)}
              />
            ))}
          </div>
          <p className="variant-caption">
            {count} ways to write it — swipe to compare
          </p>
        </>
      )}

      <div className="meaning">
        <p className="meaning-short">{name.meaning.short}</p>
        {name.meaning.long && <p className="meaning-long">{name.meaning.long}</p>}
      </div>

      <div className="chips">
        <span
          className="chip"
          style={{ color: categoryColor(name.category as CategoryId) }}
        >
          {CATEGORIES[name.category as CategoryId].label}
        </span>
        {name.origin && <span className="chip">{ORIGIN_LABEL[name.origin]}</span>}
        {name.root && (
          <span
            className="chip chip-root"
            data-derived={name.root.source === 'derived' || undefined}
            title={
              name.root.source === 'lane'
                ? `Root ${name.root.latin}, as given by Lane’s Lexicon`
                : `Root ${name.root.latin}, derived from the spelling and matched against roots attested in Lane’s Lexicon`
            }
          >
            {name.root.letters.join(' ')}
            {name.root.source === 'derived' && <span aria-hidden="true">?</span>}
            <span className="sr-only">
              {name.root.source === 'lane' ? ' root, attested' : ' root, derived from the spelling'}
            </span>
          </span>
        )}
        <button className="chip" onClick={toggleHarakat} aria-pressed={showHarakat}>
          {showHarakat ? 'Hide harakat' : 'Show harakat'}
        </button>
      </div>

      {notes.map((note, i) => (
        <p className="note" key={`${note.kind}-${i}`}>
          <span className="note-kind">{NOTE_LABEL[note.kind]}</span>
          {note.text}
        </p>
      ))}

      {/* Lane corroborates the sites: his definition is the better one, so it is
          shown, cited, and the entry stops being labelled unchecked. */}
      {name.lexicon?.agrees && (
        <p className="lexicon lexicon-agrees">
          <span className="note-kind">
            Lane’s Lexicon, under{' '}
            <span lang="ar" dir="rtl">
              {name.lexicon.headword}
            </span>
          </span>
          {name.lexicon.gloss}
        </p>
      )}

      {/* Lane has this spelling and says something else. Both are shown and
          neither is declared the winner — a mismatch can equally mean the name
          sites mis-transliterated the Arabic, and nothing here can tell which. */}
      {name.lexicon && !name.lexicon.agrees && (
        <p className="lexicon lexicon-differs">
          <span className="note-kind">Sources differ</span>
          Lane’s Lexicon gives{' '}
          <span lang="ar" dir="rtl">
            {name.lexicon.headword}
          </span>{' '}
          as “{name.lexicon.gloss}” — which is not the meaning above. Either
          reading may be the right one for this name.
        </p>
      )}

      {name.sources.scrapedFrom.length > 0 && (
        <p className="attribution">
          <span className="note-kind">
            {name.lexicon?.agrees ? 'Also given by' : 'Meaning as given by'}
          </span>
          {name.sources.scrapedFrom.map((s, i) => (
            <span key={s.site}>
              {i > 0 && ', '}
              <a href={s.url ?? SITE_HOME[s.site] ?? `https://${s.site}`} rel="noopener nofollow" target="_blank">
                {s.site}
              </a>
            </span>
          ))}
          {name.lexicon ? '.' : '. Not found in Lane’s Lexicon, so not yet checked against one.'}
        </p>
      )}

      <div className="actions">
        <button onClick={() => toggle(name.slug)} aria-pressed={saved}>
          {saved ? 'On your shortlist' : 'Add to shortlist'}
        </button>
        {/* Only offered from the sheet — on the name's own page it links to itself. */}
        {onSelectNeighbour && (
          <Link to="/name/$slug" params={{ slug: name.slug }}>
            Full page
          </Link>
        )}
      </div>

      {neighbours.length > 0 && (
        <div className="neighbours">
          <p className="section-title">
            {name.root
              ? `Related — some share the root ${name.root.latin}`
              : 'Related names'}
          </p>
          <div className="neighbour-list">
            {neighbours.map((n) => {
              const sameRoot =
                n.root && name.root && n.root.letters.join('') === name.root.letters.join('')
              const body = (
                <>
                  <span
                    className="neighbour-dot"
                    style={{ background: categoryColor(n.category as CategoryId) }}
                  />
                  <span className="neighbour-name">
                    {primarySpelling(n)}
                    <br />
                    <span className="neighbour-why">
                      {sameRoot ? `Shares the root ${n.root!.latin}` : n.meaning.short}
                    </span>
                  </span>
                  <span className="neighbour-ar" lang="ar" dir="rtl">
                    {n.arabic.plain}
                  </span>
                </>
              )
              return onSelectNeighbour ? (
                <button
                  className="neighbour"
                  key={n.slug}
                  onClick={() => onSelectNeighbour(n.slug)}
                >
                  {body}
                </button>
              ) : (
                <Link className="neighbour" key={n.slug} to="/name/$slug" params={{ slug: n.slug }}>
                  {body}
                </Link>
              )
            })}
          </div>
        </div>
      )}
    </>
  )
}
