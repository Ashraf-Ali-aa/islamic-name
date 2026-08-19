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
        concurrency: 14,
        retryCount: 2,
        failOnError: true,
      },
    }),
    viteReact(),
  ],
})
