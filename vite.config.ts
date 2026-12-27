import { defineConfig } from 'vite'
import { packs } from './tools/packs.mjs'

export default defineConfig(({ mode }) => ({
  base: mode === 'artifact' ? './' : '/',
  server: { allowedHosts: process.env.PREVIEW_HOST ? [process.env.PREVIEW_HOST] : [] },
  root: 'web',
  // An artifact bundle keeps its largest grids in the document store. One artifact cannot
  // hold every mountain, so ONLY lists the slugs of a part. The website always has them all.
  plugins: [
    packs(
      mode === 'artifact'
        ? { artifact: true, store: process.env.TERRAIN_STORE, only: process.env.ONLY?.split(',') }
        : {},
    ),
  ],
  envDir: '..',
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 5000,
    modulePreload: mode === 'artifact' ? false : undefined,
    rolldownOptions: {
      output: {
        chunkFileNames(chunk) {
          const slug = chunk.facadeModuleId?.match(/virtual:packs\/([a-z0-9-]+)$/)?.[1]
          return slug ? `packs/${slug}-[hash].js` : 'assets/[name]-[hash].js'
        },
      },
    },
  },
}))
