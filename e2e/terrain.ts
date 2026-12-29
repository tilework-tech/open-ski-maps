import type { Page } from '@playwright/test'
import { PNG } from 'pngjs'

/** Where the explorer gets elevation tiles. */
export const TERRAIN = /^https:\/\/tiles\.mapterhorn\.com\//
/** Every invented tile holds ridges this many texels apart, so a screenshot shows how far it is stretched. */
const RIDGE = 16

const tile = (z: number) => {
  const png = new PNG({ width: 512, height: 512 })
  for (let y = 0; y < 512; y++)
    for (let x = 0; x < 512; x++) {
      // As steep at every level, and always between two contour lines, which would count as ridges.
      const meters = 32768 + 1510 + Math.abs((x % RIDGE) - RIDGE / 2) * 2.5 * 2 ** (12 - z)
      png.data.set([meters >> 8, meters & 255, (meters % 1) * 256, 255], 4 * (y * 512 + x))
    }
  return PNG.sync.write(png)
}
const bodies = new Map<number, Buffer>()

/** Answers for the terrain service, so that tests need no network and stay polite. Returns the tiles asked for. */
export async function terrainTiles(page: Page) {
  const asked: { z: number; x: number; y: number }[] = []
  await page.route(TERRAIN, (route) => {
    const [z, x, y] = new URL(route.request().url()).pathname.match(/\d+/g)!.map(Number)
    asked.push({ z, x, y })
    if (!bodies.has(z)) bodies.set(z, tile(z))
    return route.fulfill({
      body: bodies.get(z),
      contentType: 'image/png',
      headers: { 'access-control-allow-origin': '*' },
    })
  })
  return asked
}
/** How many device pixels each terrain sample covers, measured from the ridges in the drawn map. */
export const stretch = (page: Page) =>
  page.locator('#relief').evaluate((node, ridge) => {
    const canvas = node as HTMLCanvasElement,
      context = canvas.getContext('2d')!
    // The middle of several rows. The typical distance between ridge tops leaves out lakes and tile edges.
    const gaps: number[] = []
    for (let row = 0.3; row < 0.7; row += 0.04) {
      const { data } = context.getImageData(0, Math.floor(canvas.height * row), canvas.width, 1)
      const light = Array.from({ length: canvas.width }, (_, x) => data[4 * x] + data[4 * x + 1] + data[4 * x + 2])
      const rises = light.flatMap((v, x) => (x > 1 && v - light[x - 2] > 25 && !(light[x - 1] - light[x - 3] > 25) ? [x] : []))
      gaps.push(...rises.slice(1).map((x, i) => x - rises[i]))
    }
    return gaps.sort((a, b) => a - b)[gaps.length >> 1] / ridge
  }, RIDGE)
