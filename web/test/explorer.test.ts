import { afterEach, expect, test, vi } from 'vitest'
import { cluster, distance, selectMountains } from '../src/explorer'
import { MountainRegistry, findMountain, regions } from '../src/registry'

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
test('the closest pins merge first, and the first of two equal pairs wins', () => {
  const merged = (...points: number[][]) =>
    cluster(
      points.map(([x, y], id) => ({ x, y, id })),
      44,
    ).map((g) => g.members.map((m) => m.id).sort())
  expect(merged([0, 0], [40, 0], [70, 0])).toEqual([[0], [1, 2]])
  expect(merged([30, 10], [0, 0], [0, 20], [60, 10])).toEqual([[0, 1, 2], [3]])
})
test('at every scale the pins have room, and none gets lost', () => {
  const points = MountainRegistry.map((m) => ({ x: m.center[0], y: m.center[1], slug: m.slug }))
  for (const zoom of [5, 20, 100, 500]) {
    const groups = cluster(
      points.map((p) => ({ ...p, x: p.x * zoom, y: p.y * zoom })),
      44,
    )
    expect(groups.flatMap((g) => g.members.map((m) => m.slug)).sort()).toEqual(points.map((p) => p.slug).sort())
    for (const [i, a] of groups.entries())
      for (const b of groups.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(44)
  }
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
  expect(filtered.map((m) => m.slug)).toEqual([
    'mount-snow',
    'magic-mountain',
    'the-hermitage-club-at-haystack-mountain',
  ])
  const counts = selectMountains(MountainRegistry, { sort: 'trails', descending: true }).map((m) => m.trails)
  expect(counts).toEqual([...counts].sort((a, b) => b - a))
})

const byRegion = {
  Vermont:
    'bolton-valley bromley burke jay-peak killington mad-river-glen magic-mountain middlebury-snow-bowl mount-snow okemo pico saskadena-six ski-quechee smugglers-notch stowe stratton sugarbush the-hermitage-club-at-haystack-mountain',
  'New Hampshire':
    'attitash black-mountain bretton-woods cannon cranmore crotched-mountain dartmouth-skiway gunstock king-pine loon mount-sunapee pats-peak ragged-mountain tenney waterville-valley whaleback-mountain wildcat',
  Maine:
    'big-moose-mountain big-rock-mountain black-mountain-of-maine camden-snow-bowl mount-abram pleasant-mountain saddleback sugarloaf sunday-river',
  'New York':
    'belleayre bristol-mountain catamount gore greek-peak holiday-valley holimont hunt-hollow-ski-club hunter-mountain kissing-bridge labrador-mountain oak-mountain plattekill royal-mountain song swain-ski-snowboard titus-mountain west-mountain whiteface windham-mountain',
  Massachusetts: 'berkshire-east bousquet-mountain jiminy-peak ski-butternut wachusett-mountain',
  Connecticut: 'mohawk-mountain ski-sundown',
  'New Jersey': 'mountain-creek',
  Pennsylvania:
    'big-bear blue blue-knob camelback elk-mountain jack-frost laurel-mountain liberty montage-mountain roundtop seven-springs shawnee-mountain whitetail',
  Maryland: 'wisp',
  'West Virginia': 'canaan-valley snowshoe-mountain timberline-mountain',
  Virginia: 'massanutten the-homestead wintergreen',
  'North Carolina': 'beech cataloochee hatley-pointe sugar',
  Tennessee: 'ober-mountain',
  Québec:
    'bromont camp-fortune centre-de-ski-le-relais centre-de-ski-mont-belu le-massif le-valinouet mont-adstock mont-blanc mont-castor mont-grand-fonds mont-habitant mont-lac-vert mont-orford mont-orignal mont-sainte-anne mont-ste-marie mont-sutton mont-tremblant owls-head parc-du-mont-comi parc-du-mont-saint-mathieu pin-rouge ski-chantecler ski-garceau ski-la-reserve ski-mont-gabriel ski-morin-heights sommet-edelweiss sommet-olympia sommet-saint-sauveur station-de-ski-mont-edouard station-de-ski-mont-miller station-du-mont-gleason station-touristique-du-massif-du-sud station-touristique-stoneham station-touristique-val-saint-come val-direne val-neigette',
  Ontario:
    'alpine-ski-club antoine-mountain blue-mountain calabogie-peaks craigleith-ski-club georgian-peaks-club osler-bluff-ski-club',
  'New Brunswick': 'crabbe-mountain mont-farlagne poley-mountain',
  'Nova Scotia': 'cape-smokey martock ski-wentworth',
  'Newfoundland and Labrador': 'marble-mountain',
}
test('eighteen regions hold all 149 live maps between them', () => {
  expect(Object.values(regions)).toEqual(Object.keys(byRegion))
  for (const [code, name] of Object.entries(regions)) {
    const live = selectMountains(MountainRegistry, { region: code, status: 'live' })
    expect(live.map((m) => m.slug).sort()).toEqual(byRegion[name as keyof typeof byRegion].split(' '))
  }
  const listed = Object.values(byRegion).flatMap((slugs) => slugs.split(' '))
  expect(listed).toHaveLength(149)
  expect(selectMountains(MountainRegistry, { status: 'live' })).toHaveLength(149)
})
test('the table finds a mountain by its state or province, with or without accents', () => {
  const found = (q: string) => selectMountains(MountainRegistry, { q, status: 'live' }).map((m) => m.slug)
  expect(found('west virginia')).toHaveLength(3)
  expect(found('quebec')).toHaveLength(38)
  expect(found('Ontario')).toHaveLength(7)
  expect(found('newfoundland')).toEqual(['marble-mountain'])
  expect(found('tennessee')).toEqual(['ober-mountain'])
  expect(found('val saint-come')).toEqual(['station-touristique-val-saint-come'])
})
test('mountains without a map stay in the directory, in every state', () => {
  const planned = MountainRegistry.filter((m) => m.status !== 'live')
  expect(planned.length).toBeGreaterThan(0)
  for (const m of MountainRegistry) expect(m.area).toMatch(/^[A-ZÉ][\p{L} ]{3,}$/u)
  expect(planned.map((m) => m.area)).toContain('Rhode Island')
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
afterEach(() => {
  vi.doUnmock('virtual:packs')
  vi.unstubAllEnvs()
  vi.resetModules()
})
test('a preview that holds some of the maps says where the others open', async () => {
  vi.resetModules()
  vi.doMock('virtual:packs', () => ({ default: { killington: () => '/killington/' } }))
  vi.stubEnv('VITE_PREVIEWS', JSON.stringify({ sugar: 'https://example.org/south' }))
  const preview = await import('../src/registry')
  const [killington, sugar, stowe] = ['killington', 'sugar', 'stowe'].map((s) => preview.findMountain(s)!)
  expect(killington.status).toBe('live')
  expect(killington.opens).toBeUndefined()
  expect(sugar).toMatchObject({ status: 'live', opens: 'https://example.org/south' })
  expect(stowe.status).toBe('planned')
})
