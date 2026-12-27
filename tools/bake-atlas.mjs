// Draw the regional map: node tools/bake-atlas.mjs [cache folder]
// Writes web/src/relief.webp, web/src/regions.json and web/src/frame.json.
// Shaded relief comes from Mapzen Terrain Tiles, shapes from Natural Earth 1:50m.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createCanvas, loadImage } from '@napi-rs/canvas'

// Web Mercator tiles at zoom 7. The land around every mountain must also fill a
// tall phone and a wide screen. To move the edges, change only this line.
const frame = { west: 23, north: 29, columns: 29, rows: 33 }
const NATURAL_EARTH =
  'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/ca96624a56bd078437bca8184e78163e5039ad19/geojson/'
const cache = process.argv[2] ?? '.cache/atlas'
const target = (name) => fileURLToPath(new URL('../web/src/' + name, import.meta.url))
const width = frame.columns * 256,
  height = frame.rows * 256
// Stored smaller than it is drawn, because the camera mostly looks from afar.
// Neither side may pass 4096 pixels, the texture limit of older phones.
const SCALE = 4095 / Math.max(width, height)
const SEA = [26, 38, 63]

async function download(url, name) {
  const file = join(cache, name)
  if (!existsSync(file)) {
    const response = await fetch(url)
    if (!response.ok) throw new Error(url + ' answered ' + response.status)
    mkdirSync(cache, { recursive: true })
    writeFileSync(file, Buffer.from(await response.arrayBuffer()))
  }
  return readFileSync(file)
}
const project = ([lon, lat]) => [
  (((lon + 180) / 360) * 128 - frame.west) * 256,
  ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) * 64 - frame.north) * 256,
]
/** Cut a ring at the edges of the map. */
function clip(ring, margin = 8) {
  for (const [axis, edge, side] of [
    [0, -margin, 1],
    [0, width + margin, -1],
    [1, -margin, 1],
    [1, height + margin, -1],
  ]) {
    const inside = (p) => (p[axis] - edge) * side >= 0
    ring = ring.flatMap((p, i) => {
      const q = ring[(i + 1) % ring.length]
      if (inside(p) === inside(q)) return inside(p) ? [p] : []
      const t = (edge - p[axis]) / (q[axis] - p[axis])
      const cut = [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]
      return inside(p) ? [p, cut] : [cut]
    })
  }
  return ring
}
async function shapes(name) {
  const { features } = JSON.parse(await download(NATURAL_EARTH + name + '.geojson', name + '.geojson'))
  return features.map(({ properties, geometry: { type, coordinates } }) => ({
    properties,
    rings: (type === 'Polygon' ? [coordinates] : coordinates)
      .flat()
      .map((ring) => clip(ring.slice(0, -1).map(project)))
      .filter((ring) => ring.length > 2),
  }))
}
const round = (v) => Math.round(v * 100) / 100
/** An SVG path, without points closer together than `gap`. */
function outline(ring, gap) {
  const kept = [ring[0]]
  for (const p of ring.slice(1))
    if (Math.hypot(p[0] - kept.at(-1)[0], p[1] - kept.at(-1)[1]) > gap) kept.push(p)
  return kept.length > 2 ? 'M' + kept.map((p) => p.map(round).join()).join('L') + 'Z' : ''
}

async function elevations() {
  const grid = new Float32Array(width * height)
  const tiles = Array.from({ length: frame.columns * frame.rows }, (_, i) => [
    i % frame.columns,
    Math.floor(i / frame.columns),
  ])
  async function next() {
    for (let tile; (tile = tiles.pop()); ) {
      const [i, j] = tile,
        name = `${frame.west + i}/${frame.north + j}.png`
      const image = await loadImage(
        await download(
          'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/7/' + name,
          name.replace('/', '-'),
        ),
      )
      const context = createCanvas(256, 256).getContext('2d')
      context.drawImage(image, 0, 0)
      const { data } = context.getImageData(0, 0, 256, 256)
      for (let p = 0; p < 65536; p++)
        grid[(j * 256 + (p >> 8)) * width + i * 256 + (p & 255)] =
          data[4 * p] * 256 + data[4 * p + 1] + data[4 * p + 2] / 256 - 32768
    }
  }
  await Promise.all(Array.from({ length: 8 }, next))
  return grid
}
/** 1 on land, 0 on water, and fading to 0 at the edges of the map. */
async function landMask() {
  const context = createCanvas(width, height).getContext('2d')
  const fill = (list, color) => {
    context.fillStyle = color
    for (const { rings } of list) {
      context.beginPath()
      for (const ring of rings) {
        ring.forEach(([x, y], i) => (i ? context.lineTo(x, y) : context.moveTo(x, y)))
        context.closePath()
      }
      context.fill('evenodd')
    }
  }
  fill(await shapes('ne_50m_land'), '#fff')
  fill(await shapes('ne_50m_lakes'), '#000')
  const { data } = context.getImageData(0, 0, width, height)
  const smooth = (t) => t * t * (3 - 2 * t)
  return (x, y) => {
    const edge = Math.min(x, y, width - 1 - x, height - 1 - y)
    return (data[4 * (y * width + x)] / 255) * smooth(Math.min(1, edge / 160))
  }
}

const height_m = await elevations(),
  land = await landMask()
const full = createCanvas(width, height),
  context = full.getContext('2d'),
  image = context.createImageData(width, height)
for (let y = 0; y < height; y++) {
  // Ground distance between pixels shrinks toward the pole.
  const latitude = Math.atan(Math.sinh(Math.PI * (1 - (y / 256 + frame.north) / 64)))
  const run = (40075017 / 32768) * Math.cos(latitude)
  for (let x = 0; x < width; x++) {
    const at = (a, b) =>
      height_m[Math.max(0, Math.min(height - 1, b)) * width + Math.max(0, Math.min(width - 1, a))]
    const dx = (2 * (at(x + 1, y) - at(x - 1, y))) / run,
      dy = (2 * (at(x, y + 1) - at(x, y - 1))) / run
    // Light from the north-west, 45 degrees up.
    const shade = ((dx + dy) / 2 + Math.SQRT1_2) / Math.hypot(dx, dy, 1),
      km = at(x, y) / 1000,
      cover = land(x, y),
      k = 4 * (y * width + x)
    const tone = -220 * shade + 288 * shade ** 2 + 16 * km * shade + 4.4 * km ** 2
    const color = [59 + 26 * km, 79 + 17.7 * km, 96 + 27 * km]
    for (let c = 0; c < 3; c++) image.data[k + c] = SEA[c] + (color[c] + tone - SEA[c]) * cover
    image.data[k + 3] = 255
  }
}
context.putImageData(image, 0, 0)
const small = createCanvas(width * SCALE, height * SCALE),
  brush = small.getContext('2d')
brush.imageSmoothingQuality = 'high'
brush.drawImage(full, 0, 0, small.width, small.height)
writeFileSync(target('relief.webp'), await small.encode('webp', 82))

// Regions that people zoom to need finer lines than the states around them.
const catalog = JSON.parse(readFileSync(new URL('../mountains/index.json', import.meta.url), 'utf8'))
const zoomed = new Set(catalog.map((m) => m.region))
const outlines = {}
for (const { properties: p, rings } of await shapes('ne_50m_admin_1_states_provinces_lakes')) {
  const path = ['USA', 'CAN'].includes(p.adm0_a3) ? rings.map((ring) => outline(ring, zoomed.has(p.postal) ? 0.5 : 3)).join('') : ''
  if (path) outlines[p.postal] = path
}
writeFileSync(target('regions.json'), JSON.stringify(outlines) + '\n')
writeFileSync(target('frame.json'), JSON.stringify({ ...frame, width, height }) + '\n')
console.log(small.width + ' × ' + small.height, 'relief,', Object.keys(outlines).length, 'outlines')
