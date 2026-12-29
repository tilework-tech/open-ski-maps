// Draw what the explorer map ships with: node tools/bake-atlas.mjs [cache folder]
// Writes web/src/basemap/, outlines.json, lakes.json, places.json and coverage.json in web/src.
// It covers the world and North America, so a new mountain there needs no new drawing.
// Relief comes from Mapterhorn elevation tiles, everything else from Natural Earth.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { WORLD, project } from '../web/src/mercator.ts'
import { SEA, elevations, shade } from '../web/src/shade.ts'

const NATURAL_EARTH =
  'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/ca96624a56bd078437bca8184e78163e5039ad19/geojson/'
const TERRAIN = 'https://tiles.mapterhorn.com/'
const cache = process.argv[2] ?? '.cache/atlas'
const root = (path) => fileURLToPath(new URL('../' + path, import.meta.url))
const names = JSON.parse(readFileSync(root('mountains/regions.json'), 'utf8'))
const SIZE = 512
/** The whole world down to level 3, and around North America down to level 5: west, north, east, south. */
const WORLDWIDE = 3,
  AMERICA = [-180, 75, -20.1, 5]
const LEVELS = 5
/** Outlines count in pixels of the closest zoom, 12. */
const UNIT = 4096

async function download(url, name) {
  const file = join(cache, name)
  if (!existsSync(file)) {
    const response = await fetch(url)
    // Open sea has no elevation tile.
    if (response.status === 404 && url.startsWith(TERRAIN)) return
    if (!response.ok) throw new Error(url + ' answered ' + response.status)
    mkdirSync(cache, { recursive: true })
    writeFileSync(file, Buffer.from(await response.arrayBuffer()))
  }
  return readFileSync(file)
}
async function features(name) {
  return JSON.parse(await download(NATURAL_EARTH + name + '.geojson', name + '.geojson')).features
}
const parts = ({ type, coordinates }) => (type.startsWith('Multi') ? coordinates : [coordinates])
const ringsOf = (geometry) => parts(geometry).flat()

// ---- Relief ----

function tiles() {
  const all = []
  const [from, to] = [project(AMERICA.slice(0, 2)), project(AMERICA.slice(2))]
  for (let z = 0; z <= LEVELS; z++) {
    const count = 2 ** z,
      at = (v) => Math.floor((v / WORLD) * count)
    const [left, top, right, bottom] = z <= WORLDWIDE ? [0, 0, count - 1, count - 1] : [from.x, from.y, to.x, to.y].map(at)
    for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) all.push({ z, x, y })
  }
  return all
}
function polygons(list) {
  return list.map(({ geometry }) => ringsOf(geometry).map((ring) => ring.map(project)))
}
/** 1 on land and 0 on water, for every pixel of a tile. */
function mask(land, lakes, { z, x, y }) {
  const context = createCanvas(SIZE, SIZE).getContext('2d'),
    scale = (SIZE * 2 ** z) / WORLD
  for (const [shapes, color] of [
    [land, '#fff'],
    [lakes, '#000'],
  ]) {
    context.fillStyle = color
    for (const shape of shapes) {
      context.beginPath()
      for (const ring of shape) {
        ring.forEach((p, i) => context[i ? 'lineTo' : 'moveTo'](p.x * scale - x * SIZE, p.y * scale - y * SIZE))
        context.closePath()
      }
      context.fill('evenodd')
    }
  }
  const { data } = context.getImageData(0, 0, SIZE, SIZE)
  return (col, row) => data[4 * (row * SIZE + col)] / 255
}
async function relief() {
  const [land, lakes] = [polygons(await features('ne_50m_land')), polygons(await features('ne_50m_lakes'))]
  const queue = tiles(),
    folder = root('web/src/basemap/')
  rmSync(folder, { recursive: true, force: true })
  mkdirSync(folder, { recursive: true })
  let count = 0,
    bytes = 0
  async function next() {
    for (let tile; (tile = queue.pop()); ) {
      const { z, x, y } = tile,
        name = [z, x, y].join('-')
      const elevation = await download(`${TERRAIN}${z}/${x}/${y}.webp`, name + '.webp')
      const canvas = createCanvas(SIZE, SIZE),
        context = canvas.getContext('2d')
      if (elevation) context.drawImage(await loadImage(elevation), 0, 0)
      // Without a tile every height is below the sea.
      const heights = elevations(context.getImageData(0, 0, SIZE, SIZE).data)
      const drawn = context.createImageData(SIZE, SIZE)
      drawn.data.set(shade(heights, SIZE, tile, mask(land, lakes, tile)))
      context.putImageData(drawn, 0, 0)
      const file = await canvas.encode('webp', 80)
      writeFileSync(folder + name + '.webp', file)
      count++
      bytes += file.length
    }
  }
  await Promise.all(Array.from({ length: 8 }, next))
  console.log(count, 'tiles,', Math.round(bytes / 1024), 'kB')
}

// ---- Outlines ----

const quantize = (point) => {
  const { x, y } = project(point)
  return [Math.round(x * UNIT), Math.round(y * UNIT)]
}
/** Douglas-Peucker: drop points that lie within `gap` of the line between those that stay. */
function simplify(points, gap) {
  const keep = new Set([0, points.length - 1]),
    spans = [[0, points.length - 1]]
  for (let span; (span = spans.pop()); ) {
    const [a, b] = span,
      [[ax, ay], [bx, by]] = [points[a], points[b]]
    const length = (bx - ax) ** 2 + (by - ay) ** 2
    let worst = gap,
      at = 0
    for (let i = a + 1; i < b; i++) {
      const [x, y] = points[i]
      const t = length && Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / length))
      const off = Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay))
      if (off > worst) [worst, at] = [off, i]
    }
    if (at) {
      keep.add(at)
      spans.push([a, at], [at, b])
    }
  }
  return points.filter((_, i) => keep.has(i))
}
const path = (points, closed) => {
  let [x, y] = points[0]
  const steps = []
  for (const p of closed ? points.slice(1, -1) : points.slice(1)) {
    steps.push(p[0] - x + ',' + (p[1] - y))
    ;[x, y] = p
  }
  return `M${points[0]}l${steps.join(' ')}${closed ? 'z' : ''}`
}
/** Nobody looks closely at the shores of the far north, and they are endless. Row of 60° N. */
const NORTH = project([0, 60]).y * UNIT
const area = (ring) =>
  Math.abs(ring.reduce((sum, [x, y], i) => sum + x * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * y, 0)) / 2
const clean = (points) => points.filter((p, i) => !i || p[0] !== points[i - 1][0] || p[1] !== points[i - 1][1])

/**
 * Shapes of each state, and the borders between them. Neighbors share their border point by point,
 * so it is simplified once and stays the same line on both sides.
 */
async function outlines() {
  const list = (await features('ne_10m_admin_1_states_provinces_lakes')).filter(({ properties: p }) =>
    ['USA', 'CAN', 'MEX'].includes(p.adm0_a3),
  )
  const shapes = list.map(({ properties: p, geometry }) => ({
    code: p.adm0_a3 === 'MEX' ? undefined : p.postal,
    rings: ringsOf(geometry)
      .map((ring) => clean(ring.map(quantize)).slice(0, -1))
      .sort((a, b) => area(b) - area(a))
      // Islets below 300 square kilometers would double the size of the file.
      .filter((ring, i) => !i || area(ring) > (ring[0][1] < NORTH ? 8_000_000 : 400_000)),
  }))
  const near = new Map()
  const link = (a, b) => near.set(a.join(), (near.get(a.join()) ?? new Set()).add(b.join()))
  const users = new Map()
  const edge = (a, b) => (a.join() < b.join() ? a + '/' + b : b + '/' + a)
  for (const { rings } of shapes)
    for (const ring of rings)
      ring.forEach((p, i) => {
        const q = ring[(i + 1) % ring.length]
        link(p, q)
        link(q, p)
        users.set(edge(p, q), (users.get(edge(p, q)) ?? 0) + 1)
      })
  // Where three lines meet, a line starts or ends.
  const corner = (p) => near.get(p.join()).size > 2
  const borders = new Map()
  function line(points) {
    const flip = points[0].join() > points.at(-1).join(),
      shared = users.get(edge(points[0], points[1])) > 1
    // The relief shows the coast, so the shape of a state only follows it roughly.
    const kept = simplify(flip ? points.toReversed() : points, shared ? 12 : points[0][1] < NORTH ? 300 : 60)
    if (shared) borders.set(kept.join(), kept)
    return flip ? kept.toReversed() : kept
  }
  const areas = {}
  let mexico = ''
  for (const { code, rings } of shapes) {
    let d = ''
    for (const ring of rings) {
      const start = Math.max(0, ring.findIndex(corner))
      const loop = [...ring.slice(start), ...ring.slice(0, start), ring[start]]
      const cuts = loop.flatMap((p, i) => (i && i < loop.length - 1 && corner(p) ? [i] : []))
      // A ring that meets nothing still needs a second fixed point.
      if (!cuts.length) cuts.push(loop.length >> 1)
      const drawn = [0, ...cuts].flatMap((from, i) => line(loop.slice(from, (cuts[i] ?? loop.length - 1) + 1)).slice(i ? 1 : 0))
      if (drawn.length > 3) d += path(drawn, true)
    }
    if (code) areas[code] = (areas[code] ?? '') + d
    else mexico += d
  }
  const missing = Object.keys(names).filter((code) => !areas[code])
  if (missing.length) throw new Error('No outline for ' + missing.join(', '))
  const countries = (await features('ne_50m_admin_0_boundary_lines_land'))
    // The states above already hold these, in more detail.
    .filter(({ properties: p }) => !(['USA', 'CAN', 'MEX'].includes(p.ADM0_A3_L) && ['USA', 'CAN', 'MEX'].includes(p.ADM0_A3_R)))
    .flatMap(({ geometry }) => parts(geometry).map((points) => simplify(clean(points.map(quantize)), 60)))
  const lines = [...borders.values(), ...countries].filter((points) => points.length > 1)
  return { areas, mexico, borders: lines.map((points) => path(points)).join('') }
}

/** Lakes for the tiles that load on demand. Their elevation does not say where the water is. */
async function lakes() {
  const shapes = [...(await features('ne_10m_lakes')), ...(await features('ne_10m_lakes_north_america'))]
  return shapes.flatMap(({ geometry }) =>
    geometry
      ? parts(geometry).flatMap((rings) => {
          const north = project(rings[0][0]).y * UNIT < NORTH,
            least = north ? 200_000 : 8000
          const [shore, ...islands] = rings.map((ring) => simplify(clean(ring.map(quantize)), north ? 40 : 9))
          // Smaller ones, below 6 square kilometers, are hard to see and many.
          if (shore.length < 4 || area(shore) < least) return []
          const [xs, ys] = [0, 1].map((axis) => shore.map((p) => p[axis]))
          return [
            {
              box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
              d: [shore, ...islands.filter((ring) => ring.length > 3 && area(ring) > least)].map((ring) => path(ring, true)).join(''),
            },
          ]
        })
      : [],
  )
}

/**
 * Where elevation tiles exist: the one-degree cells of the Copernicus model, as runs for each
 * row from the south pole. The rest is open sea, and asking for it would only fail.
 */
async function coverage() {
  const list = await download('https://copernicus-dem-30m.s3.amazonaws.com/tileList.txt', 'glo30.txt')
  const rows = Array.from({ length: 180 }, () => Array(360).fill(false))
  for (const [, ns, lat, ew, lon] of list.toString().matchAll(/_([NS])(\d\d)_00_([EW])(\d{3})_00_DEM/g))
    rows[90 + (ns === 'N' ? 1 : -1) * lat][180 + (ew === 'E' ? 1 : -1) * lon] = true
  // The public list leaves out Armenia and Azerbaijan, but the terrain service has them.
  for (let lat = 38; lat < 42; lat++) rows[90 + lat].fill(true, 180 + 43, 180 + 50)
  // Each run is a start and an end, in degrees east of the date line.
  return rows.map((row) => row.flatMap((land, i) => [...(land && !row[i - 1] ? [i] : []), ...(land && !row[i + 1] ? [i + 1] : [])]))
}

// ---- Names ----

const degrees = (v) => Math.round(v * 1000) / 1000
/** Towns near the mountains that Natural Earth leaves out. Positions are approximate. */
const TOWNS = [
  ['Rutland', -72.97, 43.61],
  ['Hanover', -72.29, 43.7],
  ['Waterbury', -72.76, 44.34],
  ['Manchester', -73.05, 43.16],
  ['Barrie', -79.69, 44.39],
  ['Corner Brook', -57.95, 48.95],
  ['Gaspé', -64.48, 48.83],
  ['Rimouski', -68.52, 48.45],
  ['Kenora', -94.49, 49.77],
]
async function places() {
  const states = (await features('ne_10m_admin_1_states_provinces_lakes'))
    .filter(({ properties: p }) => ['USA', 'CAN'].includes(p.adm0_a3) && names[p.postal])
    .map(({ properties: p }) => [names[p.postal], degrees(p.longitude), degrees(p.latitude)])
  const countries = (await features('ne_110m_admin_0_countries')).map(({ properties: p }) => [
    p.NAME,
    degrees(p.LABEL_X),
    degrees(p.LABEL_Y),
    p.MIN_LABEL,
  ])
  const cities = (await features('ne_10m_populated_places'))
    .map(({ properties: p }) => p)
    .filter((p) => ['USA', 'CAN'].includes(p.ADM0_A3) || p.MIN_ZOOM < 5)
    .sort((a, b) => a.MIN_ZOOM - b.MIN_ZOOM || b.POP_MAX - a.POP_MAX)
    .map((p) => [p.NAME, degrees(p.LONGITUDE), degrees(p.LATITUDE), p.MIN_ZOOM])
  return { states, countries, cities: [...cities, ...TOWNS.filter(([name, lon]) => !cities.some(([n, l]) => n === name && Math.abs(l - lon) < 1)).map((town) => [...town, 7])] }
}

const write = (name, data) => {
  const text = JSON.stringify(data) + '\n'
  writeFileSync(root('web/src/' + name), text)
  console.log(name, Math.round(text.length / 1024), 'kB')
}
write('outlines.json', await outlines())
write('lakes.json', await lakes())
write('coverage.json', await coverage())
write('places.json', await places())
await relief()
