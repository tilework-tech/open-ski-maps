import outlines from './outlines.json'
import { WORLD } from './mercator'
import { LAND, SEA } from './shade'
import { MAX_ZOOM, baked, hasLand, parent, tilesFor, type Tile, type View } from './tiles'
import type { Reply, Request } from './terrain.worker'
import { disconnected } from './offline'

/** Painted tiles take a megabyte each. */
const KEEP = 90
/** Tiles on their way at the same time. */
const BUSY = 8
/** After failures, leave the terrain service alone for a while. */
const PAUSE = 30_000

const key = ({ z, x, y }: Tile) => `${z}/${x}/${y}`
type Loaded = { image: CanvasImageSource; width: number; height: number; close?: () => void }

/** Draws the relief under the pins. Calls `changed` whenever another tile has arrived. */
export function basemap(canvas: HTMLCanvasElement, changed: () => void) {
  const context = canvas.getContext('2d', { alpha: false })
  const loaded = new Map<string, Loaded>(),
    // The number of the request that each tile waits for. A tile can be cancelled and asked for again.
    loading = new Map<string, number>(),
    failed = new Map<string, number>()
  // The sandboxed preview has no network.
  let live = import.meta.env.MODE !== 'artifact',
    worker: Worker | undefined,
    misses = 0,
    requests = 0,
    retry = 0
  let land: Path2D | undefined

  const resting = (id: string) => performance.now() - (failed.get(id) ?? -PAUSE) < PAUSE
  function failure(id: string) {
    failed.set(id, performance.now())
    misses++
    retry ||= window.setTimeout(again, PAUSE)
  }
  /** Ask once more, unless nobody is looking. */
  function again() {
    retry = document.hidden || !canvas.clientWidth ? window.setTimeout(again, PAUSE) : 0
    if (retry) return
    // Tiles of nothing but sea stay as they are.
    for (const [id, at] of failed) if (at < Infinity) failed.delete(id)
    changed()
  }
  function offline() {
    live = false
    for (const id of loading.keys()) if (!shipped(id)) loading.delete(id)
    changed()
  }
  function start() {
    worker = new Worker(new URL('./terrain.worker.ts', import.meta.url), { type: 'module' })
    worker.onerror = offline
    worker.onmessage = ({ data }: MessageEvent<Reply>) => {
      if ('unusable' in data) return offline()
      const { id, request, image, sea } = data
      // An answer to a request that was cancelled.
      if (loading.get(id) !== request) return image?.close()
      loading.delete(id)
      if (image) {
        misses = 0
        loaded.set(id, { image, width: image.width, height: image.height, close: () => image.close() })
      } else if (sea) failed.set(id, Infinity)
      else failure(id)
      changed()
    }
  }
  function load(tile: Tile) {
    const id = key(tile),
      address = baked(tile)
    if (loaded.has(id) || loading.has(id) || resting(id)) return
    if (address) {
      const image = new Image()
      loading.set(id, 0)
      image.onload = () => {
        loading.delete(id)
        loaded.set(id, { image, width: image.naturalWidth, height: image.naturalHeight })
        changed()
      }
      image.onerror = () => {
        loading.delete(id)
        failure(id)
        changed()
      }
      image.src = address
    } else if (live && [...loading.values()].filter(Boolean).length < BUSY) {
      // A service that is down is left alone until the pause is over.
      if (misses >= BUSY && retry) return
      loading.set(id, ++requests)
      if (!worker) start()
      worker!.postMessage({ ...tile, id, request: requests } satisfies Request)
    }
  }
  const shipped = (id: string) => {
    const [z, x, y] = id.split('/').map(Number)
    return !!baked({ z, x, y })
  }
  /** Bring the tiles of a view, the middle first, and drop requests for others. */
  function want(view: View) {
    const tiles = tilesFor(view, { live, offline: disconnected() }).filter((tile) => baked(tile) || hasLand(tile))
    const ids = new Set(tiles.map(key))
    for (const [id, request] of loading)
      if (request && !ids.has(id)) {
        loading.delete(id)
        worker!.postMessage({ cancel: request } satisfies Request)
      }
    const size = (z: number) => WORLD / 2 ** z
    const far = ({ z, x, y }: Tile) => Math.hypot((x + 0.5) * size(z) - view.x, (y + 0.5) * size(z) - view.y)
    for (const tile of tiles.sort((a, b) => far(a) - far(b))) {
      // Something to show at once, while the tile itself is on its way.
      let shown = tile
      while (!baked(shown)) shown = parent(shown)
      load(shown)
      load(tile)
    }
    canvas.dataset.loading = String(loading.size > 0)
  }
  function draw(view: View, moving: boolean) {
    if (!context) return
    const ratio = Math.min(view.ratio, 2),
      width = Math.round(view.width * ratio),
      height = Math.round(view.height * ratio)
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height })
    if (!moving) want(view)
    context.fillStyle = `rgb(${SEA})`
    context.fillRect(0, 0, width, height)
    const across = (v: number) => Math.round((v - view.x) * view.scale * ratio + width / 2),
      down = (v: number) => Math.round((v - view.y) * view.scale * ratio + height / 2)

    // The best that is here for each tile: itself, or the part of a larger one.
    let stretch = Infinity
    const drawn: { tile: Tile; from: Tile; id: string }[] = []
    for (const tile of tilesFor(view, { live })) {
      if (!baked(tile) && !hasLand(tile)) continue
      let from = tile
      while (from.z && !loaded.has(key(from))) from = parent(from)
      const id = key(from)
      if (!loaded.has(id)) continue
      drawn.push({ tile, from, id })
      stretch = Math.min(stretch, ((WORLD / 2 ** from.z) * view.scale) / 512)
    }
    for (const { tile, from, id } of drawn) {
      const source = loaded.get(id)!,
        parts = 2 ** (tile.z - from.z),
        [w, h] = [source.width / parts, source.height / parts],
        size = WORLD / 2 ** tile.z
      const [left, top] = [across(tile.x * size), down(tile.y * size)]
      context.drawImage(
        source.image,
        (tile.x - from.x * parts) * w,
        (tile.y - from.y * parts) * h,
        w,
        h,
        left,
        top,
        across((tile.x + 1) * size) - left,
        down((tile.y + 1) * size) - top,
      )
      // The most recently used stay.
      loaded.delete(id)
      loaded.set(id, source)
    }
    // Rather plain land with sharp borders than a blurred picture, when nothing better will come.
    const waiting = live && !disconnected() && misses < BUSY && (moving || loading.size > 0)
    const plain = !drawn.length || waiting ? 0 : Math.max(0, Math.min(1, Math.log2(stretch) - 1))
    if (plain) {
      land ??= new Path2D(Object.values(outlines.areas).join('') + outlines.mexico)
      const scale = (view.scale * ratio) / 2 ** MAX_ZOOM
      context.globalAlpha = plain
      context.setTransform(scale, 0, 0, scale, width / 2 - view.x * view.scale * ratio, height / 2 - view.y * view.scale * ratio)
      context.fillStyle = `rgb(${LAND})`
      context.fill(land)
      context.resetTransform()
      context.globalAlpha = 1
    }
    for (const [id, tile] of loaded) {
      if (loaded.size <= KEEP) break
      if (drawn.some((d) => d.id === id)) continue
      tile.close?.()
      loaded.delete(id)
    }
  }
  // Sharper tiles come with the connection, and none are asked for without it.
  for (const event of ['online', 'offline']) window.addEventListener(event, changed)
  return { draw, want }
}
