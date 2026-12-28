import { afterEach, expect, test, vi } from 'vitest'
import { keepLive, liveOperations } from '../src/live-ops'

const status = { fetchedAt: '2026-12-27T17:00:00Z', today: { lifts: {}, closedTrails: [] } }
function site(files: Record<string, unknown>) {
  const asked: string[] = []
  const fetch = vi.fn(async (url: string) => {
    asked.push(url)
    if (!(url in files)) return new Response('<!doctype html>', { status: 404 })
    const body = files[url]
    return new Response(typeof body === 'string' ? body : JSON.stringify(body))
  })
  return { asked, fetch: fetch as unknown as typeof globalThis.fetch }
}
const index = '/live/ops/index.json'
afterEach(() => vi.useRealTimers())

test('a mountain with live status gets its own file', async () => {
  const { fetch, asked } = site({ [index]: { mountains: { burke: '' } }, '/live/ops/burke.json': status })
  expect(await liveOperations('burke', { fetch })).toEqual(status)
  expect(asked).toEqual([index, '/live/ops/burke.json'])
})
test('a mountain that the index leaves out asks for nothing more', async () => {
  const { fetch, asked } = site({ [index]: { mountains: { burke: '' } } })
  expect(await liveOperations('stowe', { fetch })).toBeNull()
  expect(await liveOperations('constructor', { fetch })).toBeNull()
  expect(asked).toEqual([index, index])
})
test('no published status is an answer, and a failed request is not', async () => {
  const listed = { [index]: { mountains: { burke: '' } } }
  for (const files of [{}, { [index]: {} }, { [index]: 'null' }, listed])
    expect(await liveOperations('burke', { fetch: site(files).fetch })).toBeNull()
  for (const files of [{ [index]: '<!doctype html>' }, { ...listed, '/live/ops/burke.json': '<!doctype html>' }])
    expect(await liveOperations('burke', { fetch: site(files).fetch })).toBeUndefined()
  const busy = (async () => new Response('', { status: 503 })) as unknown as typeof globalThis.fetch
  const offline = (async () => {
    throw new TypeError('Failed to fetch')
  }) as unknown as typeof globalThis.fetch
  for (const fetch of [busy, offline]) expect(await liveOperations('burke', { fetch })).toBeUndefined()
})
test('an open map keeps its status through a failed request, drops it when removed, and stops on leaving', async () => {
  vi.useFakeTimers()
  let answer = () => Response.json({ mountains: { burke: '' } })
  const fetch = (async (url: string) => (url === index ? answer() : Response.json(status))) as unknown as typeof globalThis.fetch
  const shown: unknown[] = [],
    leave = new AbortController()
  keepLive({ operations: (live: object | null) => shown.push(live) > 0 }, 'burke', leave.signal, fetch)
  await vi.advanceTimersByTimeAsync(1)
  answer = () => new Response('', { status: 503 })
  await vi.advanceTimersByTimeAsync(600000)
  answer = () => new Response('', { status: 404 })
  await vi.advanceTimersByTimeAsync(600000)
  expect(shown).toEqual([status, status, null])
  leave.abort()
  await vi.advanceTimersByTimeAsync(1800000)
  expect(shown).toHaveLength(3)
})
