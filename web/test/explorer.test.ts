import { inflateSync } from 'node:zlib'
import { expect, test } from 'vitest'
import { cluster, distance, selectMountains } from '../src/explorer'
import { MountainRegistry, loadMountainPack } from '../src/registry'

test('a tight group breaks into pairs then single mountains as scale increases', () => {
  const points = [0, 3, 18, 21].map((x, i) => ({ x, y: 0, slug: String(i) }))
  const sizes = (zoom: number) =>
    cluster(
      points.map((p) => ({ ...p, x: p.x * zoom })),
      44,
    ).map((group) => group.members.length)
  expect(sizes(1)).toEqual([4])
  expect(sizes(4)).toEqual([2, 2])
  expect(sizes(16)).toEqual([1, 1, 1, 1])
})
test('distances use miles along a great circle', () => {
  expect(distance([0, 0], [0, 1])).toBeCloseTo(69.09, 1)
})
test('table combines status, region and text and sorts numbers', () => {
  const filtered = selectMountains(
    MountainRegistry.map((m) => ({ ...m, status: 'queued' })),
    { q: '  MOUnt ', region: 'VT', status: 'queued', sort: 'vertical', descending: true },
  )
  expect(filtered.length).toBeGreaterThan(0)
  expect(
    filtered.every(
      (m) => m.name.toLowerCase().includes('mount') && m.region === 'VT' && m.status === 'queued',
    ),
  ).toBe(true)
  const counts = selectMountains(MountainRegistry, { sort: 'trails', descending: true }).map((m) => m.trails)
  expect(counts).toEqual([...counts].sort((a, b) => b - a))
})
test('available packs can be loaded and missing or unknown packs fail clearly', async () => {
  expect(MountainRegistry.find((m) => m.slug === 'killington')?.status).toBe('live')
  await expect(loadMountainPack('killington')).resolves.toBeTruthy()
  await expect(loadMountainPack('unknown')).rejects.toThrow(/unavailable/i)
})

test.each(['sugarbush', 'mad-river-glen'])(
  'the %s pack has usable elevation and named lifts',
  async (slug) => {
    const pack = await loadMountainPack(slug)
    expect(pack.osm.lifts.some((lift: { name: string }) => lift.name.length > 0)).toBe(true)
    const elevations = inflateSync(Buffer.from(pack.field.h, 'base64'))
    expect(elevations.byteLength).toBe(1201 * 1201 * 2)
    expect(elevations.readUInt16LE(0)).not.toBe(elevations.readUInt16LE(1201 * 600 * 2))
  },
)

const ready =
  'killington pico okemo sugarbush mad-river-glen stratton bromley magic-mountain bolton-valley stowe smugglers-notch jay-peak cannon loon mount-snow whiteface sugarloaf waterville-valley bretton-woods sunday-river'.split(
    ' ',
  )

test('the live filter returns all four states and leaves unfinished mountains in the directory', () => {
  const live = selectMountains(MountainRegistry, { status: 'live' })
  expect(live.map((m) => m.slug).sort()).toEqual([...ready].sort())
  for (const status of ['queued', 'planned'])
    expect(selectMountains(MountainRegistry, { status }).length).toBeGreaterThan(0)
})

test.each(ready)('%s supplies decodable terrain, visible trails and lift lines', async (slug) => {
  const pack = await loadMountainPack(slug)
  for (const [key, bytes] of Object.entries({
    h: 1201 ** 2 * 2,
    far: 321 ** 2 * 2,
    flags: 1201 ** 2,
    slope: 1201 ** 2,
  })) {
    const data = inflateSync(Buffer.from(pack.field[key], 'base64'))
    expect(data.length).toBe(bytes)
    if (key === 'h') expect(data.some((v, i) => v !== data[i % 2])).toBe(true)
  }
  expect(pack.osm.lifts.some((l: any) => l.name && l.p.length > 1)).toBe(true)
  expect(pack.osm.trails.some((t: any) => t.p.length > 1)).toBe(true)
  if (slug === 'bolton-valley') expect(pack.osm.trails.filter((t: any) => t.lit)).toHaveLength(5)
})
test.each([
  ['pico', 'Pico Base Lodge'],
  ['okemo', 'Jackson Gore Inn'],
])('the explorer opens %s with its own lodge details and notices', async (slug, lodge) => {
  const pack = await loadMountainPack(slug)
  expect(pack.entry.status).toBe('live')
  expect(pack.scene.guide[lodge][0]).toBe(lodge)
  expect(pack.notes.some((n: { targetId: string }) => n.targetId === lodge)).toBe(true)
})
test.each([
  ['stratton', 'stratton', 'Summit Gondola'],
  ['bromley', 'bromley', 'Sun Mountain Express'],
  ['magic-mountain', 'magic', 'Black Line Quad'],
])('the %s catalog link opens its Southern Vermont terrain', async (slug, id, lift) => {
  const pack = await loadMountainPack(slug)
  expect(pack.entry.glades).toBe(true)
  expect(pack.mountain.id).toBe(id)
  expect(pack.osm.lifts.some((l: { name: string }) => l.name === lift)).toBe(true)
  expect(pack.scene.credits).toContain('NWS Albany')
  expect(pack.scene.labels.some((l: { base: boolean }) => l.base)).toBe(true)
})
test.each([
  ['mount-snow', 'Bluebird Express #17', 'ALY'],
  ['whiteface', 'Cloudsplitter Gondola', 'BTV'],
  ['sugarloaf', 'Bateau T-Bar', 'GYX'],
])('opens %s with its local credits and lift line', async (slug, lift, office) => {
  const pack = await loadMountainPack(slug)
  expect(pack.scene.credits).toContain('NWS ' + office)
  expect(pack.osm.lifts.some((l: { name: string }) => l.name === lift)).toBe(true)
  expect(pack.scene.labels.some((l: { base: boolean }) => l.base)).toBe(true)
})
