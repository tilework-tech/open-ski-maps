import { defineConfig } from 'vitest/config'
import { packs } from './tools/packs.mjs'

export default defineConfig({
  plugins: [packs()],
  test: { include: ['web/test/**/*.test.ts', 'tools/**/*.test.mjs', 'infra/**/*.test.mjs', 'assets/lifts/test/**/*.test.js'] },
})
