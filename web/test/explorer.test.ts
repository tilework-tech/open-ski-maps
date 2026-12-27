import { afterEach, expect, test, vi } from 'vitest'
import { cluster, selectMountains } from '../src/explorer'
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
test('without a chosen column the table lists mountains by name, whatever their order in the catalog', () => {
  const names = (rows: typeof MountainRegistry) => selectMountains(rows, {}).map((m) => m.name)
  const listed = names(MountainRegistry)
  expect(listed).toHaveLength(MountainRegistry.length)
  expect(listed).toEqual([...listed].sort((a, b) => a.localeCompare(b)))
  expect(names([...MountainRegistry].reverse())).toEqual(listed)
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
    'ascutney-outdoors bolton-valley bromley burke jay-peak killington lyndon-outing-club mad-river-glen magic-mountain middlebury-snow-bowl mount-snow northeast-slopes okemo pico saskadena-six ski-quechee smugglers-notch stowe stratton sugarbush the-hermitage-club-at-haystack-mountain',
  'New Hampshire':
    'attitash black-mountain bretton-woods cannon cranmore crotched-mountain dartmouth-skiway granite-gorge gunstock king-pine loon mount-sunapee pats-peak ragged-mountain tenney waterville-valley whaleback-mountain wildcat',
  Maine:
    'big-moose-mountain big-rock-mountain black-mountain-of-maine camden-snow-bowl lonesome-pine-trails lost-valley mount-abram pleasant-mountain saddleback sugarloaf sunday-river titcomb-mountain',
  'New York':
    'belleayre bristol-mountain buffalo-ski-club catamount cazenovia-ski-club gore greek-peak holiday-mountain holiday-valley holimont hunt-hollow-ski-club hunter-mountain kissing-bridge labrador-mountain mccauley-mountain oak-mountain peekn-peak plattekill royal-mountain snow-ridge song swain-ski-snowboard thunder-ridge titus-mountain west-mountain whiteface willard-mountain windham-mountain woods-valley',
  Massachusetts: 'berkshire-east blue-hills bousquet-mountain jiminy-peak nashoba-valley otis-ridge ski-butternut wachusett-mountain',
  Connecticut: 'mohawk-mountain mount-southington powder-ridge ski-sundown',
  'Rhode Island': 'yawgoo-valley',
  'New Jersey': 'mountain-creek',
  Pennsylvania:
    'bear-creek-mountain-resort-ski-slopes big-bear big-boulder-ski-resort-area blue blue-knob camelback elk-mountain hidden-valley jack-frost laurel-mountain liberty montage-mountain mount-pleasant-of-edinboro roundtop seven-springs shawnee-mountain ski-sawmill-family tussey-mountain whitetail',
  Maryland: 'wisp',
  'West Virginia': 'canaan-valley snowshoe-mountain timberline-mountain winterplace',
  Virginia: 'bryce massanutten the-homestead wintergreen',
  'North Carolina': 'beech cataloochee hatley-pointe sugar',
  Tennessee: 'ober-mountain',
  Québec:
    'belle-neige bromont camp-fortune centre-de-ski-le-relais centre-de-ski-mont-bechervaise centre-de-ski-mont-belu centre-vorlage gallix le-massif le-valinouet mont-adstock mont-blanc mont-cascades-ski mont-castor mont-grand-fonds mont-habitant mont-kanasuta mont-lac-vert mont-orford mont-orignal mont-rigaud mont-sainte-anne mont-ste-marie mont-sutton mont-ti-basse mont-tremblant mont-video owls-head parc-du-mont-comi parc-du-mont-saint-mathieu pin-rouge ski-chantecler ski-garceau ski-la-reserve ski-la-tuque ski-mont-gabriel ski-montcalm ski-morin-heights ski-saint-bruno sommet-edelweiss sommet-olympia sommet-saint-sauveur station-de-ski-mont-edouard station-de-ski-mont-miller station-du-mont-gleason station-petit-chic-chocs station-touristique-du-massif-du-sud station-touristique-stoneham station-touristique-val-saint-come val-direne val-neigette vallee-bleue',
  Ontario:
    'alpine-ski-club antoine-mountain beaver-valley blue-mountain brimacombe calabogie-peaks craigleith-ski-club devils-glen-country-club georgian-peaks-club hidden-valley-highlands horseshoe-valley kamiskotia mansfield-ski-club mount-st-louis-moonstone osler-bluff-ski-club searchmont-resort snow-valley the-heights-ski-country-club',
  'New Brunswick': 'crabbe-mountain mont-farlagne poley-mountain sugarloaf-provincial-park',
  'Nova Scotia': 'ben-eoin cape-smokey martock ski-wentworth',
  'Prince Edward Island': 'mark-arendz-provincial-ski-park-at-brookvale',
  'Newfoundland and Labrador': 'marble-mountain smokey-mountain-ski-club white-hills',
}
test('twenty regions hold all 209 live maps between them', () => {
  expect(Object.values(regions)).toEqual(Object.keys(byRegion))
  for (const [code, name] of Object.entries(regions)) {
    const live = selectMountains(MountainRegistry, { region: code, status: 'live' })
    expect(live.map((m) => m.slug).sort()).toEqual(byRegion[name as keyof typeof byRegion].split(' '))
  }
  const listed = Object.values(byRegion).flatMap((slugs) => slugs.split(' '))
  expect(listed).toHaveLength(209)
  expect(selectMountains(MountainRegistry, { status: 'live' })).toHaveLength(209)
})
test('the table finds a mountain by its state or province, with or without accents', () => {
  const found = (q: string) => selectMountains(MountainRegistry, { q, status: 'live' }).map((m) => m.slug)
  expect(found('west virginia')).toHaveLength(4)
  expect(found('quebec')).toHaveLength(52)
  expect(found('Ontario')).toHaveLength(18)
  expect(found('newfoundland').sort()).toEqual(['marble-mountain', 'smokey-mountain-ski-club', 'white-hills'])
  expect(found('rhode island')).toEqual(['yawgoo-valley'])
  expect(found('Prince Edward')).toEqual(['mark-arendz-provincial-ski-park-at-brookvale'])
  expect(found('tennessee')).toEqual(['ober-mountain'])
  expect(found('val saint-come')).toEqual(['station-touristique-val-saint-come'])
})
test('mountains without a map stay in the directory', () => {
  const planned = MountainRegistry.filter((m) => m.status !== 'live')
  expect(planned.length).toBeGreaterThan(0)
  for (const m of MountainRegistry) expect(m.area).toMatch(/^[A-ZÉ][\p{L} ]{3,}$/u)
  expect(planned.map((m) => m.slug)).toContain('cochrans')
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
