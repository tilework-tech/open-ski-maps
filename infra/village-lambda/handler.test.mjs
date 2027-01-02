import { expect, test } from 'vitest'
import { createHandler } from './handler.mjs'

// An invented hill. One thousandth of a degree of latitude is about 111 m.
const HILL = { center: [45, -100], radius: 4000, lifts: [[45, -100]], known: [['900', 'Summit Hut', 45.02, -100]] }
const DAY = 24 * 60 * 60 * 1000
const START = Date.parse('2027-01-02T12:00:00Z')

let ids = 0
/** A node that is `north` thousandths of a degree from the lift. */
const node = (tags, north = 1, more = {}) => ({ type: 'node', id: ++ids, lat: 45 + north / 1000, lon: -100, tags, ...more })
const json = (body, status = 200) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })

/** The function with an invented Overpass. `answer` gives what it says to each request, in turn. */
function service(answer, options) {
  const asked = [],
    waits = [],
    files = new Map(),
    clock = { time: START }
  const handler = createHandler({
    maps: { hill: HILL },
    store: { read: async (slug) => files.get(slug) ?? null, write: async (slug, file) => void files.set(slug, structuredClone(file)) },
    fetch: async (url, init) => {
      asked.push({ url, query: new URLSearchParams(init.body).get('data'), headers: new Headers(init.headers), signal: init.signal })
      return answer(asked.length, init)
    },
    now: () => new Date(clock.time),
    log: () => {},
    wait: async (ms) => {
      waits.push(ms)
      clock.time += ms
    },
    ...options,
  })
  const get = async (slug = 'hill', method = 'GET') => {
    const { statusCode, headers, body } = await handler({ rawPath: '/api/village/' + slug, requestContext: { http: { method } } })
    return { status: statusCode, cache: headers['cache-control'], body: JSON.parse(body) }
  }
  return { asked, waits, files, clock, get }
}
const finding = (...elements) => service(() => json({ elements }))
const names = ({ body }) => body.places.map((p) => p.name)

test('a first visit reads OpenStreetMap once, and later ones within two weeks get the kept answer', async () => {
  const { get, asked, clock } = finding(node({ amenity: 'restaurant', name: 'The Ladle' }))
  const first = await get()
  expect(first.status).toBe(200)
  expect(names(first)).toEqual(['The Ladle'])
  clock.time += 13 * DAY
  expect((await get()).body).toEqual(first.body)
  expect(asked).toHaveLength(1)
  clock.time += 2 * DAY
  expect((await get()).body.fetchedAt).toBe(new Date(clock.time).toISOString())
  expect(asked).toHaveLength(2)
})

test('the answer credits OpenStreetMap and its license', async () => {
  const { body } = await finding(node({ amenity: 'pub', name: 'The Ladle' })).get()
  expect(body).toMatchObject({
    license: 'ODbL-1.0',
    attribution: '© OpenStreetMap contributors',
    attributionUrl: 'https://www.openstreetmap.org/copyright',
  })
})

test('a request says who asks and covers only the map', async () => {
  const { get, asked } = finding()
  await get()
  expect(asked[0].headers.get('user-agent')).toMatch(/open-ski-maps.*https:\/\//)
  // 4000 m are 0.036 degrees of latitude, and 0.0508 of longitude at 45 degrees north.
  const [south, west, north, east] = asked[0].query.match(/\[bbox:([^\]]+)\]/)[1].split(',').map(Number)
  expect(north - 45).toBeCloseTo(0.036, 3)
  expect(45 - south).toBeCloseTo(0.036, 3)
  expect(east + 100).toBeCloseTo(0.0508, 3)
  expect(-100 - west).toBeCloseTo(0.0508, 3)
})

test('each kind of place gets its category, and the rest is left out', async () => {
  const { body } = await finding(
    node({ amenity: 'parking', name: 'North Lot', fee: 'yes' }, 1),
    node({ highway: 'bus_stop', name: 'Main Street' }, 2),
    node({ amenity: 'bus_station', name: 'Transit Center' }, 3),
    node({ shop: 'ski', name: 'Edge Works' }, 4),
    node({ amenity: 'ski_rental', name: 'Quick Rentals' }, 5),
    node({ amenity: 'cafe', name: 'First Cup', website: 'https://cup.example/', opening_hours: 'Mo-Su 07:00-15:00' }, 6),
    node({ shop: 'supermarket', name: 'Food Barn' }, 7),
    node({ amenity: 'pharmacy', name: 'Corner Pharmacy' }, 8),
    node({ amenity: 'bench', name: 'A bench' }, 9),
    node({ public_transport: 'station', aerialway: 'station', name: 'Gondola Base' }, 10),
  ).get()
  const found = Object.fromEntries(body.places.map((p) => [p.name, p.category]))
  expect(found).toEqual({
    'North Lot': 'parking',
    'Main Street': 'transit',
    'Transit Center': 'transit',
    'Edge Works': 'ski',
    'Quick Rentals': 'ski',
    'First Cup': 'dining',
    'Food Barn': 'essentials',
    'Corner Pharmacy': 'essentials',
  })
  expect(body.places.find((p) => p.name === 'First Cup')).toMatchObject({
    lat: 45.006,
    lon: -100,
    kind: 'Cafe',
    url: 'https://cup.example/',
    hours: 'Mo-Su 07:00-15:00',
  })
  expect(body.places.find((p) => p.name === 'North Lot').fee).toBe('yes')
})

test('a building counts with its middle', async () => {
  const { body } = await finding({ type: 'way', id: 77, center: { lat: 45.002, lon: -100.001 }, tags: { amenity: 'pub', name: 'The Barn' } }).get()
  expect(body.places).toMatchObject([{ name: 'The Barn', lat: 45.002, lon: -100.001 }])
})

test('a link that is no web address is dropped, and the place stays', async () => {
  const { body } = await finding(node({ amenity: 'bar', name: 'The Ladle', website: 'javascript:alert(1)' })).get()
  expect(body.places[0].name).toBe('The Ladle')
  expect(body.places[0].url).toBeUndefined()
})

test('what the map already shows is not repeated', async () => {
  const found = await finding(
    // The same object, under a name that the map corrected.
    node({ amenity: 'restaurant', name: 'Old Hut Name' }, 20, { id: 900 }),
    // Another object for the same lodge, a few steps away.
    node({ amenity: 'restaurant', name: 'summit hut' }, 20.5),
    // A place in town that only shares the name.
    node({ amenity: 'restaurant', name: 'Summit Hut' }, 2),
  ).get()
  expect(found.body.places.map((p) => p.lat)).toEqual([45.002])
})

test('the two sides of a bus stop become one, and two stops far apart stay', async () => {
  const found = await finding(
    node({ highway: 'bus_stop', name: 'Main Street' }, 1),
    node({ public_transport: 'platform', name: 'Main Street' }, 1.3),
    node({ highway: 'bus_stop', name: 'Main Street' }, 9),
  ).get()
  expect(found.body.places.map((p) => p.lat).sort()).toEqual([45.001, 45.009])
})

test('parking without a name shows beside a lift, unless it is private', async () => {
  const lot = (tags, north) => node({ amenity: 'parking', ...tags }, north)
  const found = await finding(lot({}, 1), lot({}, 15), lot({ access: 'private' }, 0.5), lot({ name: 'Residents', access: 'private' }, 0.6)).get()
  expect(found.body.places).toMatchObject([{ name: 'Parking', lat: 45.001 }])
})

test('closed businesses and places without a name are left out', async () => {
  const found = await finding(
    node({ amenity: 'restaurant' }),
    node({ 'disused:amenity': 'restaurant', name: 'Gone' }),
    node({ amenity: 'restaurant', name: 'Shut', opening_hours: 'closed' }),
  ).get()
  expect(names(found)).toEqual([])
})

test('a large town is cut to the places near the lifts, and keeps every category', async () => {
  const many = (count, tags, from) => Array.from({ length: count }, (_, i) => node({ ...tags, name: `${Object.values(tags)[0]} ${i}` }, from + i / 20))
  const { body } = await finding(
    ...many(400, { amenity: 'restaurant' }, 1),
    ...many(150, { highway: 'bus_stop' }, 2),
    ...many(3, { shop: 'ski' }, 30),
    ...many(2, { amenity: 'pharmacy' }, 30),
  ).get()
  expect(body.places.length).toBeGreaterThanOrEqual(100)
  expect(body.places.length).toBeLessThanOrEqual(120)
  const of = (category) => body.places.filter((p) => p.category === category)
  expect(of('ski')).toHaveLength(3)
  expect(of('essentials')).toHaveLength(2)
  expect(of('transit').length).toBeGreaterThan(20)
  expect(of('dining').map((p) => p.name)).toContain('restaurant 0')
  expect(of('dining').map((p) => p.name)).not.toContain('restaurant 399')
})

const busy = (seconds) => new Response('<html>busy</html>', { status: 504, headers: seconds ? { 'retry-after': String(seconds) } : {} })

test('a busy server is asked again, but not before the time that it names', async () => {
  const { get, asked, waits } = service((turn) => (turn < 3 ? busy(10) : json({ elements: [node({ amenity: 'bar', name: 'The Ladle' })] })))
  expect(names(await get())).toEqual(['The Ladle'])
  expect(asked).toHaveLength(3)
  expect(waits).toEqual([10000, 10000])
})

test('a server that stays busy is given up before CloudFront gives up after 30 seconds', async () => {
  for (const seconds of [10, 25, undefined]) {
    const { get, clock } = service(() => busy(seconds))
    expect((await get()).body).toMatchObject({ unavailable: true })
    expect(clock.time - START).toBeLessThan(25000)
  }
})

test('a server that refuses is not asked again', async () => {
  for (const status of [400, 406, 429]) {
    const { get, asked } = service(() => json('no', status))
    expect((await get()).body).toMatchObject({ unavailable: true })
    expect(asked).toHaveLength(1)
  }
})

test('a server that never answers is given up in time', async () => {
  const silent = (_, { signal }) => new Promise((_, fail) => signal.addEventListener('abort', () => fail(signal.reason)))
  const { get } = service(silent, { patience: 60 })
  const start = Date.now()
  expect((await get()).body).toMatchObject({ unavailable: true })
  expect(Date.now() - start).toBeLessThan(1000)
})

test('when OpenStreetMap is out of reach, an old answer still serves, and is soon tried again', async () => {
  let up = true
  const { get, clock, waits } = service(() => (up ? json({ elements: [node({ amenity: 'bar', name: 'The Ladle' })] }) : busy(10)))
  const fresh = await get()
  up = false
  clock.time += 20 * DAY
  const old = await get()
  expect(old.status).toBe(200)
  expect(names(old)).toEqual(['The Ladle'])
  expect(old.body.fetchedAt).toBe(fresh.body.fetchedAt)
  expect(waits, 'nobody waits for a newer answer when there is an old one').toEqual([])
  const seconds = (cache) => +cache.match(/max-age=(\d+)/)[1]
  expect(seconds(old.cache)).toBeLessThanOrEqual(600)
  expect(seconds(fresh.cache)).toBeGreaterThanOrEqual(3600)
  expect(fresh.cache).toMatch(/stale-while-revalidate=\d{5,}/)
})

test('half an answer is not kept, because Overpass reports a timeout as a success', async () => {
  const { get, files } = service(() => json({ elements: [node({ amenity: 'bar', name: 'The Ladle' })], remark: 'runtime error: Query timed out' }))
  const { status, body } = await get()
  expect(status).toBe(200)
  expect(body).toEqual({ slug: 'hill', unavailable: true })
  expect(files.size).toBe(0)
})

test('a bucket that fails does not stop the answer', async () => {
  const broken = async () => {
    throw new Error('S3 is down')
  }
  const handler = createHandler({
    maps: { hill: HILL },
    store: { read: broken, write: broken },
    fetch: async () => json({ elements: [node({ amenity: 'bar', name: 'The Ladle' })] }),
    log: () => {},
  })
  const { statusCode, body } = await handler({ rawPath: '/api/village/hill', requestContext: { http: { method: 'GET' } } })
  expect(statusCode).toBe(200)
  expect(JSON.parse(body).places).toHaveLength(1)
})

test('no answer is a 403 or 404, which the site replaces with a page, and only mountains reach OpenStreetMap', async () => {
  const { get, asked } = finding()
  expect(await get('nowhere')).toMatchObject({ status: 200, body: null })
  // Names that every object has.
  expect(await get('constructor')).toMatchObject({ status: 200, body: null })
  expect((await get('a/b')).status).toBe(400)
  expect((await get('hill', 'POST')).status).toBe(405)
  expect(asked).toHaveLength(0)
})
