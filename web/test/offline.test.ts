import { expect, test } from 'vitest'
import { memoryCaches } from '../../test/fixtures/caches.mjs'
import { packFiles } from '../../engine/pack.js'
import { resort } from '../../test/fixtures/resort.mjs'
import { createKeeper } from '../src/offline'

const { mountain } = resort()
const FOLDER = '/mountains/testberg/aaa/',
  NEWER = '/mountains/testberg/bbb/'
const status = { fetchedAt: '2026-12-27T17:00:00Z', today: { lifts: {}, closedTrails: [] } }

/** A site that serves the pack of the invented resort, as bytes that nobody reads here. */
function device({ caches = memoryCaches(), broken = '' } = {}) {
  const world = {
    caches,
    /** The end of the address that the site does not have. */
    broken,
    /** The end of an address that a weak signal never brings. */
    stuck: '',
    online: true,
    asked: [] as string[],
    persisted: 0,
  }
  const fetch = (async (url: string, { signal }: RequestInit = {}) => {
    world.asked.push(url)
    if (!world.online) throw new TypeError('Failed to fetch')
    if (world.stuck && url.endsWith(world.stuck))
      return new Promise((_, reject) => signal?.addEventListener('abort', () => reject(signal.reason)))
    // The distribution answers a missing file with its page.
    if (world.broken && url.endsWith(world.broken)) return new Response('<!doctype html>', { status: 404 })
    if (url.endsWith('mountain.json')) return Response.json(mountain)
    return new Response(url.padEnd(100, '.'))
  }) as unknown as typeof globalThis.fetch
  // What the tabs of one browser share.
  const queues = new Map<string, Promise<unknown>>(),
    tabs: (() => void)[] = []
  async function lock<T>(name: string, work: () => Promise<T>, onlyIfFree = false) {
    if (onlyIfFree && queues.has(name)) return undefined
    const turn = (queues.get(name) ?? Promise.resolve()).then(work)
    const done = turn.catch(() => {}).then(() => void (queues.get(name) === done && queues.delete(name)))
    queues.set(name, done)
    return turn
  }
  /** Another visit on the same device, or another tab. */
  const visit = async () => {
    let mine: () => void
    const keeper = createKeeper({
      caches: world.caches as unknown as CacheStorage,
      fetch,
      files: async (m) => packFiles(m),
      persist: async () => void world.persisted++,
      worker: async () => {},
      online: () => world.online,
      lock,
      tabs: {
        listen: (heard) => void tabs.push((mine = heard)),
        tell: () => tabs.filter((heard) => heard !== mine).forEach((heard) => heard()),
      },
    })
    await keeper.ready
    return keeper
  }
  return { world, visit }
}
async function until(check: () => unknown) {
  for (let i = 0; i < 400 && !(await check()); i++) await new Promise((resolve) => setTimeout(resolve, 2))
  expect(await check()).toBeTruthy()
}
const kept = async (caches: ReturnType<typeof memoryCaches>, path: string) =>
  (await caches.match('https://openskimaps.com' + path))?.text()

test('a saved mountain is there on the next visit, with every file that its map reads', async () => {
  const { world, visit } = device()
  const keeper = await visit()
  expect(await keeper.save('testberg', FOLDER)).toBe(true)
  const next = await visit()
  expect(next.get('testberg')).toMatchObject({ slug: 'testberg', folder: FOLDER })
  expect(Date.now() - next.get('testberg')!.savedAt).toBeLessThan(60000)
  for (const file of packFiles(mountain)) expect(await kept(world.caches, FOLDER + file), file).toBeTruthy()
  expect(next.get('testberg')!.bytes).toBeGreaterThan(100 * (packFiles(mountain).length - 1))
})
test('the visitor sees the download move from start to end', async () => {
  const { visit } = device()
  const keeper = await visit(),
    copy = keeper.copy('testberg', FOLDER, 100 * packFiles(mountain).length),
    seen: string[] = [],
    shares: number[] = []
  copy.subscribe(() => {
    seen.push(copy.state().phase)
    shares.push(copy.state().progress)
  })
  expect(copy.state()).toMatchObject({ phase: 'none', savedAt: null })
  await copy.save()
  expect(seen[0]).toBe('saving')
  expect(copy.state()).toMatchObject({ phase: 'saved', message: '' })
  expect(copy.state().savedAt).toBeGreaterThan(0)
  const moving = shares.filter((_, i) => seen[i] === 'saving')
  expect(moving).toEqual([...moving].sort((a, b) => a - b))
  expect(Math.max(...moving)).toBeGreaterThan(0.5)
  expect(Math.max(...moving)).toBeLessThanOrEqual(1)
})
test('the browser is asked to keep the storage after the first save only', async () => {
  const { world, visit } = device()
  const keeper = await visit()
  expect(world.persisted).toBe(0)
  await keeper.save('testberg', FOLDER)
  await keeper.save('other', '/mountains/other/ccc/')
  expect(world.persisted).toBe(1)
})
test('a download that breaks off leaves nothing behind and says what to do', async () => {
  const { world, visit } = device({ broken: 'dem.bin' })
  const keeper = await visit()
  expect(await keeper.save('testberg', FOLDER)).toBe(false)
  expect(keeper.get('testberg')).toBeUndefined()
  expect(keeper.copy('testberg', FOLDER, 1).state()).toMatchObject({ phase: 'none', message: expect.stringMatching(/signal/i) })
  expect(await world.caches.keys()).toEqual([])
  world.broken = ''
  expect(await keeper.save('testberg', FOLDER)).toBe(true)
  expect(keeper.copy('testberg', FOLDER, 1).state().message).toBe('')
})
test('a full device says so, and gives the space back', async () => {
  const { world, visit } = device({ caches: memoryCaches({ room: 9000 }) })
  const keeper = await visit()
  expect(await keeper.save('big', '/mountains/' + 'x'.repeat(5000) + '/')).toBe(false)
  expect(keeper.copy('big', '', 1).state().message).toMatch(/space/i)
  expect(await world.caches.keys()).toEqual([])
})
test('a page that was closed during a download leaves no half map', async () => {
  const { world, visit } = device()
  const cache = await world.caches.open('openskimaps-mountain-testberg')
  await cache.put('https://openskimaps.com' + FOLDER + 'dem.bin', new Response('half'))
  const keeper = await visit()
  expect(keeper.all()).toEqual([])
  expect(await world.caches.keys()).toEqual([])
})
test('removing a mountain clears its storage and leaves the others', async () => {
  const { world, visit } = device()
  const keeper = await visit()
  await keeper.save('testberg', FOLDER)
  await keeper.save('other', '/mountains/other/ccc/')
  await keeper.remove('testberg')
  expect(keeper.all().map((m) => m.slug)).toEqual(['other'])
  expect(await kept(world.caches, FOLDER + 'dem.bin')).toBeUndefined()
  expect((await visit()).all().map((m) => m.slug)).toEqual(['other'])
})
test('a map that changed on the site replaces the saved one whole', async () => {
  const { world, visit } = device()
  const keeper = await visit()
  await keeper.save('testberg', FOLDER)
  // The new one breaks off. The old one must still open on the mountain.
  world.broken = 'dem.bin'
  expect(await keeper.save('testberg', NEWER)).toBe(false)
  expect(keeper.get('testberg')).toMatchObject({ folder: FOLDER })
  expect(await kept(world.caches, FOLDER + 'dem.bin')).toBeTruthy()
  expect(await kept(world.caches, NEWER + 'mountain.json')).toBeUndefined()
  world.broken = ''
  await keeper.save('testberg', NEWER)
  expect((await visit()).get('testberg')).toMatchObject({ folder: NEWER })
  // Whoever comes next no longer pays for the old one.
  await visit()
  expect(await kept(world.caches, FOLDER + 'dem.bin')).toBeUndefined()
  expect(await kept(world.caches, NEWER + 'dem.bin')).toBeTruthy()
})
test('without a signal a saved mountain opens from its own folder, even after a deploy', async () => {
  const { world, visit } = device()
  const keeper = await visit()
  await keeper.save('testberg', FOLDER)
  world.online = false
  expect(await keeper.folder('testberg', NEWER)).toBe(FOLDER)
  expect(await keeper.folder('other', '/mountains/other/ccc/')).toBeNull()
})
test('reports are kept for saved mountains only, and the latest one wins', async () => {
  const { visit } = device()
  const keeper = await visit()
  await keeper.note('testberg', 'ops', status)
  expect(await (await visit()).recall('testberg', 'ops')).toBeNull()
  // What the open map has already learned goes along with the save.
  await keeper.save('testberg', FOLDER)
  expect(await (await visit()).recall('testberg', 'ops')).toMatchObject({ value: status })
  const later = { ...status, fetchedAt: '2026-12-27T18:00:00Z' }
  await keeper.note('testberg', 'ops', later)
  expect(await (await visit()).recall('testberg', 'ops')).toMatchObject({ value: later })
  await keeper.remove('testberg')
  expect(await (await visit()).recall('testberg', 'ops')).toBeNull()
})
test('a browser that blocks storage has no saved maps and no errors', async () => {
  const blocked = async () => {
    throw new DOMException('Blocked', 'SecurityError')
  }
  const keeper = createKeeper({
    caches: { keys: blocked, open: blocked, delete: blocked, match: blocked } as unknown as CacheStorage,
    fetch: (async () => Response.json(mountain)) as unknown as typeof globalThis.fetch,
    files: async (m) => packFiles(m),
    persist: async () => {},
    worker: async () => {},
    online: () => true,
    lock: (_, work) => work(),
    tabs: { listen() {}, tell() {} },
  })
  await keeper.ready
  expect(keeper.all()).toEqual([])
  expect(await keeper.save('testberg', FOLDER)).toBe(false)
  expect(keeper.copy('testberg', FOLDER, 1).state().message).not.toBe('')
})
test('with a good signal a map that changed opens in its new form and is saved again', async () => {
  const { world, visit } = device()
  const keeper = await visit()
  await keeper.save('testberg', FOLDER)
  expect(await keeper.folder('testberg', NEWER)).toBe(NEWER)
  world.online = false
  expect(await (await visit()).folder('testberg', NEWER)).toBe(NEWER)
})
test('on a weak signal a map that changed opens as it was saved', async () => {
  const { world, visit } = device()
  const keeper = await visit()
  await keeper.save('testberg', FOLDER)
  world.stuck = 'dem.bin'
  expect(await keeper.folder('testberg', NEWER, 20)).toBe(FOLDER)
  expect(await kept(world.caches, FOLDER + 'dem.bin')).toBeTruthy()
  // Nobody asked for this update, and the saved map is as good as before.
  world.stuck = ''
  world.broken = 'dem.bin'
  const next = await visit()
  expect(await next.folder('testberg', NEWER, 2000)).toBe(FOLDER)
  expect(next.copy('testberg', NEWER, 1).state()).toMatchObject({ phase: 'saved', message: '' })
}, 10000)
test('a map that is removed during its update stays away', async () => {
  const { world, visit } = device()
  const keeper = await visit()
  await keeper.save('testberg', FOLDER)
  world.stuck = 'dem.bin'
  const update = keeper.save('testberg', NEWER)
  await until(() => world.asked.includes(NEWER + 'dem.bin'))
  await keeper.remove('testberg')
  expect(await update).toBe(false)
  expect(keeper.all()).toEqual([])
  expect(keeper.copy('testberg', NEWER, 1).state()).toMatchObject({ phase: 'none', message: '' })
  expect(await world.caches.keys()).toEqual([])
})
test('two tabs agree on what is saved', async () => {
  const { world, visit } = device()
  const [one, two] = [await visit(), await visit()]
  await one.save('testberg', FOLDER)
  await until(() => two.get('testberg'))
  // The save of the other tab must not be lost when one here breaks off.
  world.broken = 'dem.bin'
  expect(await two.save('testberg', NEWER)).toBe(false)
  expect(await kept(world.caches, FOLDER + 'dem.bin')).toBeTruthy()
  world.broken = ''
  await two.remove('testberg')
  await until(() => !one.get('testberg'))
  expect(await one.save('testberg', FOLDER)).toBe(true)
  expect(await kept(world.caches, FOLDER + 'dem.bin')).toBeTruthy()
})
test('two tabs that save at once end with one whole map', async () => {
  const { world, visit } = device()
  const tabs = [await visit(), await visit()]
  expect(await Promise.all(tabs.map((tab) => tab.save('testberg', FOLDER)))).toEqual([true, true])
  for (const file of packFiles(mountain)) expect(await kept(world.caches, FOLDER + file), file).toBeTruthy()
  // A tab that opens meanwhile takes nothing away.
  world.stuck = 'dem.bin'
  const slow = tabs[0].save('other', '/mountains/other/ccc/')
  await until(() => world.asked.includes('/mountains/other/ccc/dem.bin'))
  await visit()
  expect(await world.caches.keys()).toContain('openskimaps-mountain-other')
  await tabs[0].remove('other')
  await slow
})
