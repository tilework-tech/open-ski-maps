import { defineConfig } from 'vite'
import { packTerrain } from './tools/pack-terrain.mjs'

export default defineConfig(({ mode }) => ({
  base: mode === 'artifact' ? './' : '/',
  server: { allowedHosts: process.env.PREVIEW_HOST ? [process.env.PREVIEW_HOST] : [] },
  root: 'web',
  plugins: [
    {
      name: 'terrain',
      apply: 'build',
      enforce: 'pre',
      load(id) {
        return packTerrain(id, mode === 'artifact' ? process.env.TERRAIN_STORE : undefined)
      },
    },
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
          const slug = chunk.facadeModuleId?.match(/\/mountains\/([a-z0-9-]+)\/pack\//)?.[1]
          return (slug ? 'mountains/' + slug : 'assets') + '/[name]-[hash].js'
        },
      },
    },
  },
}))
