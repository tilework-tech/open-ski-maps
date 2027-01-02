// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

// The real posthog-js-lite client runs in these tests. Only the network is replaced.
type Sent = { url: string; event: string; properties: Record<string, unknown> }

const KEY = 'phc_test_key'
const HOST = 'https://ph.example.test'
let requests: string[]
let sent: Sent[]

async function readBody(body: unknown): Promise<string> {
  if (typeof body === 'string') return body
  const stream = new Blob([body as BlobPart]).stream()
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer())
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return new TextDecoder().decode(bytes)
  const { gunzipSync } = await import('node:zlib')
  return gunzipSync(bytes).toString()
}

function visit(url: string, referrer = '') {
  const page = (window as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM
  page.setURL(url)
  Object.defineProperty(document, 'referrer', { value: referrer, configurable: true })
}

function setReadyState(state: DocumentReadyState) {
  Object.defineProperty(document, 'readyState', { value: state, configurable: true })
}

async function openPage(env: { key?: string; host?: string } = { key: KEY, host: HOST }) {
  vi.resetModules()
  const { startAnalytics } = await import('../src/analytics')
  return startAnalytics(env)
}

// Long enough for the SDK to load and flush, so a late request still fails the "sends nothing" tests.
const settle = () => new Promise(resolve => setTimeout(resolve, 600))

const printed = (spy: { mock: { calls: unknown[][] } }) => JSON.stringify(spy.mock.calls)

beforeEach(() => {
  requests = []
  sent = []
  localStorage.clear()
  sessionStorage.clear()
  setReadyState('complete')
  vi.stubGlobal('fetch', async (url: string, init?: { body?: unknown }) => {
    requests.push(String(url))
    if (init?.body) {
      const payload = JSON.parse(await readBody(init.body))
      for (const e of payload.batch ?? []) sent.push({ url: String(url), event: e.event, properties: e.properties })
    }
    return new Response('{"status":1}', { status: 200 })
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

test.each(['openskimaps.com', 'www.openskimaps.com'])('a visit to %s sends one anonymous pageview to the configured host', async hostname => {
  visit(`https://${hostname}/killington`)
  await openPage()
  await vi.waitFor(() => expect(sent).toHaveLength(1))
  await settle()

  expect(sent).toHaveLength(1)
  expect(sent[0].event).toBe('$pageview')
  expect(sent[0].url.startsWith(HOST)).toBe(true)
  expect(sent[0].properties.$process_person_profile).toBe(false)
  expect(requests).toHaveLength(1)
})

test('addresses are reported without private query values, fragments, or the referring page', async () => {
  visit('https://openskimaps.com/killington?email=a%40b.com&ref=r-secret&utm_source=reddit#token=secret', 'https://mail.example.com/inbox/42?q=secret')
  const analytics = await openPage()
  analytics.track('cta_clicked', { cta: 'hero' })
  await vi.waitFor(() => expect(sent).toHaveLength(2))

  for (const { properties } of sent) {
    expect(properties.$current_url).toBe('https://openskimaps.com/killington?utm_source=reddit')
    expect(properties.$referrer).toBe('https://mail.example.com')
    expect(properties.$process_person_profile).toBe(false)
  }
  expect(JSON.stringify(sent)).not.toMatch(/a%40b|secret|inbox/)
})

test('the page of a person is reported without their name, and a linked note without its ID', async () => {
  visit('https://openskimaps.com/u/ada_skis')
  const analytics = await openPage()
  await vi.waitFor(() => expect(sent).toHaveLength(1))
  visit('https://openskimaps.com/m/killington?note=secret-note')
  analytics.track('cta_clicked', { cta: 'hero' })
  await vi.waitFor(() => expect(sent).toHaveLength(2))
  expect(sent.map((e) => e.properties.$current_url)).toEqual(['https://openskimaps.com/u', 'https://openskimaps.com/m/killington'])
  expect(JSON.stringify(sent)).not.toMatch(/ada_skis|secret/)
})

test('events carry a placeholder instead of the visitor IP address', async () => {
  visit('https://openskimaps.com/')
  await openPage()
  await vi.waitFor(() => expect(sent).toHaveLength(1))
  expect(sent[0].properties.$ip).toBe('0.0.0.0')
})

test.each([
  'http://localhost:5173/',
  'https://someone.github.io/open-ski-maps/',
  'https://openskimaps.com.example.net/',
  'https://preview.openskimaps.com/',
])('%s sends nothing, even with debug output on', async url => {
  const info = vi.spyOn(console, 'info').mockImplementation(() => {})
  visit(url)
  const analytics = await openPage()
  window.openSkiAnalytics.enable()
  analytics.track('cta_clicked', { cta: 'hero' })
  await settle()
  expect(printed(info)).toContain('cta_clicked')
  expect(requests).toEqual([])
})

test('a build without a key sends nothing on the live site', async () => {
  visit('https://openskimaps.com/')
  const analytics = await openPage({ key: '', host: HOST })
  analytics.track('cta_clicked', { cta: 'hero' })
  await settle()
  expect(requests).toEqual([])
})

test('nothing is requested until the page has loaded, then earlier events arrive in order', async () => {
  visit('https://openskimaps.com/')
  setReadyState('interactive')
  const analytics = await openPage()
  analytics.track('cta_clicked', { cta: 'hero' })
  await settle()
  expect(requests).toEqual([])

  window.dispatchEvent(new Event('load'))
  await vi.waitFor(() => expect(sent).toHaveLength(2))
  expect(sent.map(e => e.event)).toEqual(['$pageview', 'cta_clicked'])
  expect(sent[1].properties.cta).toBe('hero')
})

test('the page keeps working when the browser blocks storage', async () => {
  visit('https://openskimaps.com/')
  vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => { throw new DOMException('blocked', 'SecurityError') })
  const analytics = await openPage()
  expect(() => analytics.track('cta_clicked', { cta: 'hero' })).not.toThrow()
  expect(window.openSkiAnalytics.enable()).toBe(true)
  expect(window.openSkiAnalytics.status()).toBe(true)
  await settle()
})

test('the debug toggle prints events, can be turned off, and is remembered on the next visit', async () => {
  const info = vi.spyOn(console, 'info').mockImplementation(() => {})
  visit('http://localhost:5173/')
  let analytics = await openPage()
  expect(window.openSkiAnalytics.status()).toBe(false)
  analytics.track('cta_clicked', { cta: 'hero' })
  expect(info).not.toHaveBeenCalled()

  window.openSkiAnalytics.enable()
  analytics = await openPage()
  expect(window.openSkiAnalytics.status()).toBe(true)
  info.mockClear()
  analytics.track('cta_clicked', { cta: 'footer' })
  expect(printed(info)).toMatch(/cta_clicked.*footer/)

  window.openSkiAnalytics.disable()
  info.mockClear()
  analytics.track('cta_clicked', { cta: 'footer' })
  expect(info).not.toHaveBeenCalled()
  await openPage()
  expect(window.openSkiAnalytics.status()).toBe(false)
})

test('what happens without a connection is never sent, not even later', async () => {
  let online = false
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online)
  visit('https://openskimaps.com/m/killington')
  const analytics = await openPage()
  analytics.track('cta_clicked', { cta: 'hero' })
  await settle()
  online = true
  window.dispatchEvent(new Event('online'))
  await settle()
  expect(requests).toEqual([])
  // A later visit starts with nothing left over.
  await openPage()
  await vi.waitFor(() => expect(sent).toHaveLength(1))
  expect(sent[0].event).toBe('$pageview')
})
test('an event that fails to arrive is dropped, not tried again or kept', async () => {
  let failures = 0
  const working = fetch
  vi.stubGlobal('fetch', async () => {
    failures++
    throw new TypeError('Failed to fetch')
  })
  visit('https://openskimaps.com/m/killington')
  await openPage()
  await vi.waitFor(() => expect(failures).toBe(1))
  await new Promise((resolve) => setTimeout(resolve, 3600))
  expect(failures).toBe(1)
  vi.stubGlobal('fetch', working)
  await openPage()
  await vi.waitFor(() => expect(sent.length).toBeGreaterThan(0))
  await settle()
  expect(sent).toHaveLength(1)
}, 10000)

test('an event that was on its way when the page closed is not kept for a later visit', async () => {
  const working = fetch
  let asked = 0
  vi.stubGlobal('fetch', () => {
    asked++
    return new Promise(() => {})
  })
  visit('https://openskimaps.com/m/killington')
  await openPage()
  await vi.waitFor(() => expect(asked).toBe(1))
  expect(JSON.stringify({ ...localStorage })).not.toContain('$pageview')
  vi.stubGlobal('fetch', working)
  await openPage()
  await vi.waitFor(() => expect(sent.length).toBeGreaterThan(0))
  await settle()
  expect(sent).toHaveLength(1)
})
