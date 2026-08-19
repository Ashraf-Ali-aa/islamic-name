import { createRootRoute, HeadContent, Outlet, Scripts } from '@tanstack/react-router'
import appCss from '~/styles/app.css?url'
import { DraftBanner } from '~/components/Chrome'

const TITLE = 'Islamic Baby Names — explore by meaning, sound and feel'
const DESCRIPTION =
  'Find Islamic baby names by the qualities you care about: how easy it is to say, how long it is, how it sounds, and whether its meaning points to devotion or to the world. Each name in English and Arabic, with its meaning and root.'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      // No user-scalable=no: pinch-zoom on Arabic script is a real need here.
      { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
      { name: 'theme-color', content: '#f7f6f3' },
      { title: TITLE },
      { name: 'description', content: DESCRIPTION },
      { property: 'og:title', content: TITLE },
      { property: 'og:description', content: DESCRIPTION },
      { property: 'og:type', content: 'website' },
    ],
    links: [
      { rel: 'stylesheet', href: appCss },
    ],
  }),
  component: RootComponent,
})

function RootComponent() {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        <div className="app">
          <DraftBanner />
          <Outlet />
        </div>
        <Scripts />
      </body>
    </html>
  )
}
