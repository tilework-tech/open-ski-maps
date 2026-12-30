import { OPTED_OUT } from '../pipeline/live/ops/opt-out.mjs'
import { sources } from '../pipeline/live/ops/sources.mjs'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { writePack } from '../pipeline/lib/files.mjs'
import { resort } from '../test/fixtures/resort.mjs'

// `npm run import:pack` on a pack that was built somewhere else.
let root, source
const entry = {
  slug: 'mount-test',
  aliases: ['testberg'],
  name: 'Mount Test',
  state: 'QC',
  region: 'QC',
  center: [-73, 46],
  status: 'planned',
  vertical: 1000,
  trails: 9,
  lifts: 9,
  glades: true,
  night: false,
  source: 'https://example.org',
}
const run = (...args) =>
  execFileSync(process.execPath, [new URL('./import-pack.mjs', import.meta.url).pathname, ...args], {
    encoding: 'utf8',
    stdio: 'pipe',
    env: { ...process.env, MOUNTAINS: join(root, 'mountains') },
  })
const read = (file) => JSON.parse(readFileSync(join(root, 'mountains', file), 'utf8'))

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'import-'))
  source = join(root, 'wave/testberg/pack')
  mkdirSync(join(root, 'mountains'))
  writeFileSync(join(root, 'mountains/index.json'), JSON.stringify([entry]))
  writePack(source, resort())
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

test('an imported pack goes live under its catalog address, with counts from the map', () => {
  run(source)
  const mountain = read('mount-test/pack/mountain.json')
  expect(mountain.slug).toBe('mount-test')
  expect(mountain.id).toBe('testberg-xx')
  expect(read('index.json')[0]).toMatchObject({ status: 'live', trails: 6, lifts: 7, night: true, vertical: 1000 })
})
test('outlines exported as named boundaries become areas under their own name', () => {
  const raw = resort()
  const ring = [[-900, -900], [-600, -900], [-600, -600], [-900, -900]]
  raw.trails.features.push({ id: 'w', name: 'The Woods · Glade boundary', difficulty: 'expert', glade: true, path: ring })
  writePack(source, raw)
  writeFileSync(
    join(source, 'piste-areas.json'),
    JSON.stringify({ features: [{ id: 'w', name: 'The Woods', area: true, glade: true, p: ring }] }),
  )
  run(source)
  const woods = read('mount-test/pack/trails.json').features.find((t) => t.id === 'w')
  expect(woods).toMatchObject({ name: 'The Woods', area: true, difficulty: 'expert' })
  expect(existsSync(join(root, 'mountains/mount-test/pack/piste-areas.json'))).toBe(false)
})
test('an existing pack is kept unless replacing it was asked for', () => {
  run(source)
  const next = resort()
  next.mountain.name = 'Renamed'
  writePack(source, next)
  const name = () => read('mount-test/pack/mountain.json').name
  expect(() => run(source)).toThrow(/--replace/)
  expect(name()).toBe('Testberg')
  run('--replace', source)
  expect(name()).toBe('Renamed')
})
test('a pack that is not in the catalog, or not valid, changes nothing', () => {
  const stranger = join(root, 'wave/stranger')
  cpSync(source, stranger, { recursive: true })
  const mountain = JSON.parse(readFileSync(join(stranger, 'mountain.json')))
  writeFileSync(join(stranger, 'mountain.json'), JSON.stringify({ ...mountain, slug: 'stranger' }))
  expect(() => run(stranger)).toThrow(/index\.json/)
  writeFileSync(join(source, 'lifts.json'), '{"license":"x","features":[{}]}')
  expect(() => run(source)).toThrow(/must have required property 'archetype'/)
  for (const slug of ['mount-test', 'stranger']) expect(existsSync(join(root, 'mountains', slug))).toBe(false)
  expect(read('index.json')[0].status).toBe('planned')
})
test('a built mountain in an unlisted state is reported, not dropped', async () => {
  const { register } = await import('../pipeline/lib/catalog.mjs')
  const pack = resort()
  expect(() => register(join(root, 'mountains/index.json'), 'far-away', pack)).toThrow(/Imaginary.*index\.json/)
})
test.each([
  ['New Jersey', 'NJ'],
  ['Pennsylvania', 'PA'],
  ['West Virginia', 'WV'],
  ['Virginia', 'VA'],
  ['North Carolina', 'NC'],
  ['Ontario', 'ON'],
  ['Maryland', 'MD'],
  ['Tennessee', 'TN'],
  ['Colorado', 'CO'],
  ['Utah', 'UT'],
  ['Wyoming', 'WY'],
  ['New Brunswick', 'NB'],
  ['Nova Scotia', 'NS'],
  ['Newfoundland and Labrador', 'NL'],
  ['Alaska', 'AK'],
  ['British Columbia', 'BC'],
  // On the state line. The first state holds the base.
  ['New York / Massachusetts', 'NY'],
])('a new mountain in %s joins region %s', async (state, region) => {
  const { register } = await import('../pipeline/lib/catalog.mjs')
  const pack = resort()
  Object.assign(pack.mountain, { slug: 'new-hill', state })
  register(join(root, 'mountains/index.json'), 'new-hill', pack)
  expect(read('index.json')[1]).toMatchObject({ state: region, region })
})
test('a built mountain says whether its resort has a live report', async () => {
  const { register } = await import('../pipeline/lib/catalog.mjs')
  const index = join(root, 'mountains/index.json')
  const { slug: wired } = sources.find((s) => !OPTED_OUT.has(s.slug))
  for (const slug of ['new-hill', wired]) {
    const pack = resort()
    Object.assign(pack.mountain, { slug, state: 'Vermont' })
    register(index, slug, pack)
  }
  expect(read('index.json').slice(1).map((m) => [m.slug, m.liveOps])).toEqual([
    ['new-hill', false],
    [wired, true],
  ])
})
test('a newly built mountain that nobody listed appears in the catalog by itself', async () => {
  const { register } = await import('../pipeline/lib/catalog.mjs')
  const index = join(root, 'mountains/index.json')
  const pack = resort()
  Object.assign(pack.mountain, { slug: 'new-hill', name: 'New Hill', state: 'Vermont', center: [44.1, -72.5] })
  register(index, 'new-hill', pack)
  const [first, added] = read('index.json')
  expect(first).toEqual(entry)
  expect(added).toMatchObject({
    slug: 'new-hill',
    region: 'VT',
    center: [-72.5, 44.1],
    status: 'live',
    trails: 6,
    vertical: 1214,
  })
})
