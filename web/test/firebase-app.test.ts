// @vitest-environment happy-dom
import { deleteApp, getApps } from 'firebase/app'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { appFor } from '../src/firebase-app'

const SETTINGS = { projectId: 'p', apiKey: 'k', authDomain: 'p.example.com', appId: '1:1:web:1' }
/** The site keys that reCAPTCHA started with. Google's script, which makes it, does not run here. */
let started: string[]
beforeEach(() => {
  started = []
  vi.stubGlobal('grecaptcha', {
    ready: (then: () => void) => then(),
    render: (_: HTMLElement, { sitekey }: { sitekey: string }) => started.push(sitekey),
    execute: () => new Promise(() => {}),
  })
})
afterEach(async () => {
  await Promise.all(getApps().map(deleteApp))
  vi.unstubAllGlobals()
})

test('without a key, App Check does not start', async () => {
  const app = await appFor(SETTINGS)
  expect(app.options.projectId).toBe('p')
  expect(started).toEqual([])
})
test('with a key, both services share one app that App Check covers, and it starts once', async () => {
  const settings = { ...SETTINGS, appCheckSiteKey: 'site' }
  const [one, two] = await Promise.all([appFor(settings), appFor(settings)])
  expect(one).toBe(two)
  expect(started).toEqual(['site'])
})
