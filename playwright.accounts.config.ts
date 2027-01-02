import { defineConfig } from '@playwright/test'
import { SETTINGS } from './test/accounts/emulators'

const PORT = 4187
/** Accounts and shared notes on the built site, over the Firebase emulators. See `npm run test:accounts`. */
export default defineConfig({
  testDir: 'test/accounts/e2e',
  workers: 1,
  timeout: 120000,
  expect: { timeout: 20000 },
  webServer: {
    command: `node node_modules/vite/bin/vite.js build --outDir ../.bench/accounts --logLevel error && exec node node_modules/vite/bin/vite.js preview --outDir ../.bench/accounts --port ${PORT} --strictPort --bypass-lock`,
    url: `http://localhost:${PORT}`,
    timeout: 180000,
    env: {
      VITE_FIREBASE_PROJECT_ID: SETTINGS.projectId,
      VITE_FIREBASE_API_KEY: SETTINGS.apiKey,
      VITE_FIREBASE_AUTH_DOMAIN: SETTINGS.authDomain,
      VITE_FIREBASE_APP_ID: SETTINGS.appId,
    },
  },
  use: {
    baseURL: `http://localhost:${PORT}`,
    launchOptions: { executablePath: process.env.CHROME, args: ['--enable-unsafe-swiftshader'] },
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } },
  ],
})
