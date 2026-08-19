import { defineConfig } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'

// GitHub Pages project sites are served from /<repo>/. Dev and custom domains
// use '/'. CI sets BASE_PATH; everything else defaults to root.
const base = process.env.BASE_PATH ?? '/'

export default defineConfig({
  base,
  resolve: {
    alias: { '~': new URL('./src', import.meta.url).pathname },
  },
  server: { port: 3000 },
  plugins: [
    tanstackStart({
      // Fully static output: no server runtime exists on GitHub Pages.
      prerender: {
        enabled: true,
        autoSubfolderIndex: true,
        autoStaticPathsDiscovery: true,
        // The list view links to every /name/<slug>, so crawling it is what
        // actually generates the per-name pages. Breaking those links breaks SEO.
        crawlLinks: true,
        /**
         * Crawl every link, but never prerender a URL carrying a query string.
         *
         * Plane state lives entirely in search params — ?g=girl&x=…&n=slug —
         * and the name pages link back to them, so the crawler found ~1,800
         * such URLs. With `autoSubfolderIndex` every one of them resolves to
         * the SAME output file, `explore/index.html`, and with 14 workers two
         * of them write it at once. The deployed page ended up holding two
         * different renders — the boy plane and the girl plane — stacked in one
         * body, showing the sheet and the axis picker twice and leaking a raw
         * `</circle>` fragment as visible text. It is a race, so a clean local
         * build can win it and look fine, which is how it reached production.
         *
         * Nothing is lost by skipping them: `validateSearch` restores the state
         * from the URL on load, so a shared link still opens the right plane.
         */
        filter: ({ path }) => !path.includes('?'),
        concurrency: 14,
        retryCount: 2,
        failOnError: true,
      },
    }),
    viteReact(),
  ],
})
