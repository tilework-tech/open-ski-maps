import { createServer } from 'node:http'
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import { createHandler } from './handler.mjs'

// A resort website on this computer, and a store in memory with the rules of S3.
let server, site, visits, page
beforeAll(async () => {
  server = createServer((request, response) => {
    if (request.url === '/robots.txt') return response.writeHead(404).end()
    visits++
    response.writeHead(page.status ?? 200).end(page.body)
  })
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  site = 'http://127.0.0.1:' + server.address().port
})
afterAll(() => server.close())

function memory() {
  const files = new Map()
  let version = 0
  return {
    files,
    async read(slug, date) {
      const file = files.get(`${slug}/${date}`)
      return file ? { day: JSON.parse(file.text), version: file.version } : null
    },
    async write(slug, date, day, expected) {
      const key = `${slug}/${date}`
      if (files.get(key)?.version !== expected) return false
      files.set(key, { text: JSON.stringify(day), version: ++version })
      return true
    },
  }
}

const report = (summit, more = '') => ({
  body: `<table><tr><td>Summit</td><td>${summit}</td></tr><tr><td>Easy Way</td><td>Open</td><td>groomed</td></tr></table>${more}`,
})
const cell = (n) => `td:nth-child(${n})`
let store, clock, options
beforeEach(() => {
  visits = 0
  page = report('Open')
  store = memory()
  clock = new Date('2026-12-28T17:00:00Z')
  options = {
    sources: [
      {
        slug: 'example',
        provider: 'example',
        name: 'Example Mountain',
        url: site + '/report',
        page: 'https://example.com/report',
        groups: [{ kind: 'any', rows: 'tr', name: cell(1), status: cell(2), groomed: /groomed/ }],
        snow: { base: 'Base', fresh: '24 Hours' },
        notes: '.note',
      },
    ],
    providers: { example: { status: 'wired', mountains: ['example'] } },
    maps: {
      example: {
        timeZone: 'America/New_York',
        lifts: [{ id: '1', name: 'Summit' }],
        trails: [
          { id: '10', name: 'Easy Way' },
          { id: '11', name: 'Steep' },
        ],
      },
    },
    store: { read: (...a) => store.read(...a), write: (...a) => store.write(...a) },
    now: () => clock,
    log: () => {},
    gap: 0,
  }
})
const at = (time) => (clock = new Date(time))
async function ask(slug = 'example', method = 'GET', more = {}) {
  const handler = createHandler({ ...options, ...more })
  const response = await handler({ rawPath: '/api/ops/' + slug, requestContext: { http: { method } } })
  return { status: response.statusCode, cache: response.headers['cache-control'], body: JSON.parse(response.body) }
}

test('a request reads the resort and answers with its status', async () => {
  page = report('Closed', '<p>Base 10 - 20 in</p><p>24 Hours 2 in</p><div class="note">Bring wax.</div>')
  const { status, cache, body } = await ask()
  expect(status).toBe(200)
  expect(cache).toBe('public, max-age=600, stale-while-revalidate=3600')
  expect(body).toEqual({
    slug: 'example',
    illustrative: false,
    fetchedAt: '2026-12-28T17:00:00.000Z',
    source: 'Example Mountain',
    sourceUrl: 'https://example.com/report',
    today: {
      lifts: { 1: { open: false } },
      closedTrails: [],
      unreportedTrails: ['11'],
      groomedTrails: ['10'],
      resortNotes: ['Bring wax.'],
      snow: { baseDepth_cm: 25.4, baseMax_cm: 50.8, snowfall24h_cm: 5.1 },
    },
    previousDay: null,
    snow: { baseDepth_cm: 25.4, baseMax_cm: 50.8, snowfall24h_cm: 5.1 },
  })
})

test('a resort is read at most once in ten minutes, wherever people ask', async () => {
  await ask()
  page = report('Closed')
  at('2026-12-28T17:09:00Z')
  // Each call is a new instance, so only the store can know of the first one.
  expect((await ask()).body.today.lifts['1'].open).toBe(true)
  expect(visits).toBe(1)
  at('2026-12-28T17:11:00Z')
  expect((await ask()).body.today.lifts['1'].open).toBe(false)
  expect(visits).toBe(2)
})

test('the day before comes back hour by hour, with its moments named', async () => {
  for (const [time, summit] of [
    ['2026-12-27T13:40:00Z', 'Closed'], // 8:40 in the morning
    ['2026-12-27T15:05:00Z', 'Closed'],
    ['2026-12-27T15:40:00Z', 'Open'], // the same hour, later
    ['2026-12-27T17:20:00Z', 'Open'],
    ['2026-12-28T00:20:00Z', 'Closed'], // 7:20 in the evening
  ]) {
    page = report(summit)
    at(time)
    await ask()
  }
  at('2026-12-28T17:00:00Z')
  const { previousDay } = (await ask()).body
  expect(previousDay.date).toBe('2026-12-27')
  expect(previousDay.snapshots.map((s) => [s.at, s.moment, s.lifts['1'].open])).toEqual([
    ['2026-12-27T13:40:00.000Z', 'opening', false],
    ['2026-12-27T15:40:00.000Z', undefined, true],
    ['2026-12-27T17:20:00.000Z', 'midday', true],
    ['2026-12-28T00:20:00.000Z', 'night', false],
  ])
  expect(previousDay.snapshots[0].groomedTrails).toEqual(['10'])
})

test('a day ends at midnight at the resort', async () => {
  options.maps.example.timeZone = 'America/Los_Angeles'
  at('2026-12-28T06:00:00Z') // 10 in the evening on the 27th
  await ask()
  at('2026-12-28T07:30:00Z')
  expect((await ask()).body.previousDay).toBeNull()
  at('2026-12-28T08:30:00Z')
  expect((await ask()).body.previousDay.date).toBe('2026-12-27')
})

test('a resort out of reach leaves the last status of the day, and is not asked again at once', async () => {
  await ask()
  page = { status: 500, body: '' }
  at('2026-12-28T18:00:00Z')
  const late = await ask()
  expect(late.status).toBe(200)
  expect(late.body.fetchedAt).toBe('2026-12-28T17:00:00.000Z')
  at('2026-12-28T18:05:00Z')
  await ask()
  expect(visits).toBe(2)
})

test('without any status today, a resort out of reach is an error that says so', async () => {
  page = { status: 500, body: '' }
  const { status, cache, body } = await ask()
  expect(status).toBe(503)
  expect(cache).toBe('public, max-age=120')
  expect(body.error).toMatch(/could not be read/)
  await ask()
  expect(visits).toBe(1)
})

test('a report that says nothing about today is no feed', async () => {
  page = { body: '<p>See you next winter</p>' }
  const { status, body } = await ask()
  expect([status, body]).toEqual([200, null])
})

test('mountains without a feed, and resorts that opted out, answer null and are never read', async () => {
  expect((await ask('elsewhere')).body).toBeNull()
  expect((await ask('example', 'GET', { optedOut: new Set(['example']) })).body).toBeNull()
  expect((await ask('example', 'GET', { providers: { example: { status: 'blocked' } } })).body).toBeNull()
  expect((await ask('constructor')).body).toBeNull()
  expect(visits).toBe(0)
  expect(store.files.size).toBe(0)
})

test('an address that names no mountain, or a request that is not a read, is refused', async () => {
  for (const path of ['', '../secrets', 'a/b', 'EXAMPLE', 'x'.repeat(200)]) expect((await ask(path)).status).toBe(400)
  expect((await ask('example', 'POST')).status).toBe(405)
  expect(visits).toBe(0)
})

test('two readers at once both keep their place in the history', async () => {
  const other = { at: '2026-12-28T14:00:00.000Z', lifts: {}, closedTrails: [], unreportedTrails: [] }
  const real = store.write
  let raced = false
  store.write = async (slug, date, day, version) => {
    if (!raced) {
      raced = true
      await real(slug, date, { snapshots: [other] }, undefined)
    }
    return real(slug, date, day, version)
  }
  await ask()
  const { day } = await store.read('example', '2026-12-28')
  expect(day.snapshots.map((s) => s.at)).toEqual([other.at, '2026-12-28T17:00:00.000Z'])
})

test('a store that cannot be read still leaves people with the status', async () => {
  store.read = async () => {
    throw new Error('slow down')
  }
  const { status, body } = await ask()
  expect([status, body.today.lifts['1'].open]).toEqual([200, true])
})

test('a store that cannot be written still leaves people with the status', async () => {
  const lines = []
  store.write = async () => {
    throw new Error('no space')
  }
  const { status, body } = await ask('example', 'GET', { log: (line) => lines.push(line) })
  expect(status).toBe(200)
  expect(body.today.lifts['1'].open).toBe(true)
  expect(lines.join()).toMatch(/no space/)
})
