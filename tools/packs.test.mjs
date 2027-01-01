import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build, createServer } from 'vite'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { loadPack } from '../engine/pack.js'
import { readPack, writePack } from '../pipeline/lib/files.mjs'
import { detailed } from '../test/fixtures/resort.mjs'
import { packs } from './packs.mjs'

// Two real mountains through a real build, in both of the forms the site ships.
const slugs = ['saskadena-six', 'whiteface']
let root, plain, artifact, changed, store

async function bundle(name, options) {
  const outDir = join(root, name)
  await build({
    root,
    configFile: false,
    logLevel: 'error',
    base: './',
    plugins: [packs({ mountains: join(root, 'mountains'), ...options })],
    build: { outDir, minify: false, lib: { entry: join(root, 'entry.js'), formats: ['es'], fileName: 'entry' } },
  })
  return outDir
}
beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), 'packs-'))
  store = join(root, 'store')
  for (const slug of slugs)
    cpSync(new URL('../mountains/' + slug, import.meta.url).pathname, join(root, 'mountains', slug), {
      recursive: true,
    })
  writeFileSync(join(root, 'entry.js'), 'export { default } from "virtual:packs"')
  plain = await bundle('plain', {})
  artifact = await bundle('artifact', { store })
  const file = join(root, 'mountains/whiteface/pack/notes.json'),
    notes = readFileSync(file)
  writeFileSync(file, '[]\n')
  changed = await bundle('changed', {})
  writeFileSync(file, notes)
}, 120000)
afterAll(() => rmSync(root, { recursive: true, force: true }))

const open = async (folder) => (await import(join(folder, 'entry.mjs'))).default
const original = (slug) => loadPack(readPack(join(root, 'mountains', slug, 'pack')))
const same = (a, b) => {
  for (const grid of ['dem', 'far', 'canopy', 'flags', 'slope'])
    expect(Buffer.from(a[grid].buffer).equals(Buffer.from(b[grid].buffer)), grid).toBe(true)
  for (const layer of ['trails', 'lifts', 'offmap', 'lodges', 'places', 'water', 'roads', 'buildings', 'notes', 'weather'])
    expect(a[layer]).toEqual(b[layer])
  expect(a.mountain).toEqual(b.mountain)
  for (const f of [...a.lifts, ...a.trails])
    for (const previous of [false, true]) {
      expect(a.ops.closed(f, previous)).toBe(b.ops.closed(f, previous))
      expect(a.ops.wait(f, previous)).toBe(b.ops.wait(f, previous))
    }
}

test('a production build serves every pack as plain files', async () => {
  const list = await open(plain)
  expect(Object.keys(list).sort()).toEqual(slugs)
  for (const slug of slugs) {
    const url = await list[slug]()
    const loaded = await loadPack('https://site.test/' + url, {
      fetch: async (address) => new Response(readFileSync(join(plain, new URL(address).pathname))),
    })
    same(loaded, await original(slug))
  }
})
test('changing one mountain gives only that mountain a new address', async () => {
  const [list, after] = [await open(plain), await open(changed)]
  expect(await after.whiteface()).not.toBe(await list.whiteface())
  expect(await after['saskadena-six']()).toBe(await list['saskadena-six']())
})

// The same contract as the artifact document store: pages of items by key.
function documents({ missing } = {}) {
  const items = readdirSync(store)
    .sort()
    .map((f) => ({ key: f.slice(0, -5), data: JSON.parse(readFileSync(join(store, f), 'utf8')) }))
    .filter((i) => i.key !== missing)
  const asked = []
  return {
    asked,
    items,
    async list(collection, { prefix, cursor = 0 }) {
      expect(collection).toBe('terrain')
      asked.push(prefix)
      const found = items.filter((i) => i.key.startsWith(prefix)),
        end = +cursor + 2
      return { items: found.slice(cursor, end), cursor: end < found.length ? String(end) : undefined }
    },
  }
}
test('an artifact build loads the same mountain with its large grids from the store', async () => {
  const list = await open(artifact)
  for (const slug of slugs) {
    const docs = documents()
    same(await loadPack(await list[slug](docs)), await original(slug))
    expect(docs.asked.length).toBeGreaterThan(0)
    expect(docs.asked.every((prefix) => prefix.startsWith(slug + '-'))).toBe(true)
  }
})
test('a build can hold part of the mountains', async () => {
  const list = await open(await bundle('part', { only: ['whiteface'] }))
  expect(Object.keys(list)).toEqual(['whiteface'])
  await expect(bundle('typo', { only: ['whitefaec'] })).rejects.toThrow(/whitefaec/)
}, 60000)
test('an artifact build without a place for its grids stops', async () => {
  await expect(bundle('nowhere', { artifact: true })).rejects.toThrow(/TERRAIN_STORE/)
})
test('store items respect the size limit, and an incomplete store fails instead of drawing', async () => {
  const { items } = documents()
  for (const { data } of items) expect(JSON.stringify(data).length).toBeLessThan(100_000)
  const list = await open(artifact)
  await expect(list.whiteface(documents({ missing: items.at(-1).key }))).rejects.toThrow(/terrain/i)
})

test('the size of each download is known before it starts', async () => {
  const outDir = join(root, 'sizes'),
    entry = join(root, 'sizes.js')
  writeFileSync(entry, 'export { default } from "virtual:pack-sizes"')
  await build({
    root,
    configFile: false,
    logLevel: 'error',
    plugins: [packs({ mountains: join(root, 'mountains') })],
    build: { outDir, lib: { entry, formats: ['es'], fileName: 'entry' } },
  })
  const sizes = await open(outDir)
  expect(Object.keys(sizes).sort()).toEqual([...slugs].sort())
  for (const slug of slugs) {
    const folder = join(root, 'mountains', slug, 'pack')
    const all = readdirSync(folder).reduce((sum, file) => sum + readFileSync(join(folder, file)).length, 0)
    expect(sizes[slug]).toBe(all)
  }
})

test('streamed ground is published beside the map, and a change to it gives the map a new address', async () => {
  const own = mkdtempSync(join(tmpdir(), 'detail-'))
  const folder = join(own, 'mountains/testberg/pack')
  const publish = async (name) => {
    const outDir = join(own, name)
    await build({
      root: own,
      configFile: false,
      logLevel: 'error',
      base: './',
      plugins: [packs({ mountains: join(own, 'mountains') })],
      build: { outDir, lib: { entry: join(own, 'entry.js'), formats: ['es'], fileName: 'entry' } },
    })
    return [outDir, await (await open(outDir)).testberg()]
  }
  try {
    writeFileSync(join(own, 'entry.js'), 'export { default } from "virtual:packs"')
    const raw = detailed(['3-3'])
    writePack(folder, raw)
    const [outDir, url] = await publish('first')
    expect(readFileSync(join(outDir, url, 'detail/3-3.bin')).equals(Buffer.from(raw.tiles['3-3']))).toBe(true)
    writeFileSync(join(folder, 'detail/3-3.bin'), raw.grids.dem)
    expect((await publish('second'))[1]).not.toBe(url)
  } finally {
    rmSync(own, { recursive: true, force: true })
  }
}, 60000)
test('the development server answers with streamed ground, and says when a tile is missing', async () => {
  const own = mkdtempSync(join(tmpdir(), 'detail-'))
  mkdirSync(join(own, 'web'))
  writeFileSync(join(own, 'web/index.html'), '<p>The page</p>')
  writePack(join(own, 'mountains/testberg/pack'), detailed(['3-3']))
  const server = await createServer({
    // Like the website, whose page lies beside the mountains and not above them.
    root: join(own, 'web'),
    configFile: false,
    logLevel: 'error',
    plugins: [packs({ mountains: join(own, 'mountains') })],
    server: { port: 0, host: '127.0.0.1' },
  })
  try {
    await server.listen()
    const at = `http://127.0.0.1:${server.httpServer.address().port}/mountains/testberg/pack/`
    const found = await fetch(at + 'detail/3-3.bin')
    expect(found.headers.get('content-type')).toBe('application/octet-stream')
    expect((await found.arrayBuffer()).byteLength).toBeGreaterThan(1000)
    expect((await fetch(at + 'detail/9-9.bin')).status).toBe(404)
  } finally {
    await server.close()
    rmSync(own, { recursive: true, force: true })
  }
}, 60000)
test('a sandboxed preview leaves streamed ground out', async () => {
  const own = mkdtempSync(join(tmpdir(), 'detail-'))
  try {
    writeFileSync(join(own, 'entry.js'), 'export { default } from "virtual:packs"')
    writePack(join(own, 'mountains/testberg/pack'), detailed(['3-3']))
    const outDir = join(own, 'out')
    await build({
      root: own,
      configFile: false,
      logLevel: 'error',
      base: './',
      plugins: [packs({ mountains: join(own, 'mountains'), artifact: true, store: join(own, 'store') })],
      build: { outDir, lib: { entry: join(own, 'entry.js'), formats: ['es'], fileName: 'entry' } },
    })
    const items = readdirSync(join(own, 'store')).map((f) => ({
      key: f.slice(0, -5),
      data: JSON.parse(readFileSync(join(own, 'store', f), 'utf8')),
    }))
    const raw = await (await open(outDir)).testberg({
      list: async (_, { prefix }) => ({ items: items.filter((i) => i.key.startsWith(prefix)) }),
    })
    expect(raw.tiles).toBeUndefined()
    expect((await loadPack(raw)).detail).toBeNull()
  } finally {
    rmSync(own, { recursive: true, force: true })
  }
}, 60000)
