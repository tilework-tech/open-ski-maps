import { afterEach, expect, test, vi } from 'vitest'
import { keepLive, readOpenToday, statusReader } from '../src/live-ops'

const status = { fetchedAt: '2026-12-27T17:00:00Z', today: { lifts: {}, closedTrails: [] } }
const older = { ...status, fetchedAt: '2026-12-27T15:00:00Z' }
const page = () => new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } })
const missing = () => new Response('<!doctype html>', { status: 404, headers: { 'content-type': 'text/html' } })
const down = () => new Response('', { status: 503 })
type Answer = () => Response
function site(files: Record<string, unknown>) {
  const asked: string[] = []
  const fetch = (async (url: string) => {
    asked.push(url)
    const body = files[url]
    if (body === undefined) return missing()
    return typeof body === 'function' ? (body as Answer)() : Response.json(body)
  }) as unknown as typeof globalThis.fetch
  return { asked, read: statusReader(fetch) }
}
const api = '/api/ops/burke',
  index = '/live/ops/index.json',
  file = '/live/ops/burke.json'
const listed = { mountains: { burke: '' } }
afterEach(() => vi.useRealTimers())

test('the on-demand report comes first and is enough', async () => {
  const { read, asked } = site({ [api]: status, [index]: listed, [file]: older })
  expect(await read('burke')).toEqual(status)
  expect(asked).toEqual([api])
})
test('without an on-demand report the published file is used', async () => {
  // A host without the service answers with its page, a 404 or an error.
  for (const answer of [page, missing, down, () => Response.json(null), () => Response.json({ error: 'unknown' }, { status: 404 })]) {
    const { read } = site({ [api]: answer, [index]: listed, [file]: older })
    expect(await read('burke')).toEqual(older)
  }
})
test('a mountain that nobody reports on has no status, and asks for no missing file', async () => {
  const nothing = () => Response.json(null)
  const { read, asked } = site({ '/api/ops/stowe': nothing, '/api/ops/constructor': nothing, [index]: listed })
  expect(await read('stowe')).toBeNull()
  expect(await read('constructor')).toBeNull()
  expect(asked.filter((url) => url.startsWith('/live/ops/') && url !== index)).toEqual([])
})
test('a host without the service is asked for it once', async () => {
  const { read, asked } = site({ [index]: { mountains: {} } })
  await read('burke')
  await read('burke')
  await read('stowe')
  expect(asked.filter((url) => url.startsWith('/api/'))).toEqual([api])
})
test('a refusal for one mountain does not speak for the others', async () => {
  const { read } = site({
    [api]: () => new Response('<html>', { status: 429, headers: { 'content-type': 'text/html' } }),
    '/api/ops/stowe': status,
    [index]: { mountains: {} },
  })
  expect(await read('burke')).toBeUndefined()
  expect(await read('stowe')).toEqual(status)
})
test('no published status is an answer, and a failed request is not', async () => {
  for (const files of [{}, { [index]: {} }, { [index]: () => Response.json(null) }, { [index]: listed }])
    expect(await site(files).read('burke')).toBeNull()
  for (const files of [{ [index]: page }, { [index]: listed, [file]: page }, { [index]: down }, { [api]: down, [index]: { mountains: {} } }])
    expect(await site(files).read('burke')).toBeUndefined()
  const offline = (async () => {
    throw new TypeError('Failed to fetch')
  }) as unknown as typeof globalThis.fetch
  expect(await statusReader(offline)('burke')).toBeUndefined()
})
test('an open map keeps its status through a failed request, drops it when removed, and stops on leaving', async () => {
  vi.useFakeTimers()
  let answer: Answer = () => Response.json(status)
  const { read } = site({ [api]: () => answer(), [index]: () => (answer === down ? down() : Response.json({})) })
  const shown: unknown[] = [],
    leave = new AbortController()
  const map = { ready: Promise.resolve(), operations: (live: object | null) => shown.push(live) > 0 }
  keepLive(map, 'burke', leave.signal, { reader: read })
  await vi.advanceTimersByTimeAsync(1)
  answer = down
  await vi.advanceTimersByTimeAsync(600000)
  answer = () => Response.json(null)
  await vi.advanceTimersByTimeAsync(600000)
  expect(shown).toEqual([status, status, null])
  leave.abort()
  await vi.advanceTimersByTimeAsync(1800000)
  expect(shown).toHaveLength(3)
})
test('status that arrives before the map waits for it, and a map that fails gets none', async () => {
  const { read } = site({ [api]: status })
  const shown: unknown[] = []
  let ready = () => {}
  const map = {
    ready: new Promise<void>((resolve) => (ready = resolve)),
    operations: (live: object | null) => shown.push(live) > 0,
  }
  const leave = new AbortController()
  keepLive(map, 'burke', leave.signal, { reader: read })
  await new Promise((resolve) => setTimeout(resolve, 5))
  expect(shown).toEqual([])
  ready()
  await new Promise((resolve) => setTimeout(resolve, 5))
  expect(shown).toEqual([status])
  keepLive({ ...map, ready: Promise.reject(new Error('broken')) }, 'burke', leave.signal, { reader: read })
  await new Promise((resolve) => setTimeout(resolve, 5))
  expect(shown).toHaveLength(1)
  leave.abort()
})

test('without a signal the last status stays, is called saved, and no request is made', async () => {
  vi.useFakeTimers()
  const { read, asked } = site({ [api]: status, [index]: { mountains: {} } })
  let online = false
  const shown: unknown[] = [],
    leave = new AbortController()
  const map = {
    ready: Promise.resolve(),
    operations: (live?: object | null, how?: { saved: boolean }) => shown.push([live, how?.saved]) > 0,
  }
  const kept: object[] = []
  keepLive(map, 'burke', leave.signal, {
    reader: read,
    online: () => online,
    recall: async () => older,
    note: (live) => kept.push(live),
  })
  await vi.advanceTimersByTimeAsync(1)
  expect(shown).toEqual([[older, true]])
  expect(asked).toEqual([])
  // The signal is back.
  online = true
  await vi.advanceTimersByTimeAsync(600000)
  expect(shown.at(-1)).toEqual([status, false])
  expect(kept).toEqual([status])
  online = false
  await vi.advanceTimersByTimeAsync(600000)
  expect(shown.at(-1)).toEqual([status, true])
  expect(asked).toEqual([api])
  leave.abort()
})

test('the table reads the counts of all resorts, and gets none where nothing answers', async () => {
  const resorts = { burke: { trailsOpen: 3, trailsTotal: 9, fetchedAt: status.fetchedAt } }
  const read = (answer: Answer) => readOpenToday((async () => answer()) as unknown as typeof globalThis.fetch)
  expect(await read(() => Response.json({ updatedAt: status.fetchedAt, resorts }))).toEqual(resorts)
  const offline = () => {
    throw new TypeError('Failed to fetch')
  }
  // `null` is what the service says to a name it does not know, as before it had a summary.
  for (const answer of [page, missing, down, () => Response.json(null), offline]) expect(await read(answer)).toBeUndefined()
})
