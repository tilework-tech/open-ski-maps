import { afterEach, expect, test, vi } from 'vitest'
import { villageReader } from '../src/village'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const page = (status = 200) => new Response('<!doctype html>', { status, headers: { 'content-type': 'text/html' } })
const town = { slug: 'stowe', places: [{ id: 'n1', name: 'First Cup' }] }

/** A site with these files. */
function site(files: Record<string, () => Response>) {
  const asked: string[] = []
  const read = villageReader(async (url) => {
    asked.push(String(url))
    return (files[String(url)] ?? (() => page(404)))()
  })
  return { asked, read: () => read('stowe', new AbortController().signal) }
}
afterEach(() => vi.unstubAllGlobals())

test('before the service exists, nothing is asked of it, because browsers log every refusal as an error', async () => {
  const { asked, read } = site({ '/live/village.json': () => json({ ready: false }) })
  expect(await read()).toBeNull()
  expect(asked).toEqual(['/live/village.json'])
})

test('a host without that file has no service either', async () => {
  const { asked, read } = site({ '/live/village.json': () => page() })
  expect(await read()).toBeNull()
  expect(asked).toHaveLength(1)
})

test('with the service, the map gets the places of its mountain', async () => {
  const { read } = site({ '/live/village.json': () => json({ ready: true }), '/api/village/stowe': () => json(town) })
  expect(await read()).toEqual(town)
})

test('a service that is out of reach is told apart from one that does not exist', async () => {
  for (const answer of [() => json({ slug: 'stowe', unavailable: true }), () => json({}, 503), () => page()]) {
    const { read } = site({ '/live/village.json': () => json({ ready: true }), '/api/village/stowe': answer })
    await expect(read()).rejects.toThrow()
  }
})

test('without a connection, nothing is asked', async () => {
  vi.stubGlobal('navigator', { onLine: false })
  const { asked, read } = site({})
  await expect(read()).rejects.toThrow()
  expect(asked).toEqual([])
})
