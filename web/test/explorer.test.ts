import { expect, test } from 'vitest'
import { cluster, distance, selectMountains } from '../src/explorer'
import { MountainRegistry, areaName, findMountain, regions } from '../src/registry'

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
  const rows = MountainRegistry.map((m) => (m.slug === 'burke' ? { ...m, status: 'queued' } : m))
  const filtered = selectMountains(rows, {
    q: '  MOUnt ',
    region: 'VT',
    status: 'live',
    sort: 'vertical',
    descending: true,
  })
  expect(filtered.map((m) => m.slug)).toEqual(['mount-snow', 'magic-mountain'])
  const counts = selectMountains(MountainRegistry, { sort: 'trails', descending: true }).map((m) => m.trails)
  expect(counts).toEqual([...counts].sort((a, b) => b - a))
})

const byRegion = {
  Vermont:
    'bolton-valley bromley burke jay-peak killington mad-river-glen magic-mountain middlebury-snow-bowl mount-snow okemo pico saskadena-six smugglers-notch stowe stratton sugarbush',
  'New Hampshire':
    'attitash bretton-woods cannon cranmore dartmouth-skiway gunstock loon mount-sunapee ragged-mountain waterville-valley wildcat',
  Maine: 'saddleback sugarloaf sunday-river',
  'New York': 'belleayre gore hunter-mountain whiteface windham-mountain',
  Massachusetts: 'berkshire-east jiminy-peak wachusett-mountain',
  Québec: 'le-massif mont-sainte-anne mont-tremblant',
}
test('six regions hold every live map between them', () => {
  expect(Object.values(regions)).toEqual(Object.keys(byRegion))
  for (const [code, name] of Object.entries(regions)) {
    const live = selectMountains(MountainRegistry, { region: code, status: 'live' })
    expect(live.map((m) => m.slug).sort()).toEqual(byRegion[name as keyof typeof byRegion].split(' '))
  }
  const listed = Object.values(byRegion).flatMap((slugs) => slugs.split(' '))
  expect(selectMountains(MountainRegistry, { status: 'live' })).toHaveLength(listed.length)
})
test('mountains without a map stay in the directory, in every state', () => {
  const planned = MountainRegistry.filter((m) => m.status !== 'live')
  expect(planned.length).toBeGreaterThan(0)
  for (const m of MountainRegistry) expect(areaName(m)).toMatch(/^[A-ZÉ][\p{L} ]{3,}$/u)
  expect(planned.map(areaName)).toContain('Connecticut')
})
test.each([
  ['burke-mountain', 'burke'],
  ['hunter', 'hunter-mountain'],
  ['hunter-mountain', 'hunter-mountain'],
  ['gore-mountain', 'gore'],
  ['saddleback-mountain', 'saddleback'],
  ['magic', 'magic-mountain'],
  ['burke', 'burke'],
  ['stowe', 'stowe'],
])('/m/%s finds %s', (address, slug) => {
  expect(findMountain(address)?.slug).toBe(slug)
})
test('an unknown address finds nothing', () => {
  expect(findMountain('constructor')).toBeUndefined()
  expect(findMountain('')).toBeUndefined()
})
