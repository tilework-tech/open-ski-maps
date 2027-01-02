import { afterEach, expect, test, vi } from 'vitest'
import { memoryCaches } from '../../test/fixtures/caches.mjs'
import { worker } from '../../tools/offline.mjs'

// The worker script that ships, run with a cache in memory and a network that can go away.
const ORIGIN = 'https://openskimaps.com'
const text = async (response?: Response | null) => (response ? response.text() : response)
type Caches = ReturnType<typeof memoryCaches>
interface Site {
  files: Record<string, string>
  /** What the network does: answers, fails, never comes back, or stops in the middle of an answer. */
  signal: 'good' | 'none' | 'stuck' | 'halting'
  /** A server that answers every request with this status. */
  status?: number
  /** Files that a weak signal does not bring. */
  stuck?: string[]
  asked: string[]
}

function site(files: Record<string, string>): Site {
  return { files, signal: 'good', asked: [] }
}
function install(version: string, host: Site, caches: Caches, { html = `page ${version}`, files = ['/assets/app-1.js'] } = {}) {
  const listeners: Record<string, (event: object) => void> = {}
  const self = {
    location: new URL(ORIGIN),
    addEventListener: (name: string, listener: (event: object) => void) => (listeners[name] = listener),
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  }
  const fetch = async (request: Request | string) => {
    const url = new URL(typeof request === 'string' ? request : request.url, ORIGIN)
    host.asked.push(url.pathname)
    if (host.signal === 'none') throw new TypeError('Failed to fetch')
    if (host.signal === 'stuck' || host.stuck?.includes(url.pathname)) return new Promise<Response>(() => {})
    if (host.signal === 'halting') return new Response(new ReadableStream({ start: (c) => c.enqueue(new Uint8Array(9)) }))
    if (host.status) return new Response('broken', { status: host.status })
    const body = host.files[url.pathname]
    // The distribution answers a missing file with the home page and status 404.
    return body === undefined ? new Response('home page', { status: 404 }) : new Response(body)
  }
  // Requests in a browser may be relative to the worker.
  class Asked extends Request {
    constructor(url: string, init?: RequestInit) {
      super(new URL(url, ORIGIN), init)
    }
  }
  new Function('self', 'caches', 'fetch', 'Request', worker({ version, html, files }))(self, caches, fetch, Asked)
  const life = async (name: string) => {
    let work: Promise<unknown> = Promise.resolve()
    listeners[name]({ waitUntil: (promise: Promise<unknown>) => (work = promise) })
    await work
  }
  return {
    async start() {
      await life('install')
      await life('activate')
    },
    /** What the page gets, or null when the worker leaves the request to the browser. */
    async ask(path: string, { method = 'GET', mode = 'cors' } = {}) {
      let answer: Promise<Response> | null = null
      const request = { url: new URL(path, ORIGIN).href, method, mode }
      listeners.fetch({ request, respondWith: (response: Promise<Response>) => (answer = response) })
      return answer as Promise<Response> | null
    },
  }
}
const visit = { mode: 'navigate' }
afterEach(() => vi.useRealTimers())

test('with a signal, a visit always gets the page that is on the server now', async () => {
  const host = site({ '/assets/app-1.js': 'one', '/m/stowe': 'newer page' })
  const app = install('one', host, memoryCaches())
  await app.start()
  expect(await text(await app.ask('/m/stowe', visit))).toBe('newer page')
})
test('without a signal, every address of the app opens the page that was kept', async () => {
  const host = site({ '/assets/app-1.js': 'one' })
  const app = install('one', host, memoryCaches())
  await app.start()
  host.signal = 'none'
  for (const path of ['/', '/explore', '/explore/', '/m/stowe', '/m/stowe?utm_source=x', '/feed', '/account', '/u/ada_skis', '/index.html'])
    expect(await text(await app.ask(path, visit)), path).toBe('page one')
  expect(await text(await app.ask('/assets/app-1.js'))).toBe('one')
})
test('a signal that is too weak to answer does not keep the visitor waiting', async () => {
  vi.useFakeTimers()
  const host = site({ '/assets/app-1.js': 'one' })
  const app = install('one', host, memoryCaches())
  await app.start()
  for (const signal of ['stuck', 'halting'] as const) {
    host.signal = signal
    const page = app.ask('/m/stowe', visit)
    await vi.advanceTimersByTimeAsync(5000)
    expect(await text(await page), signal).toBe('page one')
  }
})
test('a saved mountain opens in a new version only when the scripts of that version are there', async () => {
  vi.useFakeTimers()
  const caches = memoryCaches(),
    host = site({
      '/assets/app-1.js': 'one',
      '/assets/app-2.js': 'two',
      '/shell.json': '["/assets/app-2.js"]',
      '/m/stowe': 'newer page',
      '/m/burke': 'newer page',
    })
  await (await caches.open('openskimaps-mountain-stowe')).put('/mountains/stowe/abc/dem.bin', new Response('stowe'))
  const app = install('one', host, caches)
  await app.start()
  // The new page is small and arrives, but it would stay blank.
  host.stuck = ['/assets/app-2.js']
  const slow = app.ask('/m/stowe', visit)
  await vi.advanceTimersByTimeAsync(5000)
  expect(await text(await slow)).toBe('page one')
  // Nobody saved this one, so there is nothing to lose.
  expect(await text(await app.ask('/m/burke', visit))).toBe('newer page')
  host.stuck = []
  expect(await text(await app.ask('/m/stowe', visit))).toBe('newer page')
})
test('the kept page stands in for a server that is broken, but not for a page that is missing', async () => {
  const host = site({ '/assets/app-1.js': 'one' })
  const app = install('one', host, memoryCaches())
  await app.start()
  expect((await app.ask('/m/stowe', visit))!.status).toBe(404)
  host.status = 503
  expect(await text(await app.ask('/m/stowe', visit))).toBe('page one')
})
test('files of the app come from the device and cost no request', async () => {
  const host = site({ '/assets/app-1.js': 'one' })
  const app = install('one', host, memoryCaches())
  await app.start()
  host.asked.length = 0
  expect(await text(await app.ask('/assets/app-1.js'))).toBe('one')
  expect(host.asked).toEqual([])
})
test('a new version takes over whole, and the old one leaves', async () => {
  const caches = memoryCaches(),
    host = site({ '/assets/app-1.js': 'one', '/assets/app-2.js': 'two' })
  await (await caches.open('openskimaps-mountain-stowe')).put('/mountains/stowe/abc/mountain.json', new Response('saved'))
  await install('one', host, caches).start()
  const next = install('two', host, caches, { files: ['/assets/app-2.js'] })
  await next.start()
  host.signal = 'none'
  expect(await text(await next.ask('/', visit))).toBe('page two')
  expect(await text(await next.ask('/assets/app-2.js'))).toBe('two')
  // The old file is gone from the device, so the worker leaves it to the browser.
  expect(await next.ask('/assets/app-1.js')).toBeNull()
  expect(await caches.match('/assets/app-1.js')).toBeUndefined()
  // A deploy must not take away what somebody saved for a day on the mountain.
  expect(await text(await next.ask('/mountains/stowe/abc/mountain.json'))).toBe('saved')
})
test('a version that is not all there does not install, and the one before keeps working', async () => {
  const caches = memoryCaches(),
    host = site({ '/assets/app-1.js': 'one' })
  const first = install('one', host, caches)
  await first.start()
  await expect(install('two', host, caches, { files: ['/assets/missing.js'] }).start()).rejects.toThrow()
  host.signal = 'none'
  expect(await text(await first.ask('/explore', visit))).toBe('page one')
})
test('a pack that was saved needs no signal, and one that was not still comes from the network', async () => {
  const caches = memoryCaches(),
    host = site({ '/assets/app-1.js': 'one', '/mountains/burke/def/dem.bin': 'burke' })
  await (await caches.open('openskimaps-mountain-stowe')).put('/mountains/stowe/abc/dem.bin', new Response('stowe'))
  const app = install('one', host, caches)
  await app.start()
  host.asked.length = 0
  expect(await text(await app.ask('/mountains/stowe/abc/dem.bin'))).toBe('stowe')
  expect(host.asked).toEqual([])
  expect(await text(await app.ask('/mountains/burke/def/dem.bin'))).toBe('burke')
  // Looking at a mountain is not saving it.
  expect(await caches.keys()).not.toContain('openskimaps-mountain-burke')
})
test('live services, other sites, uploads and other pages are none of its business', async () => {
  const app = install('one', site({ '/assets/app-1.js': 'one' }), memoryCaches())
  await app.start()
  expect(await app.ask('/api/ops/stowe')).toBeNull()
  expect(await app.ask('/api/group/rooms', { method: 'POST' })).toBeNull()
  expect(await app.ask('/live/ops/index.json')).toBeNull()
  expect(await app.ask('https://api.weather.gov/points/44,-72')).toBeNull()
  expect(await app.ask('https://us.i.posthog.com/batch/', { method: 'POST' })).toBeNull()
  expect(await app.ask('/THIRD-PARTY.txt', visit)).toBeNull()
})
