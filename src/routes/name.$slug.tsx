import { createFileRoute, Link, notFound } from '@tanstack/react-router'
import { Header, Footer } from '~/components/Chrome'
import { NameCard } from '~/components/NameCard'
import { getName, primarySpelling, dataset, ORIGIN_LABEL } from '~/lib/dataset'

export const Route = createFileRoute('/name/$slug')({
  loader: ({ params }) => {
    const name = getName(params.slug)
    if (!name) throw notFound()
    return name
  },
  head: ({ loaderData }) => {
    if (!loaderData) return {}
    const primary = loaderData.spellings[0]?.latin ?? loaderData.slug
    const alt = loaderData.spellings.slice(1).map((s) => s.latin)
    const title = `${primary} (${loaderData.arabic.plain}) — meaning and origin`
    const description = [
      `${primary} means “${loaderData.meaning.short}”.`,
      loaderData.meaning.long,
      alt.length ? `Also written ${alt.join(', ')}.` : '',
    ]
      .filter(Boolean)
      .join(' ')
    return {
      meta: [
        { title },
        { name: 'description', content: description },
        { property: 'og:title', content: title },
        { property: 'og:description', content: description },
      ],
    }
  },
  component: NamePage,
  notFoundComponent: () => (
    <div className="page">
      <h1>No such name</h1>
      <p className="lede">
        That name is not in the collection. <Link to="/names">Browse all names</Link>.
      </p>
    </div>
  ),
})

/**
 * The prerendered per-name page.
 *
 * This is the SEO surface — "meaning of the name Aisha" is the query this app
 * exists to answer, and it is answerable only if the meaning is in the HTML
 * rather than assembled by a click handler.
 */
function NamePage() {
  const name = Route.useLoaderData()
  const gender = name.gender === 'unisex' ? 'boy' : name.gender

  return (
    <>
      <Header />
      <div className="page">
        <NameCard name={name} />

        <div className="actions">
          <Link
            to="/explore"
            search={{ g: gender, x: 'pronounceability', y: 'tone', n: name.slug }}
          >
            See it on the plane
          </Link>
        </div>

        <p className="lede" style={{ marginTop: 22, fontSize: 13 }}>
          {primarySpelling(name)}
          {name.origin ? ` is ${ORIGIN_LABEL[name.origin].toLowerCase()} in origin` : ''}
          {name.root ? `, from the root ${name.root.letters.join(' ')} (${name.root.latin})` : ''}
          {name.origin || name.root ? '. ' : ' '}
          {name.sources.wiktionary && (
            <>
              Root and vowelled form from{' '}
              <a href={name.sources.wiktionary} rel="noopener">
                Wiktionary
              </a>
              .{' '}
            </>
          )}
          {name.sources.wikidata && (
            <>
              Roster entry:{' '}
              <a href={name.sources.wikidata} rel="noopener">
                Wikidata
              </a>
              .
            </>
          )}
        </p>

        <p className="lede" style={{ fontSize: 13 }}>
          <Link to="/names">All {dataset.names.length} names</Link>
        </p>

        <Footer />
      </div>
    </>
  )
}
