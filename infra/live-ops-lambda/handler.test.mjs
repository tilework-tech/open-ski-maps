import { createServer } from 'node:http'
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import { createHandler } from './handler.mjs'

// A resort website on this computer, and a store in memory with the rules of S3.
let server, site, visits, page, pages, busy
beforeAll(async () => {
  server = createServer((request, response) => {
    if (request.url === '/robots.txt') return response.writeHead(404).end()
    visits++
    busy.now++
    busy.most = Math.max(busy.most, busy.now)
    const { status = 200, body, wait = 0 } = pages[request.url] ?? page
    setTimeout(() => {
      busy.now--
      response.writeHead(status).end(body)
    }, wait)
  })
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  site = 'http://127.0.0.1:' + server.address().port
})
afterAll(() => {
  server.close()
  server.closeAllConnections()
})

function memory() {
  const files = new Map()
  let version = 0
  const get = (key, name) => {
    const file = files.get(key)
    return file ? { [name]: JSON.parse(file.text), version: file.version } : null
  }
  const put = (key, value, expected) => {
    if (files.get(key)?.version !== expected) return false
    files.set(key, { text: JSON.stringify(value), version: ++version })
    return true
  }
  return {
    files,
    read: async (slug, date) => get(`${slug}/${date}`, 'day'),
    write: async (slug, date, day, expected) => put(`${slug}/${date}`, day, expected),
    readSummary: async () => get('summary', 'summary'),
    writeSummary: async (summary, expected) => put('summary', summary, expected),
  }
}

const report = (summit, more = '') => ({
  body: `<table><tr><td>Summit</td><td>${summit}</td></tr><tr><td>Easy Way</td><td>Open</td><td>groomed</td></tr></table>${more}`,
})
const cell = (n) => `td:nth-child(${n})`
let store, clock, options
beforeEach(() => {
  visits = 0
  busy = { now: 0, most: 0 }
  pages = {}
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
        // The two runs cross.
        ground: [
          [80, ['10']],
          [20, ['10', '11']],
          [50, ['11']],
        ],
      },
    },
    store: Object.fromEntries(['read', 'write', 'readSummary', 'writeSummary'].map((name) => [name, (...a) => store[name](...a)])),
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

test('the answer and its history keep the closing times of open lifts, and older history has none', async () => {
  Object.assign(options.sources[0].groups[0], { hours: cell(4) })
  const hours = (summit) => ({
    body: `<table><tr><td>Summit</td><td>${summit}</td><td></td><td>9am - 4pm</td></tr><tr><td>Easy Way</td><td>Open</td><td></td><td></td></tr></table>`,
  })
  // Saved before reports had closing times.
  await store.write('example', '2026-12-27', {
    snapshots: [{ at: '2026-12-27T17:00:00.000Z', lifts: { 1: { open: true } }, closedTrails: [], unreportedTrails: [] }],
  })
  page = hours('Open')
  const today = await ask()
  expect(today.body.today.lifts).toEqual({ 1: { open: true, closes: '16:00' } })
  expect(today.body.previousDay.snapshots[0].lifts).toEqual({ 1: { open: true } })
  page = hours('Closed')
  at('2026-12-28T21:30:00Z')
  expect((await ask()).body.today.lifts).toEqual({ 1: { open: false } })
  at('2026-12-29T17:00:00Z')
  const [morning, evening] = (await ask()).body.previousDay.snapshots
  expect([morning.lifts, evening.lifts]).toEqual([{ 1: { open: true, closes: '16:00' } }, { 1: { open: false } }])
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

// The summary of all resorts

const summary = async (more) => ask('summary', 'GET', more)
const rows = async (more) => (await summary(more)).body.resorts

test('the summary counts what each resort reported, and estimates acres that it left out', async () => {
  await ask()
  at('2026-12-28T17:05:00Z')
  const { status, cache, body } = await summary()
  expect([status, cache]).toEqual([200, 'public, max-age=600, stale-while-revalidate=3600'])
  expect(body).toEqual({
    updatedAt: '2026-12-28T17:00:00.000Z',
    resorts: {
      example: {
        // Nobody reported on Steep.
        trailsOpen: 1,
        trailsTotal: 1,
        liftsOpen: 1,
        liftsTotal: 1,
        acresOpen: 100,
        acresTotal: 150,
        acresEstimated: true,
        fetchedAt: '2026-12-28T17:00:00.000Z',
        validUntil: '2026-12-28T22:00:00.000Z',
      },
    },
  })
  expect(visits).toBe(1)
})

test('a lift on hold and a partly open run keep their state, and are never counted as open', async () => {
  page = {
    body: `<table><tr><td>Summit</td><td>On hold</td></tr><tr><td>Easy Way</td><td>Open</td></tr>
      <tr><td>Upper Steep</td><td>Open</td></tr><tr><td>Lower Steep</td><td>Closed</td></tr></table>`,
  }
  const { today } = (await ask()).body
  expect(today.states).toEqual({ 1: 'hold', 11: 'partial' })
  expect(today.lifts).toEqual({})
  expect(today.unreportedTrails).toEqual(['11'])
  expect((await rows()).example).toMatchObject({ trailsOpen: 0, trailsTotal: 2, liftsOpen: 0, liftsTotal: 1, acresOpen: 0 })
  // The next day the map can still show it.
  at('2026-12-29T17:00:00Z')
  const { previousDay } = (await ask()).body
  expect(previousDay.snapshots[0].states).toEqual({ 1: 'hold', 11: 'partial' })
})

test('ground that two open runs share is estimated once', async () => {
  page = { body: '<table><tr><td>Easy Way</td><td>Open</td></tr><tr><td>Steep</td><td>Open</td></tr></table>' }
  await ask()
  expect((await rows()).example).toMatchObject({ trailsOpen: 2, trailsTotal: 2, acresOpen: 150 })
})

test('without an open run there is no estimate, because closed runs say little about the others', async () => {
  page = { body: '<table><tr><td>Summit</td><td>Open</td></tr><tr><td>Steep</td><td>Closed</td></tr></table>' }
  await ask()
  const { example } = await rows()
  expect(example).toMatchObject({ trailsOpen: 0, trailsTotal: 1, liftsOpen: 1 })
  expect(example.acresOpen).toBeUndefined()
})

test("the resort's own acres and date come before any estimate", async () => {
  Object.assign(options.sources[0], { acres: 'Acres Open', updated: /Updated ([\d-]+)/ })
  page = report('Open', '<p>Acres Open 12 / 40</p><p>Updated 2026-12-28</p>')
  await ask()
  expect((await rows()).example).toMatchObject({
    liftsOpen: 1,
    liftsTotal: 1,
    acresOpen: 12,
    acresTotal: 40,
    acresEstimated: false,
    reportedOn: '2026-12-28',
  })
})

test('a report about lifts alone says nothing about trails or acres', async () => {
  page = { body: '<table><tr><td>Summit</td><td>Open</td></tr></table>' }
  await ask()
  expect((await rows()).example).toEqual({
    liftsOpen: 1,
    liftsTotal: 1,
    fetchedAt: '2026-12-28T17:00:00.000Z',
    validUntil: '2026-12-28T22:00:00.000Z',
  })
})

test('without a summary, it is put together from the reports of today, and no resort is read', async () => {
  expect(await rows()).toEqual({})
  expect(visits).toBe(0)
  await ask()
  store.files.delete('summary')
  expect(Object.keys(await rows())).toEqual(['example'])
  expect(visits).toBe(1)
  // It was kept, so the next request needs no history.
  store.read = async () => {
    throw new Error('read the history again')
  }
  expect(Object.keys(await rows())).toEqual(['example'])
})

test('the first new report does not hide what others reported earlier today', async () => {
  second()
  await ask('other')
  store.files.delete('summary')
  await ask('example')
  expect(Object.keys(await rows()).sort()).toEqual(['example', 'other'])
})

test('a row holds for six hours, or until the day ends at the resort', async () => {
  for (const [read, until] of [
    ['2026-12-28T13:00:00Z', '2026-12-28T19:00:00.000Z'],
    ['2026-12-29T03:00:30Z', '2026-12-29T05:00:00.000Z'],
  ]) {
    at(read)
    await ask()
    expect((await rows()).example.validUntil).toBe(until)
    at(Date.parse(until) - 60000)
    expect(Object.keys(await rows())).toEqual(['example'])
    at(Date.parse(until) + 60000)
    expect(await rows()).toEqual({})
  }
})

test('a row ends when the last open lift closes, by the hours in the report', async () => {
  Object.assign(options.sources[0].groups[0], { hours: cell(4) })
  options.maps.example.lifts.push({ id: '2', name: 'Valley' })
  const until = async (read, summit, valley, status = 'Open') => {
    const lift = (name, hours) => `<tr><td>${name}</td><td>${status}</td><td></td><td>${hours}</td></tr>`
    page = { body: `<table>${lift('Summit', summit)}${lift('Valley', valley)}</table>` }
    at(read)
    await ask()
    return (await rows()).example.validUntil
  }
  expect(await until('2026-12-28T17:46:00Z', '9am - 3pm', '9am - 4pm')).toBe('2026-12-28T21:00:00.000Z')
  // Nobody says when the other one closes, so the typical hours hold for it.
  expect(await until('2026-12-28T18:46:00Z', '9am - 3pm', '')).toBe('2026-12-28T22:00:00.000Z')
  // A lift that runs past midnight is still open when the six hours end.
  expect(await until('2026-12-28T19:10:00Z', '9am - 4pm', '5pm - 1am')).toBe('2026-12-29T01:10:00.000Z')
  // The hours of a closed lift say nothing.
  expect(await until('2026-12-28T19:46:00Z', '9am - 4pm', '9am - 4pm', 'Closed')).toBe('2026-12-28T21:00:00.000Z')
  expect(await until('2026-12-29T05:45:00Z', '5pm - 1am', '5pm - 1am')).toBe('2026-12-29T06:00:00.000Z')
  // Without hours it ends when lifts typically close, and later where people ski at night.
  expect(await until('2026-12-29T19:46:00Z', '', '')).toBe('2026-12-29T22:00:00.000Z')
  // In the evening the report is taken at its word until late.
  expect(await until('2026-12-29T23:46:00Z', '', '')).toBe('2026-12-30T03:00:00.000Z')
  options.maps.example.lit = true
  at('2026-12-30T12:00:00Z')
  expect(await until('2026-12-30T20:46:00Z', '', '')).toBe('2026-12-31T02:00:00.000Z')
})

const lifts = (hours, ...statuses) =>
  '<table>' +
  statuses.map((status, i) => `<tr><td>${['Summit', 'Valley', 'Ridge'][i]}</td><td>${status}</td><td></td><td>${hours}</td></tr>`).join('') +
  '<tr><td>Easy Way</td><td>Open</td></tr><tr><td>Steep</td><td>Closed</td></tr></table>'

test('at night a resort with its lifts closed has no open trail, whatever its list of trails says', async () => {
  options.maps.example.lifts.push({ id: '2', name: 'Valley' })
  for (const [read, statuses] of [
    ['2026-12-28T08:10:00Z', ['Closed', 'Scheduled']],
    ['2026-12-29T01:00:00Z', ['On hold', 'Closed']],
  ]) {
    page = { body: lifts('', ...statuses) }
    at(read)
    const { today } = (await ask()).body
    expect((await rows()).example).toMatchObject({ overnight: true, trailsOpen: 0, trailsTotal: 2, liftsOpen: 0, liftsTotal: 2, acresOpen: 0, acresTotal: 150 })
    // The answer for the map holds what the resort wrote.
    expect(today.closedTrails).toEqual(['11'])
  }
})

test('lifts that the resort leaves open at night are closed by their hours and by the clock', async () => {
  Object.assign(options.sources[0].groups[0], { hours: cell(4) })
  for (const [read, hours] of [
    ['2026-12-28T08:10:00Z', '9am - 4pm'],
    ['2026-12-28T08:30:00Z', ''],
    ['2026-12-28T22:30:00Z', '9am - 4pm'],
  ]) {
    page = { body: lifts(hours, 'Open') }
    at(read)
    await ask()
    expect((await rows()).example, read).toMatchObject({ overnight: true, trailsOpen: 0, liftsOpen: 0, liftsTotal: 1 })
  }
})

test('a row of the night ends when lifts typically open', async () => {
  page = report('Closed')
  at('2026-12-28T11:10:00Z')
  await ask()
  expect((await rows()).example).toMatchObject({ overnight: true, validUntil: '2026-12-28T13:30:00.000Z' })
})

test('a row ends when its trails would close, also when no open lift says when', async () => {
  options.maps.example.lifts.push({ id: '2', name: 'Valley' }, { id: '3', name: 'Ridge' })
  for (const [read, status, until] of [
    // One closed lift of three closes no trail by day, and does so at night.
    ['2026-12-28T19:00:00Z', 'Closed', '2026-12-28T21:00:00.000Z'],
    ['2026-12-29T19:00:00Z', 'Partially open', '2026-12-29T22:00:00.000Z'],
  ]) {
    page = { body: lifts('', status) }
    at(read)
    await ask()
    expect((await rows()).example, status).toMatchObject({ trailsOpen: 1, liftsOpen: 0, validUntil: until })
  }
})

test('while lifts wait to open, a row without open trails lasts an hour', async () => {
  page = { body: lifts('', 'Scheduled') }
  at('2026-12-28T14:00:00Z')
  await ask()
  expect((await rows()).example).toMatchObject({ trailsOpen: 0, liftsOpen: 0, validUntil: '2026-12-28T15:00:00.000Z' })
  expect((await rows()).example.overnight).toBeUndefined()
})

test('by day, and without a word about lifts, trails keep their own status', async () => {
  options.maps.example.lifts.push({ id: '2', name: 'Valley' }, { id: '3', name: 'Ridge' })
  page = { body: lifts('', 'Closed') }
  await ask()
  const { example } = await rows()
  expect(example).toMatchObject({ trailsOpen: 1, liftsOpen: 0, liftsTotal: 1 })
  expect(example.overnight).toBeUndefined()
  page = { body: lifts('') }
  at('2026-12-29T01:00:00Z')
  await ask()
  expect((await rows()).example.trailsOpen).toBe(1)
  expect((await rows()).example.overnight).toBeUndefined()
})

test('a row that was saved with a longer life ends just as early', async () => {
  const row = { liftsOpen: 34, liftsTotal: 38, fetchedAt: '2026-12-28T17:46:00.000Z', validUntil: '2026-12-29T05:00:00.000Z' }
  await store.writeSummary({ updatedAt: row.fetchedAt, resorts: { example: row } })
  at('2026-12-28T20:00:00Z')
  expect((await rows()).example).toEqual({ ...row, validUntil: '2026-12-28T23:46:00.000Z' })
  at('2026-12-29T03:06:00Z')
  expect(await rows()).toEqual({})
})

test('a report of the day before opens nothing after midnight, and its source is still named', async () => {
  Object.assign(options.sources[0], { updated: /Updated ([\d-]+)/ })
  page = report('Open', '<p>Updated 2026-12-28</p>')
  at('2026-12-29T02:50:00Z')
  await ask()
  expect((await rows()).example.liftsOpen).toBe(1)
  at('2026-12-29T05:08:00Z')
  const { body } = await ask()
  expect([body.source, body.reportedOn]).toEqual(['Example Mountain', '2026-12-28'])
  expect(await rows()).toEqual({})
  // Also when it was saved before this rule.
  const row = { liftsOpen: 7, liftsTotal: 10, reportedOn: '2026-12-28', fetchedAt: '2026-12-29T05:08:00.000Z' }
  const saved = await store.readSummary()
  await store.writeSummary({ updatedAt: row.fetchedAt, resorts: { example: { ...row, validUntil: '2026-12-29T17:08:00.000Z' } } }, saved?.version)
  expect(await rows()).toEqual({})
  // In the morning the resort reports again.
  page = report('Open', '<p>Updated 2026-12-29</p>')
  at('2026-12-29T13:00:00Z')
  await ask()
  expect((await rows()).example.liftsOpen).toBe(1)
})

test('a report of an earlier day is not the history of the day when it was read', async () => {
  Object.assign(options.sources[0], { updated: /Updated ([\d-]+)/ })
  page = report('Open', '<p>Updated 2026-12-27</p>')
  at('2026-12-28T05:08:00Z')
  await ask()
  at('2026-12-29T17:00:00Z')
  page = report('Open', '<p>Updated 2026-12-29</p>')
  expect((await ask()).body.previousDay).toBe(null)
  page = report('Closed', '<p>Updated 2026-12-28</p>')
  at('2026-12-28T17:00:00Z')
  await ask()
  at('2026-12-29T17:20:00Z')
  const { snapshots } = (await ask()).body.previousDay
  expect(snapshots.map(({ at, lifts }) => [at, lifts['1'].open])).toEqual([['2026-12-28T17:00:00.000Z', false]])
})

test('a resort that opted out leaves the summary at once', async () => {
  await ask()
  expect(await rows({ optedOut: new Set(['example']) })).toEqual({})
})

test('resorts that report at the same moment all reach the summary', async () => {
  const slugs = ['example', 'b', 'c', 'd']
  for (const slug of slugs.slice(1)) second({ slug, url: site + '/' + slug })
  const real = store.writeSummary
  // Every writer has read the same version before the first one writes.
  let waiting = []
  store.writeSummary = async (...change) => {
    if (waiting) {
      await new Promise((go) => {
        waiting.push(go)
        if (waiting.length === slugs.length) {
          for (const next of waiting) next()
          waiting = null
        }
      })
    }
    return real(...change)
  }
  await Promise.all(slugs.map((slug) => ask(slug)))
  expect(Object.keys(await rows()).sort()).toEqual([...slugs].sort())
})

test('a summary out of reach is an error, and never hides the status of one mountain', async () => {
  store.readSummary = async () => {
    throw new Error('slow down')
  }
  expect((await ask()).status).toBe(200)
  const { status, cache } = await summary()
  expect([status, cache]).toEqual([503, 'public, max-age=120'])
})

test('a summary is never put together from a part of the history', async () => {
  await ask()
  store.files.delete('summary')
  const { read } = store
  store.read = async () => {
    throw new Error('slow down')
  }
  expect((await summary()).status).toBe(503)
  store.read = read
  expect(Object.keys(await rows())).toEqual(['example'])
})

// The daily visit

/** A second resort on the same website. */
function second(change = {}) {
  const source = { ...options.sources[0], slug: 'other', name: 'Other Mountain', url: site + '/other', ...change }
  options.sources.push(source)
  options.maps[source.slug] = options.maps.example
}
const daily = (more = {}) =>
  createHandler({ ...options, ...more })({ version: '0', source: 'aws.events', 'detail-type': 'Scheduled Event', detail: {} })

test('the daily visit reads every resort that allows it, and keeps history and summary', async () => {
  second()
  second({ slug: 'left', url: site + '/left' })
  second({ slug: 'refused', url: site + '/refused', provider: 'refused' })
  options.providers.refused = { status: 'blocked' }
  pages['/other'] = report('Closed')
  await daily({ optedOut: new Set(['left']) })
  expect(visits).toBe(2)
  const { example, other, ...more } = await rows()
  expect([example.liftsOpen, other.liftsOpen, more]).toEqual([1, 0, {}])
  // People who open a map now get the same report without another visit.
  expect((await ask('other')).body.today.lifts['1'].open).toBe(false)
  expect(visits).toBe(2)
})

test('a resort that fails does not stop the daily visit, and keeps its earlier status', async () => {
  second()
  at('2026-12-28T14:00:00Z')
  await ask('example')
  at('2026-12-28T17:00:00Z')
  pages['/report'] = { status: 500, body: '' }
  await daily()
  const { example, other } = await rows()
  expect([example.fetchedAt, other.fetchedAt]).toEqual(['2026-12-28T14:00:00.000Z', '2026-12-28T17:00:00.000Z'])
})

test('the daily visit asks a website for one page at a time, and for a shared page once', async () => {
  page.wait = 30
  second()
  second({ slug: 'third', url: site + '/third' })
  second({ slug: 'twin' })
  await daily()
  expect(visits).toBe(3)
  expect(busy.most).toBe(1)
  expect(Object.keys(await rows()).sort()).toEqual(['example', 'other', 'third', 'twin'])
})

test('a repeated daily visit does not read the same resorts again', async () => {
  second()
  await daily()
  at('2026-12-28T17:03:00Z')
  await daily()
  expect(visits).toBe(2)
})

test('the daily visit reads different websites at the same time', async () => {
  const elsewhere = createServer((request, response) => server.emit('request', request, response))
  await new Promise((done) => elsewhere.listen(0, '127.0.0.1', done))
  page.wait = 200
  second({ url: `http://127.0.0.1:${elsewhere.address().port}/other` })
  await daily()
  elsewhere.close()
  expect(busy.most).toBe(2)
})

test('the daily visit ends on time and keeps what it has', async () => {
  second()
  pages['/other'] = { ...report('Open'), wait: 20000 }
  await daily({ run: 2000 })
  expect(Object.keys(await rows())).toEqual(['example'])
  // Running out of time says nothing about the resort, so the next visitor is not turned away.
  delete pages['/other']
  expect((await ask('other')).status).toBe(200)
}, 10000)

test('a daily visit that cannot save its summary fails, so that it is repeated', async () => {
  const { writeSummary } = store
  store.writeSummary = async () => {
    throw new Error('no space')
  }
  await expect(daily()).rejects.toThrow('no space')
  store.writeSummary = writeSummary
  await daily()
  expect(visits).toBe(1)
  expect(Object.keys(await rows())).toEqual(['example'])
})
