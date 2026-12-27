import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: { include: ['web/test/**/*.test.ts', 'tools/**/*.test.mjs', 'infra/**/*.test.mjs', 'assets/lifts/test/**/*.test.js'] },
})
