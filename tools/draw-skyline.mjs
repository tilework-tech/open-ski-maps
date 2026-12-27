// Draws web/src/skyline.svg: the Killington range at sunset, seen from the air to the east.
// Each layer is the true horizon line of one distance band in USGS 3DEP elevation data
// (public domain). Heights are exaggerated by EXAGGERATION. Run: node tools/draw-skyline.mjs
import { writeFileSync } from 'node:fs'

const VIEW = { width: 1600, height: 900 }
const EYE = { lon: -72.665, lat: 43.607, height: 1500 }
const TARGET = { lon: -72.8201, lat: 43.60451 }
const FIELD_OF_VIEW = 62 // degrees across the full width
const HORIZON_Y = 455
const EXAGGERATION = 1.75
const BANDS = [
  // [nearest metres, farthest metres, top color, bottom color, fir height in px]
  [15500, 28000, '#f7a072', '#fbc58a', 0],
  [12700, 15500, '#e07a66', '#f2a27a', 0],
  [11200, 12700, '#c05a62', '#dc7f6c', 0],
  [9300, 11200, '#96445f', '#bd5f66', 3],
  [7000, 9300, '#6d3358', '#7d3f5e', 6],
  [4800, 7000, '#4a274d', '#2a1a3a', 11],
  [2300, 4800, '#2a1a3a', '#2a1a3a', 22],
]
const PEAKS = [
  // Names and positions: USGS Geographic Names Information System
  ['Pico Peak', -72.8362, 43.6395],
  ['Rams Head', -72.8231, 43.6254],
  ['Snowdon Peak', -72.8198, 43.6162],
  ['Killington Peak', -72.8201, 43.60451],
  ['Little Killington', -72.8251, 43.5917],
  ['Shrewsbury Peak', -72.8054, 43.5781],
]

// Square pixels: the server widens the extent when the size does not match its proportions.
const DEM = { west: -73.02, east: -72.6, south: 43.44, north: 43.77, width: 1680, height: 1320 }

async function loadElevation() {
  const query = new URLSearchParams({
    bbox: [DEM.west, DEM.south, DEM.east, DEM.north].join(),
    bboxSR: '4326',
    imageSR: '4326',
    size: `${DEM.width},${DEM.height}`,
    format: 'bsq',
    pixelType: 'F32',
    interpolation: 'RSP_BilinearInterpolation',
    f: 'image',
  })
  const url = `https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage?${query}`
  const response = await fetch(url)
  if (!response.ok) throw new Error(`USGS elevation service answered ${response.status}`)
  // The reply is one float per pixel, followed by a validity mask.
  return new Float32Array(await response.arrayBuffer(), 0, DEM.width * DEM.height)
}

const elevation = await loadElevation()

function heightAt(lon, lat) {
  const x = ((lon - DEM.west) / (DEM.east - DEM.west)) * DEM.width - 0.5
  const y = ((DEM.north - lat) / (DEM.north - DEM.south)) * DEM.height - 0.5
  const i = Math.floor(x)
  const j = Math.floor(y)
  if (i < 0 || j < 0 || i >= DEM.width - 1 || j >= DEM.height - 1) return null
  const at = (dx, dy) => elevation[(j + dy) * DEM.width + i + dx]
  const u = x - i
  const v = y - j
  return (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v
}

const METRES_NORTH = 111132
const METRES_EAST = 111320 * Math.cos((EYE.lat * Math.PI) / 180)
const focal = VIEW.width / 2 / Math.tan((FIELD_OF_VIEW * Math.PI) / 360)
const forward = Math.atan2((TARGET.lon - EYE.lon) * METRES_EAST, (TARGET.lat - EYE.lat) * METRES_NORTH)
const screenY = (height, depth) => HORIZON_Y + (focal * (EYE.height - height) * EXAGGERATION) / depth

function horizon([near, far]) {
  const points = []
  for (let x = -2; x <= VIEW.width + 2; x += 1) {
    const offset = (x - VIEW.width / 2) / focal
    let top = Infinity
    for (let depth = near; depth < far; depth += 20) {
      const east = depth * (Math.sin(forward) + offset * Math.cos(forward))
      const north = depth * (Math.cos(forward) - offset * Math.sin(forward))
      const height = heightAt(EYE.lon + east / METRES_EAST, EYE.lat + north / METRES_NORTH)
      if (height !== null) top = Math.min(top, screenY(height, depth))
    }
    if (top !== Infinity) points.push([x, top])
  }
  return points
}

// Ramer-Douglas-Peucker: drops points that change the line by less than the tolerance.
function simplify(points, tolerance) {
  if (points.length < 3) return points
  const [ax, ay] = points[0]
  const [bx, by] = points.at(-1)
  let worst = 0
  let index = 0
  points.forEach(([x, y], i) => {
    const distance = Math.abs((by - ay) * x - (bx - ax) * y + bx * ay - by * ax) / Math.hypot(bx - ax, by - ay)
    if (distance > worst) [worst, index] = [distance, i]
  })
  if (worst <= tolerance) return [points[0], points.at(-1)]
  return [...simplify(points.slice(0, index + 1), tolerance).slice(0, -1), ...simplify(points.slice(index), tolerance)]
}

let seed = 1958
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const n = value => String(Math.round(value * 10) / 10)

// Relative path commands keep thousands of trees small.
function fir(x, y, size) {
  const half = size * (0.17 + random() * 0.05)
  if (size < 11) return `M${n(x)} ${n(y - size)}l${n(half)} ${n(size)}h${n(-2 * half)}z`
  const drop = size / 3
  const out = half / 3
  const back = `l${n(-out / 2)} 0`
  const right = `l${n(out)} ${n(drop)}${back}l${n(out * 1.25)} ${n(drop)}${back}l${n(out * 1.25)} ${n(drop)}`
  const left = `l${n(out * 1.25)} ${n(-drop)}${back}l${n(out * 1.25)} ${n(-drop)}${back}z`
  return `M${n(x)} ${n(y - size)}${right}h${n(-out * 5)}${left}`
}

const layers = BANDS.map((band, index) => {
  const [, , top, bottom, trees] = band
  const line = horizon(band)
  const outline = simplify(line, 0.35).map(([x, y]) => `${n(x)} ${n(y)}`).join('L')
  let path = `M${outline}L${VIEW.width + 2} ${VIEW.height}L-2 ${VIEW.height}Z`
  if (trees) {
    for (let x = random() * trees; x < VIEW.width; x += trees * (0.16 + random() * 0.42)) {
      const y = line[Math.min(line.length - 1, Math.round(x + 2))][1]
      path += fir(x, y + trees * 0.2, trees * (0.55 + random() * 0.75))
    }
  }
  const start = Math.min(...line.map(([, y]) => y))
  const end = index < BANDS.length - 2 ? start + 150 : VIEW.height
  return {
    gradient: `<linearGradient id="r${index}" gradientUnits="userSpaceOnUse" x1="0" y1="${n(start)}" x2="0" y2="${n(end)}"><stop stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient>`,
    path: `<path fill="url(#r${index})" d="${path}"/>`,
  }
})

const SUN = { x: 965, y: 376, r: 54 }
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VIEW.width} ${VIEW.height}" preserveAspectRatio="xMidYMax slice">
<defs>
<linearGradient id="sky" x2="0" y2="1"><stop stop-color="#27204a"/><stop offset=".24" stop-color="#553163"/><stop offset=".38" stop-color="#a84868"/><stop offset=".48" stop-color="#ec7a5b"/><stop offset=".56" stop-color="#ffbf73"/><stop offset="1" stop-color="#ffd58c"/></linearGradient>
<radialGradient id="glow"><stop stop-color="#ffe39b" stop-opacity=".95"/><stop offset=".3" stop-color="#ffae66" stop-opacity=".5"/><stop offset=".65" stop-color="#f77f62" stop-opacity=".16"/><stop offset="1" stop-color="#e8655f" stop-opacity="0"/></radialGradient>
${layers.map(layer => layer.gradient).join('\n')}
</defs>
<path fill="url(#sky)" d="M0 0H${VIEW.width}V${VIEW.height}H0Z"/>
<circle cx="${SUN.x}" cy="${SUN.y}" r="330" fill="url(#glow)"/>
<circle cx="${SUN.x}" cy="${SUN.y}" r="${SUN.r}" fill="#fff3c9"/>
${layers.map(layer => layer.path).join('\n')}
</svg>
`
writeFileSync(new URL('../web/src/skyline.svg', import.meta.url), svg)

console.log(`skyline.svg: ${Math.round(svg.length / 1024)} KB`)
for (const [name, lon, lat] of PEAKS) {
  const east = (lon - EYE.lon) * METRES_EAST
  const north = (lat - EYE.lat) * METRES_NORTH
  const depth = east * Math.sin(forward) + north * Math.cos(forward)
  const across = east * Math.cos(forward) - north * Math.sin(forward)
  const x = VIEW.width / 2 + (across / depth) * focal
  console.log(name, `x=${n(x)} y=${n(screenY(heightAt(lon, lat), depth))}`, `${Math.round(heightAt(lon, lat))} m, ${Math.round(depth)} m away`)
}
