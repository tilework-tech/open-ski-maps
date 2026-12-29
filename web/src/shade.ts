// Turns elevation into the colors of the explorer map. tools/bake-atlas.mjs uses it for the tiles that
// ship with the site, and terrain.worker.ts for those that load on demand, so both look the same.
import { WORLD, meters, project } from './mercator.ts'

export const SEA = [26, 38, 63]
export const LAND = [62, 80, 98]
/** Land below sea level, as west, south, east and north. Elsewhere anything that low is water. */
const DRY = [
  [-118, 35.5, -116, 37.2], // Death Valley
  [-116.6, 32.4, -115, 33.9], // Salton Trough
].map(([west, south, east, north]) => [project([west, north]), project([east, south])])
/** Contour spacing in meters by tile level. Every fifth line is stronger. */
const CONTOURS: Record<number, number> = { 10: 200, 11: 100, 12: 50 }

/** Terrarium pixels to meters. */
export function elevations(pixels: Uint8ClampedArray) {
  const heights = new Float32Array(pixels.length / 4)
  for (let i = 0; i < heights.length; i++)
    heights[i] = pixels[4 * i] * 256 + pixels[4 * i + 1] + pixels[4 * i + 2] / 256 - 32768
  return heights
}

/** `land` gives the share of land at a pixel. Without it, everything above sea level is land. */
export function shade(
  heights: Float32Array,
  size: number,
  { z, x, y }: { z: number; x: number; y: number },
  land?: (col: number, row: number) => number,
) {
  const pixels = new Uint8ClampedArray(size * size * 4),
    unit = WORLD / 2 ** z / size
  const lift = 4 * 2 ** (-0.3 * (z - 6)),
    spacing = CONTOURS[z]
  const dry = DRY.some(
    ([a, b]) => (x + 1) * size * unit > a.x && x * size * unit < b.x && (y + 1) * size * unit > a.y && y * size * unit < b.y,
  )
  for (let row = 0; row < size; row++) {
    const run = meters((y * size + row + 0.5) * unit) * unit
    // At the edge of a tile the slope comes from the last two pixels inside it.
    const up = row ? -size : 0,
      down = row < size - 1 ? size : 0,
      tall = down - up === 2 * size ? 2 : 1
    for (let col = 0; col < size; col++) {
      const i = row * size + col,
        h = heights[i]
      const cover = land ? land(col, row) : h > 0 || dry ? 1 : 0
      const k = 4 * i
      pixels[k + 3] = 255
      if (!cover) {
        for (let c = 0; c < 3; c++) pixels[k + c] = SEA[c]
        continue
      }
      const left = col ? -1 : 0,
        right = col < size - 1 ? 1 : 0
      const east = (heights[i + right] - heights[i + left]) / (right - left),
        south = (heights[i + down] - heights[i + up]) / tall
      const dx = (lift * east) / run,
        dy = (lift * south) / run
      // Light from the north-west, 45 degrees up.
      const light = ((dx + dy) / 2 + Math.SQRT1_2) / Math.hypot(dx, dy, 1),
        // High country keeps gaining light, but slower, so that western summits do not turn white.
        km = 2.2 * Math.tanh(Math.max(0, h) / 2600)
      let tone = -220 * light + 288 * light ** 2 + 16 * km * light + 4.4 * km ** 2
      if (spacing) {
        const slope = Math.hypot(east, south),
          line = Math.round(h / spacing),
          distance = Math.abs(h - line * spacing) / Math.max(slope, spacing / 40)
        if (distance < 1) tone += (line % 5 ? 20 : 38) * (1 - distance)
      }
      // Slopes in the light turn toward peach, and those in the shade toward violet.
      const warm = tone > 0 ? [1.18, 1, 0.84] : [0.92, 1.14, 0.8]
      for (let c = 0; c < 3; c++)
        pixels[k + c] = SEA[c] + ([59 + 26 * km, 79 + 17.7 * km, 96 + 27 * km][c] + tone * warm[c] - SEA[c]) * cover
    }
  }
  return pixels
}
