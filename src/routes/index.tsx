import { createFileRoute, Link } from '@tanstack/react-router'
import { Footer } from '~/components/Chrome'
import { dataset } from '~/lib/dataset'

export const Route = createFileRoute('/')({
  component: Home,
  head: () => ({
    meta: [{ title: 'Islamic Baby Names — explore by meaning, sound and feel' }],
  }),
})

/**
 * The gender gate, as the first thing a parent sees — they almost always arrive
 * already knowing. It is a link rather than a stored choice so the two entry
 * points are separately shareable and separately indexable.
 */
function Home() {
  const counts = dataset.names.reduce<Record<string, number>>((acc, n) => {
    if (n.gender === 'unisex') {
      acc.boy = (acc.boy ?? 0) + 1
      acc.girl = (acc.girl ?? 0) + 1
    } else {
      acc[n.gender] = (acc[n.gender] ?? 0) + 1
    }
    return acc
  }, {})

  return (
    <div className="page">
      <h1>Islamic baby names</h1>
      <p className="lede">
        Explore names by the things people actually weigh up — how easy it is to
        say, how long it is, whether it is classical or contemporary, whether its
        meaning points to devotion or to the world. Pick a spot; the nearest name
        appears in English and Arabic with its meaning.
      </p>

      <div className="actions" style={{ paddingTop: 0 }}>
        <Link to="/explore" search={{ g: 'boy', x: 'pronounceability', y: 'tone' }}>
          Boys’ names ({counts.boy ?? 0})
        </Link>
        <Link to="/explore" search={{ g: 'girl', x: 'pronounceability', y: 'tone' }}>
          Girls’ names ({counts.girl ?? 0})
        </Link>
      </div>

      <p className="lede" style={{ marginTop: 20 }}>
        Prefer to read rather than explore? <Link to="/names">Browse the full list</Link>.
      </p>

      <Footer />
    </div>
  )
}
