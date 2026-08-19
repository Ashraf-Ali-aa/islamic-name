import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Header, AxisPicker } from '~/components/Chrome'
import { Plane } from '~/components/Plane'
import { Sheet } from '~/components/Sheet'
import { NameCard } from '~/components/NameCard'
import { dataset, namesFor, getName, namesOnPlane, axisCoverage } from '~/lib/dataset'
import { validateExploreSearch, type ExploreSearch } from '~/lib/url-state'
import type { AxisId } from '~/lib/axes'

export const Route = createFileRoute('/explore')({
  validateSearch: validateExploreSearch,
  component: Explore,
  head: () => ({ meta: [{ title: 'Explore Islamic names by criteria' }] }),
})

// Collapsed sheet height. Large enough to show the name, Arabic and meaning
// without a drag; small enough that the plane keeps the majority of the screen.
// Tall enough that the collapsed sheet reaches the meaning — the name alone is
// not an answer to "what is this name". The plane keeps the rest.
const PEEK = 232

function Explore() {
  const search = Route.useSearch() as ExploreSearch
  const navigate = useNavigate({ from: '/explore' })
  const all = namesFor(search.g)
  // Only names scored on both chosen axes can be placed; the rest are not
  // plotted at 0.5 as a stand-in, because a point in the middle is a claim.
  const names = namesOnPlane(all, search.x, search.y)
  const coverage = axisCoverage(all)
  const selected = search.n ? getName(search.n) : undefined

  // A selection that is not on this plane (a boy's name with ?g=girl, or a stale
  // slug) is dropped rather than rendered against the wrong list.
  const valid =
    selected && (selected.gender === search.g || selected.gender === 'unisex')
      ? selected
      : undefined

  const setSearch = (next: Partial<ExploreSearch>) =>
    navigate({ search: (prev) => ({ ...prev, ...next }) as never, replace: true })

  const neighbourSlugs = valid ? (dataset.neighbours[valid.slug] ?? []) : []

  return (
    <>
      <Header gender={search.g} onGender={(g) => setSearch({ g })} />

      <div className="plane-wrap" style={{ ['--peek' as string]: `${PEEK}px` }}>
        <Plane
          names={names}
          x={search.x}
          y={search.y}
          selected={valid?.slug}
          neighbourSlugs={neighbourSlugs}
          onSelect={(n) => setSearch({ n })}
        />
        <p className="plane-hint">
          {names.length === 0
            ? 'No names are scored on both of these criteria yet — pick another pair'
            : valid
              ? 'Dashed lines mark related names — tap one to move there'
              : `Tap anywhere to find the nearest name — ${names.length} of ${all.length} shown`}
        </p>
      </div>

      <div style={{ ['--peek' as string]: `${PEEK}px` }}>
        <AxisPicker
          x={search.x}
          y={search.y}
          coverage={coverage}
          total={all.length}
          onChange={({ x, y }: { x: AxisId; y: AxisId }) => setSearch({ x, y })}
        />
      </div>

      <Sheet peek={PEEK}>
        {valid ? (
          <NameCard name={valid} onSelectNeighbour={(n) => setSearch({ n })} />
        ) : (
          <p className="sheet-empty">
            Pick a point on the plane above, or drag this panel up once you have.
          </p>
        )}
      </Sheet>
    </>
  )
}
