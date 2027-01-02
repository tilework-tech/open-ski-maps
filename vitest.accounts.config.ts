import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const shared = { testTimeout: 30000, hookTimeout: 30000, fileParallelism: false }

/** Tests against the Firebase emulators. `npm run test:accounts` starts them. */
export default defineConfig({
  test: {
    fileParallelism: false,
    maxWorkers: 1,
    projects: [
      { test: { ...shared, name: 'rules', include: ['test/accounts/rules.test.ts'] } },
      {
        // The SDK as a browser gets it. Its version for Node.js has no sign-in with a window.
        resolve: {
          alias: { '@firebase/auth': fileURLToPath(new URL('node_modules/@firebase/auth/dist/esm/index.js', import.meta.url)) },
        },
        test: {
          ...shared,
          name: 'service',
          include: ['test/accounts/service.test.ts'],
          environment: 'happy-dom',
          server: { deps: { inline: [/firebase/] } },
        },
      },
    ],
  },
})
