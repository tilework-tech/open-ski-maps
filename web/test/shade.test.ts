import { expect, test } from 'vitest'
import { SEA, elevations, shade } from '../src/shade'

const SIZE = 64
const grid = (height: (x: number, y: number) => number) =>
  Float32Array.from({ length: SIZE * SIZE }, (_, i) => height(i % SIZE, Math.floor(i / SIZE)))
/** Tile 11/384/771 lies in Utah. */
const draw = (heights: Float32Array, z = 11, x = 384, y = 771) => {
  const pixels = shade(heights, SIZE, { z, x, y })
  return (col: number, row: number) => [...pixels.slice(4 * (row * SIZE + col), 4 * (row * SIZE + col) + 3)]
}
const light = (rgb: number[]) => rgb[0] + rgb[1] + rgb[2]

test('elevation tiles decode to meters, above and below the sea', () => {
  // 32768 + 1000.5 and 32768 - 86, in 256ths of a meter.
  expect([...elevations(new Uint8ClampedArray([131, 232, 128, 255, 127, 170, 0, 255]))]).toEqual([1000.5, -86])
})
test('slopes toward the north-west light catch it, and the far side falls into shadow', () => {
  const ridge = draw(grid((x, y) => 2003 - Math.abs(x + y - SIZE) * 40))
  const flat = draw(grid(() => 2003))
  expect(light(ridge(16, 16))).toBeGreaterThan(light(flat(16, 16)) + 20)
  expect(light(ridge(48, 48))).toBeLessThan(light(flat(48, 48)) - 20)
})
test('the sea is one flat color, and dry land below sea level is not sea', () => {
  const low = grid(() => -80)
  // The Pacific, far from California.
  expect(draw(low, 11, 290, 800)(30, 30)).toEqual(SEA)
  // Death Valley.
  expect(draw(low, 11, 359, 803)(30, 30)).not.toEqual(SEA)
})
test('close up, contour lines cross a steady slope at even steps', () => {
  const at = draw(
    grid((x) => 1010 + x * 5),
    12,
    768,
    1542,
  )
  const row = Array.from({ length: SIZE - 4 }, (_, i) => light(at(i + 2, 30)))
  // Contours are lighter than the slope on either side of them.
  const lines = row.flatMap((v, i) => (i && v - (row[i - 1] + row[i + 1]) / 2 > 6 ? [i] : []))
  expect(lines.length).toBeGreaterThan(2)
  const steps = lines.slice(1).map((v, i) => v - lines[i])
  expect(Math.max(...steps) - Math.min(...steps)).toBeLessThanOrEqual(1)
})
test('neighboring tiles meet as smoothly as pixels within a tile', () => {
  const hills = (x: number, y: number) => 1500 + 200 * Math.sin(x / 9) + 200 * Math.cos(y / 11)
  // The slopes run on under the seam, wherever it falls.
  for (const shift of [0, 7, 14, 21, 28]) {
    const left = draw(grid((x, y) => hills(x + shift, y)), 8, 48, 96),
      right = draw(
        grid((x, y) => hills(x + SIZE + shift, y)),
        8,
        49,
        96,
      )
    for (let row = 2; row < SIZE - 2; row++) {
      const seam = Math.abs(light(left(SIZE - 1, row)) - light(right(0, row)))
      const inside = [1, 2, 3].map((i) => Math.abs(light(left(SIZE - 1 - i, row)) - light(left(SIZE - 2 - i, row))))
      expect(seam).toBeLessThan(2.5 * Math.max(...inside) + 10)
    }
  }
})
