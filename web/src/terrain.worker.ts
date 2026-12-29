// Fetches elevation tiles and paints them, away from the page so that panning stays smooth.
import lakes from './lakes.json'
import { MAX_ZOOM, type Tile } from './tiles'
import { SEA, elevations, shade } from './shade'

export type Request = (Tile & { id: string; request: number }) | { cancel: number }
/** Without an image the tile failed, or holds nothing but sea. */
export type Reply = { id: string; request: number; image?: ImageBitmap; sea?: boolean } | { unusable: true }

const SIZE = 512
/** A stalled tile must not block the others. */
const PATIENCE = 15_000
const send = (reply: Reply, transfer: Transferable[] = []) =>
  (self as unknown as { postMessage(reply: Reply, transfer: Transferable[]): void }).postMessage(reply, transfer)
const running = new Map<number, AbortController>()
const context = globalThis.OffscreenCanvas
  ? new OffscreenCanvas(SIZE, SIZE).getContext('2d', { willReadFrequently: true })
  : null

/** Some browsers change canvas pixels to stop fingerprinting. In an elevation tile that means false cliffs. */
function faithful() {
  if (!context) return false
  const sample = context.createImageData(SIZE, 8)
  for (let i = 0; i < sample.data.length; i++) sample.data[i] = i % 4 === 3 ? 255 : (i * 37) % 251
  context.putImageData(sample, 0, 0)
  const read = context.getImageData(0, 0, SIZE, 8).data
  return sample.data.every((v, i) => v === read[i])
}
const usable = faithful()
if (!usable) send({ unusable: true })

const paths = new Map<number, Path2D>()
function drawLakes({ z, x, y }: Tile) {
  // Outlines count in pixels of zoom 12, where a tile of level 12 is 256 wide.
  const span = 256 * 2 ** (MAX_ZOOM - z),
    [left, top] = [x * span, y * span]
  context!.setTransform(SIZE / span, 0, 0, SIZE / span, (-left * SIZE) / span, (-top * SIZE) / span)
  context!.fillStyle = `rgb(${SEA})`
  lakes.forEach(({ box: [west, north, east, south], d }, i) => {
    if (east < left || west > left + span || south < top || north > top + span) return
    if (!paths.has(i)) paths.set(i, new Path2D(d))
    context!.fill(paths.get(i)!, 'evenodd')
  })
  context!.resetTransform()
}
async function paint(tile: Tile, signal: AbortSignal) {
  const response = await fetch(`https://tiles.mapterhorn.com/${tile.z}/${tile.x}/${tile.y}.webp`, { signal })
  if (response.status === 404) return
  if (!response.ok) throw new Error('Terrain tile answered ' + response.status)
  // Any color correction would move mountains.
  const source = await createImageBitmap(await response.blob(), {
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
  })
  // Nothing waits from here on, so tiles can share one canvas.
  context!.drawImage(source, 0, 0, SIZE, SIZE)
  source.close()
  const drawn = context!.getImageData(0, 0, SIZE, SIZE)
  drawn.data.set(shade(elevations(drawn.data), SIZE, tile))
  context!.putImageData(drawn, 0, 0)
  drawLakes(tile)
  return context!.canvas.transferToImageBitmap()
}
self.onmessage = async ({ data }: MessageEvent<Request>) => {
  if ('cancel' in data) {
    running.get(data.cancel)?.abort()
    return
  }
  if (!usable) return
  const { id, request, ...tile } = data
  const control = new AbortController()
  running.set(request, control)
  const late = setTimeout(() => control.abort(), PATIENCE)
  try {
    const image = await paint(tile, control.signal)
    send({ id, request, image, sea: !image }, image ? [image] : [])
  } catch {
    // The page draws a coarser tile instead, and asks again later.
    send({ id, request })
  } finally {
    clearTimeout(late)
    running.delete(request)
  }
}
