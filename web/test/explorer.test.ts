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
