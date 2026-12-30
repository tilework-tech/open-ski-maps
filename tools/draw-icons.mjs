// Draws the app icons in web/public/icons from the favicon. Run it after changing the favicon.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createCanvas, loadImage } from '@napi-rs/canvas'

const site = new URL('../web/public/', import.meta.url)
const favicon = readFileSync(new URL('favicon.svg', site), 'utf8')
// Phones cut their own shape out of an icon, so theirs has no round corners.
const square = favicon.replace(' rx="7"', '').replace(/v0a7 7 0 0 1-7 7H7a7 7 0 0 1-7-7Z/, 'v7H0Z')
if (square === favicon) throw new Error('The favicon has another shape now')

mkdirSync(new URL('icons/', site), { recursive: true })
for (const [name, size, svg] of [
  ['icon-192', 192, favicon],
  ['icon-512', 512, favicon],
  ['maskable-512', 512, square],
  ['apple-touch-icon', 180, square],
]) {
  const canvas = createCanvas(size, size)
  const image = await loadImage(Buffer.from(svg.replace('<svg ', `<svg width="${size}" height="${size}" `)))
  canvas.getContext('2d').drawImage(image, 0, 0, size, size)
  writeFileSync(new URL(`icons/${name}.png`, site), canvas.toBuffer('image/png'))
}
