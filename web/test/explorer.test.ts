import { readFileSync } from 'node:fs'
import { afterEach, expect, test, vi } from 'vitest'
import { cluster, findMountains, selectMountains } from '../src/explorer'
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
test('table combines live maps, region and text and sorts numbers', () => {
  const rows = MountainRegistry.map((m) => (m.slug === 'burke' ? { ...m, status: 'queued' } : m))
  const filtered = selectMountains(rows, {
    q: '  MOUnt ',
    region: 'VT',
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
    'ascutney-outdoors bolton-valley brattleboro-ski-hill bromley burke cochrans jay-peak killington lyndon-outing-club mad-river-glen magic-mountain middlebury-snow-bowl mount-snow northeast-slopes okemo pico saskadena-six ski-quechee smugglers-notch stowe stratton sugarbush the-hermitage-club-at-haystack-mountain',
  'New Hampshire':
    'abenaki arrowhead-recreation-area attitash black-mountain bretton-woods campton-mountain cannon cranmore crotched-mountain dartmouth-skiway granite-gorge gunstock kanc-recreation-area king-pine loon mcintyre mount-sunapee pats-peak proctor ragged-mountain red-hill-outing-club storrs-hill tenney veterans-memorial waterville-valley whaleback-mountain wildcat',
  Maine:
    'baker-mountain big-moose-mountain big-rock-mountain black-mountain-of-maine camden-snow-bowl hermon-mountain lonesome-pine-trails lost-valley mount-abram mount-jefferson pinnacle-ski-club pleasant-mountain powderhouse-hill quarry-road-trails saddleback spruce-mountain-ski-slope sugarloaf sunday-river titcomb-mountain',
  'New York':
    'beartown belleayre brantling-ski-slopes bristol-mountain buffalo-ski-club catamount cazenovia-ski-club double-h-ranch dry-hill gore greek-peak holiday-mountain holiday-valley holimont hunt-hollow-ski-club hunter-mountain kissing-bridge labrador-mountain maple-ski-ridge mccauley-mountain mount-peter mount-pisgah newcomb-ski-slope oak-mountain peekn-peak plattekill royal-mountain skaneateles-ski-club snow-ridge song swain-ski-snowboard thunder-ridge titus-mountain val-bialas victor-constant villa-roma west-mountain whiteface willard-mountain windham-mountain woods-valley',
  Massachusetts: 'berkshire-east blue-hills bousquet-mountain jiminy-peak mount-greylock-ski-club nashoba-valley otis-ridge ski-bradford ski-butternut ski-ward wachusett-mountain',
  Connecticut: 'mohawk-mountain mount-southington powder-ridge ski-sundown',
  'Rhode Island': 'yawgoo-valley',
  'New Jersey': 'campgaw-mountain mountain-creek',
  Pennsylvania:
    'bear-creek-mountain-resort-ski-slopes big-bear big-boulder-ski-resort-area blue blue-knob boyce-park camelback eagle-rock elk-mountain hidden-valley jack-frost laurel-mountain liberty montage-mountain mount-pleasant-of-edinboro mystic-mountain pocono-ranch-lands roundtop saw-creek-estates seven-springs shawnee-mountain ski-sawmill-family spring-mountain the-hideout tussey-mountain whitetail',
  Ohio: 'alpine-valley-oh boston-mills brandywine mad-river-mountain snow-trails',
  Maryland: 'wisp',
  'West Virginia': 'canaan-valley oglebay snowshoe-mountain timberline-mountain winterplace',
  Virginia: 'bryce massanutten the-homestead wintergreen',
  'North Carolina': 'appalachian-mountain beech cataloochee hatley-pointe sapphire-valley sugar',
  Tennessee: 'ober-mountain',
  Indiana: 'paoli-peaks perfect-north',
  Illinois: 'chestnut-mountain villa-olivia',
  Michigan: 'alpine-valley-mi big-powderhorn-mountain bittersweet black-river-basin boyne-mountain caberfae-peaks cannonsburg crystal-mountain-mi jackson-creek-summit marquette-mountain missaukee-mountain mont-ripley mount-bohemia mount-zion mt-brighton mt-holly norway-mountain nubs-nob otsego-club pine-knob pine-mountain porcupine-mountains schuss-mountain ski-brule snow-snake swiss-valley the-highlands the-homestead-mi timber-ridge treetops',
  Wisconsin: 'alpine-valley-wi ausblick blackhawk-ski-club bruce-mound camp-10 cascade-mountain christie-mountain christmas-mountain crystal-ridge devils-head grand-geneva granite-peak heiliger-huegel little-switzerland mont-du-lac mt-la-crosse nordic-mountain sunburst trollhaugen tyrol-basin whitecap-mountain wilmot-mountain',
  Minnesota: 'afton-alps andes-tower-hills buck-hill buena-vista chester-bowl coffee-mill detroit-mountain giants-ridge hyland-hills lutsen-mountains mount-itasca mount-kato mount-ski-gull powder-ridge-mn spirit-mountain steeplechase welch-village wild-mountain',
  Iowa: 'crescent-hill seven-oaks sundown-mountain',
  Missouri: 'hidden-valley-mo snow-creek',
  'North Dakota': 'bottineau-winter-park frost-fire huff-hills thrill-hills',
  'South Dakota': 'great-bear terry-peak',
  Colorado: 'arapahoe-basin aspen-highlands aspen-mountain aspen-snowmass beaver-creek breckenridge buttermilk copper-mountain crested-butte cuchara-mountain-park echo-mountain eldora granby-ranch howelsen-hill kendall-mountain keystone loveland-basin monarch-mountain powderhorn purgatory silverton-mountain ski-cooper steamboat sunlight-mountain telluride vail winter-park wolf-creek',
  Utah: 'alta beaver-mountain brian-head brighton cherry-peak deer-valley eagle-point nordic-valley park-city powder-mountain snowbasin snowbird solitude sundance utah-olympic-park wasatch-peaks-ranch woodward-park-city',
  Wyoming: 'antelope-butte grand-targhee hogadon-basin jackson-hole meadowlark pine-creek sleeping-giant snow-king-mountain snowy-range white-pine',
  Montana: 'bear-paw-ski-bowl big-sky blacktail-mountain bridger-bowl discovery great-divide maverick-mountain montana-snowbowl red-lodge-mountain showdown teton-pass turner-mountain whitefish yellowstone-club',
  Idaho: 'bogus-basin brundage dollar-mountain kelly-canyon lookout-pass lost-trail magic-mountain-id pebble-creek pomerelle schweitzer silver-mountain soldier-mountain sun-valley tamarack',
  'New Mexico': 'angel-fire pajarito-mountain red-river sandia-peak sipapu ski-apache ski-cloudcroft ski-santa-fe taos-ski-valley',
  Arizona: 'arizona-snowbowl mount-lemmon-ski-valley sunrise-park',
  Nevada: 'diamond-peak lee-canyon mount-rose sky-tavern',
  California:
    'alta-sierra badger-pass bear-mountain bear-valley boreal china-peak dodge-ridge donner-ski-ranch granlibakken heavenly homewood june-mountain kirkwood mammoth-mountain mountain-high mt-baldy mt-shasta-ski-park northstar palisades-tahoe sierra-at-tahoe snow-summit snow-valley-mountain-resort soda-springs sugar-bowl tahoe-donner',
  Washington: '49-degrees-north alpental bluewood crystal-mountain loup-loup mission-ridge mt-baker mt-spokane sitzmark stevens-pass summit-at-snoqualmie white-pass',
  Oregon: 'anthony-lakes cooper-spur hoodoo mount-ashland mt-bachelor mt-hood-meadows mt-hood-skibowl timberline-lodge warner-canyon willamette-pass',
  Alaska: 'alyeska arctic-valley birch-hill eaglecrest hillberg hilltop mount-eyak skeetawk ski-land',
  Québec:
    'belle-neige bromont camp-fortune centre-de-plein-air-de-la-haute-gaspesie centre-de-plein-air-de-levis centre-de-ski-le-relais centre-de-ski-mont-bechervaise centre-de-ski-mont-belu centre-de-ski-saint-georges centre-vorlage club-ski-beauce do-mi-ski gallix le-massif le-valinouet mont-adstock mont-apic mont-biencourt mont-blanc mont-cascades-ski mont-castor mont-chalco mont-chilly mont-fortin mont-grand-fonds mont-habitant mont-kanasuta mont-lac-vert mont-orford mont-orignal mont-rigaud mont-sainte-anne mont-sauvage mont-ste-marie mont-sutton mont-ti-basse mont-tremblant mont-video mont-villa-saguenay owls-head parc-du-mont-comi parc-du-mont-saint-mathieu petit-chamonix pin-rouge ski-chantecler ski-garceau ski-la-reserve ski-la-tuque ski-mont-avalanche ski-mont-gabriel ski-montcalm ski-morin-heights ski-saint-bruno sommet-edelweiss sommet-olympia sommet-saint-sauveur station-de-ski-du-mont-bellevue station-de-ski-mont-edouard station-de-ski-mont-miller station-du-mont-gleason station-petit-chic-chocs station-touristique-baie-des-sables station-touristique-du-massif-du-sud station-touristique-stoneham station-touristique-val-saint-come tobo-ski val-direne val-neigette vallee-bleue vallee-du-parc',
  Ontario:
    'adanac-ski-hill alpine-ski-club antoine-mountain beaver-valley blue-mountain boler-mountain-london-ski-club boogie-mountain brimacombe calabogie-peaks caledon-ski-club chicopee craigleith-ski-club dagmar devils-glen-country-club earl-bales-park-ski-and-snowboard-centre georgian-peaks-club glen-eden hidden-valley-highlands hockley-valley horseshoe-valley kamiskotia kiwissa-ski-hill laurentian-ski-hill lively-ski-hill loch-lomond mansfield-ski-club mount-baldy mount-dufour mount-evergreen mount-pakenham-ski-hill mount-st-louis-moonstone osler-bluff-ski-club searchmont-resort sir-sams ski-lakeridge snow-valley the-heights-ski-country-club tri-town-ski-and-snowboard-village uplands-ski-centre',
  'New Brunswick': 'crabbe-mountain mont-farlagne poley-mountain sugarloaf-provincial-park',
  'Nova Scotia': 'ben-eoin cape-smokey martock ski-wentworth',
  'Prince Edward Island': 'mark-arendz-provincial-ski-park-at-brookvale',
  'Newfoundland and Labrador': 'marble-mountain northern-lights-ski-club smokey-mountain-ski-club white-hills',
  Manitoba: 'asessippi holiday-mountain-mb minnedosa-ski-valley springhill-winter-park',
  Saskatchewan: 'mission-ridge-sk table-mountain wapiti-valley',
  Alberta: 'banff-sunshine canyon-ski-resort castle-mountain hidden-valley-ab kinosoo-ridge lake-louise marmot-basin misery-mountain mt-norquay nakiska rabbit-hill snow-valley-ab sunridge vista-ridge whispering-pines winsport',
  'British Columbia': 'apex-mountain baldy-mountain-bc big-white cypress-mountain fairmont-hot-springs fernie grouse-mountain harper-mountain hudson-bay-mountain kicking-horse kimberley manning-park mount-timothy mount-washington-bc mt-seymour murray-ridge panorama powder-king purden-ski-village red-mountain revelstoke sasquatch shames-mountain silver-star sun-peaks troll-resort whistler-blackcomb whitewater',
  Yukon: 'mount-sima',
}
test('regions hold all live maps between them', () => {
  expect(Object.values(regions)).toEqual(Object.keys(byRegion))
  for (const [code, name] of Object.entries(regions)) {
    const live = selectMountains(MountainRegistry, { region: code })
    expect(live.map((m) => m.slug).sort()).toEqual(byRegion[name as keyof typeof byRegion].split(' '))
  }
  const listed = Object.values(byRegion).flatMap((slugs) => slugs.split(' '))
  expect(listed).toHaveLength(590)
  expect(selectMountains(MountainRegistry, {})).toHaveLength(590)
})
test('the site speaks of mountains everywhere, not of one coast', () => {
  for (const file of ['README.md', 'web/index.html', 'web/src/main.ts', 'web/docs.md', 'pack.schema.json'])
    expect(readFileSync(file, 'utf8'), file).not.toMatch(/ice\s+coast|from\s+Tennessee\s+to\s+Newfoundland/i)
})
test('the table finds a mountain by its state or province, with or without accents', () => {
  const found = (q: string) => selectMountains(MountainRegistry, { q }).map((m) => m.slug)
  expect(found('west virginia')).toHaveLength(5)
  expect(found('quebec')).toHaveLength(70)
  expect(found('Ontario')).toHaveLength(39)
  expect(found('newfoundland').sort()).toEqual(['marble-mountain', 'northern-lights-ski-club', 'smokey-mountain-ski-club', 'white-hills'])
  expect(found('yukon')).toEqual(['mount-sima'])
  expect(found('ohio').sort()).toEqual(byRegion.Ohio.split(' '))
  expect(found('rhode island')).toEqual(['yawgoo-valley'])
  expect(found('Prince Edward')).toEqual(['mark-arendz-provincial-ski-park-at-brookvale'])
  expect(found('tennessee')).toEqual(['ober-mountain'])
  expect(found('colorado').sort()).toEqual(byRegion.Colorado.split(' '))
  expect(found('alberta').sort()).toEqual(byRegion.Alberta.split(' '))
  expect(found('manitoba').sort()).toEqual(byRegion.Manitoba.split(' '))
  expect(found('saskatchewan').sort()).toEqual(byRegion.Saskatchewan.split(' '))
  expect(found('canada olympic park')).toEqual(['winsport'])
  expect(found('utah').sort()).toEqual(byRegion.Utah.split(' '))
  expect(found('montana').sort()).toEqual(byRegion.Montana.split(' '))
  expect(found('idaho').sort()).toEqual(byRegion.Idaho.split(' '))
  expect(found('new mexico').sort()).toEqual(byRegion['New Mexico'].split(' '))
  expect(found('arizona').sort()).toEqual(byRegion.Arizona.split(' '))
  expect(found('wyoming').sort()).toEqual(byRegion.Wyoming.split(' '))
  expect(found('michigan').sort()).toEqual(byRegion.Michigan.split(' '))
  expect(found('Boyne Highlands')).toEqual(['the-highlands'])
  expect(found('british columbia').sort()).toEqual(byRegion['British Columbia'].split(' '))
  expect(found('val saint-come')).toEqual(['station-touristique-val-saint-come'])
})
test.each([
  ['Mt Baker', 'mt-baker'],
  ['mount baker', 'mt-baker'],
  ['mt. baker, wa', 'mt-baker'],
  ['Mt Tremblant', 'mont-tremblant'],
  ['Mont Sainte Anne', 'mont-sainte-anne'],
  ['mont ste-anne', 'mont-sainte-anne'],
  ['val st come', 'station-touristique-val-saint-come'],
  ['Mount Saint Louis', 'mount-st-louis-moonstone'],
  ['Owl’s Head', 'owls-head'],
  ['owls head', 'owls-head'],
  ['smugglers notch', 'smugglers-notch'],
  ['49 degrees', '49-degrees-north'],
  ['snow bird', 'snowbird'],
  ['killington vermont', 'killington'],
  ['Alpine Meadows', 'palisades-tahoe'],
])('a search for %s finds only %s', (q, slug) => {
  expect(selectMountains(MountainRegistry, { q }).map((m) => m.slug)).toEqual([slug])
})
test('what someone typed comes before what it may stand for', () => {
  const [baldy] = findMountains(MountainRegistry, 'Mt. Baldy').here
  expect(baldy.name).toBe('Mt. Baldy')
  const names = findMountains(MountainRegistry, 'st').here.map((m) => m.name)
  expect(names).toContain('Mont Ste-Marie')
  expect(names.indexOf('Stowe')).toBeLessThan(names.indexOf('Mont Ste-Marie'))
})
test('a search finds the mountains of a broad region, but only by its own name', () => {
  const found = (q: string) => selectMountains(MountainRegistry, { q })
  const newEngland = ['VT', 'NH', 'ME', 'MA', 'CT', 'RI'].flatMap((region) => selectMountains(MountainRegistry, { region }))
  expect(new Set(found('new england'))).toEqual(new Set(newEngland))
  expect(found('rockies and southwest').map((m) => m.slug)).toContain('vail')
  // The start of a name wins over Mid-Atlantic, Midwest, Rockies and Southwest.
  expect(found('mid').map((m) => m.slug)).toContain('middlebury-snow-bowl')
  for (const q of ['mid', 'rock', 'south']) expect(found(q).map((m) => m.region), q).not.toContain('CO')
  expect(found('midwes').map((m) => m.region)).toContain('OH')
  // Alaska is a state, and also the end of a broad region's name.
  expect(new Set(found('alaska'))).toEqual(new Set(selectMountains(MountainRegistry, { region: 'AK' })))
  const west = found('west mountain').map((m) => m.slug)
  expect(west).toContain('west-mountain')
  expect(west).not.toContain('crystal-mountain')
})
test.each([
  ['boyne-highlands', 'the-highlands'],
  ['boyne-highlands-resort', 'the-highlands'],
  ['burke-mountain', 'burke'],
  ['hunter', 'hunter-mountain'],
  ['hunter-mountain', 'hunter-mountain'],
  ['gore-mountain', 'gore'],
  ['saddleback-mountain', 'saddleback'],
  ['magic', 'magic-mountain'],
  ['burke', 'burke'],
  ['stowe', 'stowe'],
  ['breck', 'breckenridge'],
  ['whistler', 'whistler-blackcomb'],
  ['sunshine-village', 'banff-sunshine'],
  ['alpine-meadows', 'palisades-tahoe'],
  ['mount-washington', 'mount-washington-bc'],
  ['cypress', 'cypress-mountain'],
  ['jackson-hole-mountain-resort', 'jackson-hole'],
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

test('a merged pin can tie an earlier candidate on either axis, and pins exactly a radius apart stay separate', () => {
  for (const reverse of [false, true]) {
    const points = [[0, 0], [10, 1], [10, -1], [0, 10], [0, 21]].map(([x, y], id) =>
      reverse ? { x: y, y: x, id } : { x, y, id },
    )
    expect(cluster(points, 11).map((g) => g.members.map((m) => m.id))).toEqual([[0, 1, 2], [3], [4]])
  }
})
