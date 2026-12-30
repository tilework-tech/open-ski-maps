// Which tiles draw a view of the explorer map. Tiles hold 512 pixels on a side.
import coverage from './coverage.json'
import { WORLD } from './mercator'

export type Tile = { z: number; x: number; y: number }
/** The middle of the view in world units, and how many pixels of the page one unit takes. */
export type Camera = { x: number; y: number; scale: number }
/** `ratio` is the number of screen pixels in a pixel of the page. */
export type View = Camera & { width: number; height: number; ratio: number }

/** Elevation tiles cover the whole world down to level 12. Going closer would only stretch them. */
export const MAX_ZOOM = 12
/** The deepest level that ships with the site. */
const SHIPPED = 5
/** The deepest level that the site keeps on the device. tools/offline.mjs names the same one. */
const OFFLINE = 2

const files = import.meta.glob<string>('./basemap/*.webp', { eager: true, query: '?url', import: 'default' })
/** The address of a tile that ships with the site. */
export const baked = ({ z, x, y }: Tile) => files[`./basemap/${z}-${x}-${y}.webp`]
export const parent = ({ z, x, y }: Tile): Tile => ({ z: z - 1, x: x >> 1, y: y >> 1 })

const latitude = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI
/** Whether a tile holds any land. The terrain service has no tiles for the open sea. */
export function hasLand({ z, x, y }: Tile) {
  const count = 2 ** z
  const [west, east] = [x, x + 1].map((v) => (v / count) * 360)
  const [north, south] = [y, y + 1].map((v) => latitude(v / count) + 90)
  for (let row = Math.floor(south); row < north; row++) {
    const runs = coverage[row] ?? []
    for (let i = 0; i < runs.length; i += 2) if (runs[i] < east && runs[i + 1] > west) return true
  }
  return false
}

function level({ scale, ratio }: View) {
  // Fine screens get finer tiles, up to a ratio of 2. Beyond that nobody sees the difference.
  const fine = Math.max(0, Math.log2(Math.min(ratio, 2)) - 0.6)
  return Math.max(0, Math.min(MAX_ZOOM, Math.ceil(Math.log2(scale) - 1.1 + fine)))
}
function cover({ x, y, scale, width, height }: View, z: number) {
  const count = 2 ** z,
    at = (v: number) => Math.max(0, Math.min(count - 1, Math.floor((v / WORLD) * count)))
  const [left, right] = [-1, 1].map((side) => at(x + (side * width) / scale / 2))
  const [top, bottom] = [-1, 1].map((side) => at(y + (side * height) / scale / 2))
  const tiles: Tile[] = []
  for (let row = top; row <= bottom; row++) for (let col = left; col <= right; col++) tiles.push({ z, x: col, y: row })
  return tiles
}
/**
 * The tiles that fill a view. Without `live`, only those that ship with the site, and `offline` only
 * those that the device keeps.
 */
export function tilesFor(view: View, { live, offline = false }: { live: boolean; offline?: boolean }): Tile[] {
  if (offline) return cover(view, Math.min(OFFLINE, level(view)))
  const wanted = level(view)
  // From afar the shipped tiles are sharp enough for every screen, and cost the visitor much less.
  if (wanted > SHIPPED && Math.log2(view.scale) <= SHIPPED + 1.1) {
    const near = cover(view, SHIPPED)
    if (near.every(baked)) return near
  }
  const tiles = cover(view, wanted)
  if (live) return tiles
  const shipped = new Map<string, Tile>()
  for (let tile of tiles) {
    while (!baked(tile)) tile = parent(tile)
    shipped.set(`${tile.z}/${tile.x}/${tile.y}`, tile)
  }
  return [...shipped.values()]
}
