import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import { offline } from './tools/offline.mjs'
import { packs } from './tools/packs.mjs'
import { pages } from './tools/pages.mjs'
import { shaders } from './tools/shaders.mjs'

/** Search engines read the page without running it, so its counts are filled in here. */
const counts = {
  name: 'counts',
  transformIndexHtml(html: string) {
    const catalog: { region: string }[] = JSON.parse(readFileSync('mountains/index.json', 'utf8'))
    return html
      .replaceAll('%MOUNTAINS%', String(catalog.length))
      .replaceAll('%REGIONS%', String(new Set(catalog.map((m) => m.region)).size))
  },
}

export default defineConfig(({ mode }) => ({
  base: mode === 'artifact' ? './' : '/',
  server: { allowedHosts: process.env.PREVIEW_HOST ? [process.env.PREVIEW_HOST] : [] },
  root: 'web',
  // An artifact bundle keeps its largest grids in the document store. One artifact cannot
  // hold every mountain, so ONLY lists the slugs of a part. The website always has them all.
  plugins: [
    counts,
    shaders(),
    packs(
      mode === 'artifact'
        ? { artifact: true, store: process.env.TERRAIN_STORE, only: process.env.ONLY?.split(',') }
        : {},
    ),
    // An artifact has one page and routes with a hash.
    mode === 'artifact' ? undefined : pages(),
    offline({ enabled: mode !== 'artifact' }),
  ],
  envDir: '..',
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 5000,
    // Hundreds of map tiles must not end up inside the script.
    assetsInlineLimit: (file) => (file.includes('/basemap/') ? false : undefined),
    modulePreload: mode === 'artifact' ? false : undefined,
    rolldownOptions: {
      output: {
        // The engine also makes a lazy import. Keep the preload helper independent
        // so a saved map never needs a retired page entry to open offline.
        codeSplitting: {
          groups: [{ name: 'preload', test: /vite\/preload-helper\.js$/ }],
        },
        chunkFileNames(chunk) {
          const slug = chunk.facadeModuleId?.match(/virtual:packs\/([a-z0-9-]+)$/)?.[1]
          return slug ? `packs/${slug}-[hash].js` : 'assets/[name]-[hash].js'
        },
      },
    },
  },
}))
