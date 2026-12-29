import { existsSync } from 'node:fs'
import { expect, test } from 'vitest'
import { project } from '../src/mercator'
import { MAX_ZOOM, baked, hasLand, tilesFor, type Tile } from '../src/tiles'

const places = {
  Vermont: [-72.8, 43.6],
  Utah: [-111.64, 40.58],
  Alaska: [-149.1, 60.96],
  'British Columbia': [-122.95, 50.11],
  Hokkaido: [140.7, 42.86],
  Alps: [7.75, 46.02],
}
const screens = [
  [1266, 648],
  [355, 565],
  [1900, 900],
]
const views = Object.entries(places).flatMap(([name, at]) =>
  screens.flatMap(([width, height]) =>
    [1, 1.5, 2, 3].flatMap((ratio) =>
      Array.from({ length: 41 }, (_, i) => 2 + i / 4)
        .filter((zoom) => zoom <= MAX_ZOOM)
        .map((zoom) => ({ name, ...project(at), scale: 2 ** zoom, width, height, ratio })),
    ),
  ),
)
const key = ({ z, x, y }: Tile) => [z, x, y].join('/')

test('tiles fill the screen, with a sample of terrain for each pixel of the page at every zoom', () => {
  for (const view of views) {
    const label = `${view.name} at ${Math.log2(view.scale)} on ${view.width}, ratio ${view.ratio}`
    const tiles = tilesFor(view, { live: true })
    // Tiles hold 512 pixels. Fewer than one for each pixel of the page would look soft.
    const css = (256 / 2 ** tiles[0].z) * view.scale
    expect(512 / css, label).toBeGreaterThan(0.9)
    const held = new Set(tiles.map(key))
    expect(held.size).toBe(tiles.length)
    const size = 256 / 2 ** tiles[0].z
    for (const across of [0, 0.25, 0.5, 0.75, 1])
      for (const down of [0, 0.25, 0.5, 0.75, 1]) {
        const x = view.x + ((across - 0.5) * (view.width - 1)) / view.scale,
          y = view.y + ((down - 0.5) * (view.height - 1)) / view.scale
        if (Math.min(x, y) < 0 || Math.max(x, y) >= 256) continue
        expect(held, label).toContain([tiles[0].z, Math.floor(x / size), Math.floor(y / size)].join('/'))
      }
    // A phone or laptop should not pay for detail that nobody can see.
    expect(tiles.length, label).toBeLessThanOrEqual(60)
  }
})
test('at the closest zoom every screen pixel has its own terrain, up to a ratio of 2', () => {
  for (const ratio of [1, 2]) {
    const view = { ...project(places.Utah), scale: 2 ** MAX_ZOOM, width: 1266, height: 648, ratio }
    const [{ z }] = tilesFor(view, { live: true })
    expect(((256 / 2 ** z) * view.scale * ratio) / 512).toBeLessThanOrEqual(1)
  }
})
test('without a network the map asks only for tiles that ship with it', () => {
  for (const view of views) {
    const tiles = tilesFor(view, { live: false })
    // The middle of the view is always drawn, if need be from a tile that shows more than the view.
    expect(tiles.some(({ z, x, y }) => x === Math.floor((view.x / 256) * 2 ** z) && y === Math.floor((view.y / 256) * 2 ** z))).toBe(true)
    for (const tile of tiles) expect(existsSync(`web/src/basemap/${[tile.z, tile.x, tile.y].join('-')}.webp`), key(tile)).toBe(true)
  }
  expect(tilesFor(views[0], { live: false })[0].z).toBeLessThan(4)
})
test('the open sea has no terrain to ask for, and every ski region has', () => {
  const at = ([lon, lat]: number[], z: number) => {
    const { x, y } = project([lon, lat])
    return { z, x: Math.floor((x / 256) * 2 ** z), y: Math.floor((y / 256) * 2 ** z) }
  }
  for (const z of [6, 9, 12]) {
    for (const place of Object.values(places)) expect(hasLand(at(place, z)), `${place} at ${z}`).toBe(true)
    expect(hasLand(at([-55, 38], z))).toBe(false)
    expect(hasLand(at([-135, 40], z))).toBe(false)
  }
})
test('from afar North America is drawn from the tiles that ship with the site', () => {
  const [from, to] = [project([-168, 70]), project([-53, 25])]
  for (const [width, height] of screens) {
    const scale = Math.min(width / 85, height / 60)
    for (const ratio of [1, 2, 3])
      for (const tile of tilesFor({ ...project([-98, 46]), scale, width, height, ratio }, { live: true })) {
        const size = 256 / 2 ** tile.z
        const outside =
          (tile.x + 1) * size < from.x || tile.x * size > to.x || (tile.y + 1) * size < from.y || tile.y * size > to.y
        if (!outside) expect(baked(tile), key(tile)).toBeDefined()
      }
  }
})
