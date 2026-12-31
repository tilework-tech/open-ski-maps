// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { MountainRegistry, broadRegions, regions } from '../src/registry'
import names from '../../mountains/regions.json'

const live = MountainRegistry.filter((m) => m.status === 'live')
const html = readFileSync('web/index.html', 'utf8')

// happy-dom has no layout, so the map gets its size and its resize signal here.
let resized: () => void
beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resized = callback
      }
      observe() {}
    },
  )
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.doUnmock('../../mountains/index.json')
  vi.resetModules()
})

async function open(width: number, height: number) {
  document.body.innerHTML = html.match(/<body>([\s\S]*)<\/body>/)![1]
  const root = document.querySelector<HTMLElement>('#atlas')!
  Object.defineProperty(root, 'clientWidth', { value: width })
  Object.defineProperty(root, 'clientHeight', { value: height })
  const { atlas } = await import('../src/atlas')
  const chosen: string[] = []
  const { focus } = atlas(
    root,
    (m) => chosen.push(m.slug),
    (region) => focus(region, false),
  )
  resized()
  const land = root.querySelector('#land g')!
  const buttons = () =>
    [...root.querySelectorAll<HTMLElement>('#pins button')].map((node) => ({
      node,
      label: node.getAttribute('aria-label')!,
      x: parseFloat(node.style.left),
      y: parseFloat(node.style.top),
    }))
  const named = (name: string) =>
    buttons().find(({ label }) =>
      label.includes(' mountains · ')
        ? label.split(' · ')[1].split(', ').includes(name)
        : label.startsWith(name + ' · '),
    )
  /** Click clusters apart until this mountain stands alone. */
  const alone = (m: { name: string; region: string }) => {
    focus(m.region, false)
    let pin = named(m.name)!
    for (let i = 0; i < 10 && !pin.label.startsWith(m.name + ' · '); i++) {
      pin.node.click()
      pin = named(m.name)!
      expect(pin, m.name).toBeDefined()
    }
    expect(pin.label.startsWith(m.name + ' · '), m.name).toBe(true)
    return pin
  }
  /** Undo the camera: where among the outlines a point of the screen lies. */
  const ground = ({ x, y }: { x: number; y: number }) => {
    const [, tx, ty, z] = land.getAttribute('transform')!.match(/translate\((.+),(.+)\) scale\((.+)\)/)!.map(Number)
    return { x: (x - tx) / z, y: (y - ty) / z }
  }
  const [zoomIn, zoomOut, fitAll] = ['Zoom in', 'Zoom out', 'Fit all mountains'].map(
    (label) => root.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!,
  )
  const miles = () => parseFloat(root.querySelector('.scale')!.textContent!)
  const wheel = (deltaY: number) => {
    const event = new WheelEvent('wheel', { deltaY, cancelable: true })
    // happy-dom leaves out where the pointer is.
    Object.defineProperties(event, { clientX: { value: width / 2 }, clientY: { value: height / 2 } })
    root.dispatchEvent(event)
  }
  const key = (key: string) => root.dispatchEvent(new KeyboardEvent('keydown', { key }))
  return { root, focus, chosen, named, buttons, alone, ground, zoomIn, zoomOut, fitAll, miles, wheel, key }
}
/** The path data of an outline as rings of points. */
const rings = (d: string) =>
  d
    .split('M')
    .filter(Boolean)
    .map((ring) => {
      const [first, ...steps] = ring.replace('z', '').split(/l| /).map((pair) => pair.split(',').map(Number))
      let [x, y] = first
      return [first, ...steps.map(([dx, dy]) => [(x += dx), (y += dy)])]
    })
const holds = (shape: number[][][], p: { x: number; y: number }) => {
  let within = false,
    nearest = Infinity
  for (const ring of shape)
    ring.forEach(([x, y], i) => {
      const [u, v] = ring[(i + 1) % ring.length]
      if (y > p.y !== v > p.y && p.x < ((u - x) * (p.y - y)) / (v - y) + x) within = !within
      const along = ((p.x - x) * (u - x) + (p.y - y) * (v - y)) / ((u - x) ** 2 + (v - y) ** 2 || 1)
      const t = Math.max(0, Math.min(1, along))
      nearest = Math.min(nearest, Math.hypot(x + t * (u - x) - p.x, y + t * (v - y) - p.y))
    })
  return { within, nearest }
}
/** One long task would keep every pin that it replaces in memory until it ends. */
const breathe = () => new Promise((resolve) => setTimeout(resolve))
/** Outlines are drawn in the pixels of the closest zoom, 12. */
const WORLD = 256 * 2 ** 12
const sizes = { desktop: [1266, 648], laptop: [1266, 576], phone: [355, 565] } as const

for (const [device, [width, height]] of Object.entries(sizes)) {
  // The three zoom buttons stand in the top right corner, 43 pixels each.
  const [margin, top] = device === 'phone' ? [9, 10] : [18, 18]
  const underZoom = (p: { x: number; y: number }) => p.x > width - margin - 43 - 12 && p.y < top + 131 + 12
  const inside = (p: { x: number; y: number }) =>
    p.x >= 15 && p.x <= width - 15 && p.y >= 15 && p.y <= height - 15 && !underZoom(p)

  test(`all regions show every live mountain on a ${device}, inside the world`, async () => {
    const map = await open(width, height)
    for (const m of live) {
      const pin = map.named(m.name)
      expect(pin, m.name).toBeDefined()
      expect(inside(pin!), m.name).toBe(true)
    }
    const [topLeft, bottomRight] = [map.ground({ x: 0, y: 0 }), map.ground({ x: width, y: height })]
    expect(Math.min(topLeft.x, topLeft.y)).toBeGreaterThanOrEqual(-0.01)
    expect(Math.max(bottomRight.x, bottomRight.y)).toBeLessThanOrEqual(WORLD)
  })
  const places = [...Object.keys(regions).map((code) => [code, [code]] as const), ...Object.entries(broadRegions)]
  test.each(places)(
    `region %s shows each of its mountains on a ${device}, with some country around them`,
    async (place, codes) => {
      const map = await open(width, height)
      map.focus(place, false)
      for (const m of live.filter((m) => codes.includes(m.region))) {
        const pin = map.named(m.name)
        expect(pin, m.name).toBeDefined()
        expect(inside(pin!), m.name).toBe(true)
      }
      const miles = parseFloat(map.root.querySelector('.scale')!.textContent!)
      expect(miles).toBeGreaterThan(3)
    },
  )
}
test('the map shows names, pins and its controls, without a key to statuses', async () => {
  const { root } = await open(...sizes.desktop)
  expect(root.textContent).not.toMatch(/3D Live|Queued|Planned/)
  for (const label of ['Zoom in', 'Zoom out', 'Fit all mountains', 'Map scale'])
    expect(root.querySelector(`[aria-label="${label}"]`), label).not.toBeNull()
})
test('the map outlines every state and province, whether or not it has mountains yet', async () => {
  const { root } = await open(...sizes.desktop)
  for (const [code, name] of Object.entries(names)) {
    const outline = root.querySelector(`path[data-code="${code}"]`)?.getAttribute('d')
    expect(outline, name).toBeDefined()
  }
  for (const [code, lon, lat] of [
    ['UT', -111.89, 40.76],
    ['CO', -104.99, 39.74],
    ['WA', -120.5, 46.6],
    ['AK', -147.72, 64.84],
    ['BC', -119.49, 49.88],
    ['TN', -86.78, 36.16],
  ] as const) {
    const at = { x: ((lon + 180) / 360) * WORLD, y: ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * WORLD }
    for (const other of Object.keys(names)) {
      const { within } = holds(rings(root.querySelector(`path[data-code="${other}"]`)!.getAttribute('d')!), at)
      expect(within, `${code} in ${other}`).toBe(other === code)
    }
  }
})
test.each([
  ['Maine', -69.2, 45.4],
  ['Utah', -111.6, 39.4],
  ['Washington', -120.4, 47.4],
  ['Alaska', -152, 64.5],
  ['British Columbia', -124.5, 54],
])('panning and zooming to %s names it', async (name, lon, lat) => {
  const map = await open(...sizes.desktop)
  const [width, height] = sizes.desktop
  const x = ((lon + 180) / 360) * WORLD,
    y = ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * WORLD
  let last = ''
  for (let i = 0; i < 300; i++) {
    const { x: cx, y: cy } = map.ground({ x: width / 2, y: height / 2 })
    // The edge of the map can stop it short of the place.
    if (last === `${cx} ${cy}`) break
    last = `${cx} ${cy}`
    const step = 80 / Number(map.root.querySelector('#land g')!.getAttribute('transform')!.match(/scale\((.+)\)/)![1])
    if (Math.abs(x - cx) <= step && Math.abs(y - cy) <= step) break
    if (Math.abs(x - cx) > step) map.key(x > cx ? 'ArrowRight' : 'ArrowLeft')
    if (Math.abs(y - cy) > step) map.key(y > cy ? 'ArrowDown' : 'ArrowUp')
  }
  const named = () => [...map.root.querySelectorAll<HTMLElement>('#names .state')].filter((n) => !n.hidden).map((n) => n.textContent)
  let seen = named()
  for (let i = 0; i < 4; i++, seen = [...seen, ...named()]) map.key('+')
  expect(seen).toContain(name)
})
test('a broad region outlines all of its states', async () => {
  const map = await open(...sizes.desktop)
  map.focus('Rockies & Southwest', false)
  const outlined = [...map.root.querySelectorAll('path.selected')].map((path) => path.getAttribute('data-region'))
  expect(outlined.sort()).toEqual([...broadRegions['Rockies & Southwest']].sort())
})
test('zooming in stops where the terrain is still sharp, by button, key and wheel', async () => {
  const map = await open(...sizes.desktop)
  map.focus('VT', false)
  for (let i = 0; i < 20 && !map.zoomIn.disabled; i++) map.zoomIn.click()
  expect(map.zoomIn.disabled).toBe(true)
  expect(map.zoomOut.disabled).toBe(false)
  // Zoom 12 is the last level that terrain tiles cover worldwide: 27 meters a pixel in Vermont.
  const closest = map.miles()
  expect((closest * 1609) / 80).toBeGreaterThan(25)
  expect((closest * 1609) / 80).toBeLessThan(31)
  map.key('+')
  for (let i = 0; i < 5; i++) map.wheel(-500)
  expect(map.miles()).toBe(closest)
  map.zoomOut.click()
  expect(map.zoomIn.disabled).toBe(false)
  expect(map.miles()).toBeGreaterThan(closest)
})
test('zooming out stops at the world, and fitting all mountains comes back', async () => {
  const map = await open(...sizes.desktop)
  const all = map.miles()
  for (let i = 0; i < 20 && !map.zoomOut.disabled; i++) map.zoomOut.click()
  expect(map.zoomOut.disabled).toBe(true)
  expect(map.zoomIn.disabled).toBe(false)
  const widest = map.miles()
  expect(widest).toBeGreaterThan(all)
  map.wheel(500)
  expect(map.miles()).toBe(widest)
  // The world fills the width of the map.
  expect(map.ground({ x: 0, y: 0 }).x).toBeCloseTo(0, 0)
  expect(map.ground({ x: sizes.desktop[0], y: 0 }).x / WORLD).toBeCloseTo(1, 3)
  map.fitAll.click()
  expect(map.miles()).toBe(all)
})

/** A catalog that also holds these mountains, given as slug, region and center. */
async function withMountains(...added: [string, string, number, number][]) {
  vi.resetModules()
  const { default: index } = await vi.importActual<{ default: object[] }>('../../mountains/index.json')
  const [first] = index
  vi.doMock('../../mountains/index.json', () => ({
    default: [
      ...index,
      ...added.map(([slug, region, lon, lat]) => ({ ...first, slug, name: slug, region, state: region, center: [lon, lat] })),
    ],
  }))
  return import('../src/registry')
}
const west: [string, string, number, number][] = [
  ['brian-head', 'UT', -112.843, 37.702],
  ['vail', 'CO', -106.355, 39.606],
  ['stevens', 'WA', -121.09, 47.745],
  ['alyeska', 'AK', -149.098, 60.96],
  ['whistler', 'BC', -122.957, 50.115],
]
test('mountains in new states bring their own region, and the map fits from coast to coast', async () => {
  const registry = await withMountains(...west)
  expect(Object.values(registry.regions)).toEqual(
    expect.arrayContaining(['Vermont', 'Utah', 'Colorado', 'Washington', 'Alaska', 'British Columbia']),
  )
  for (const [width, height] of Object.values(sizes)) {
    const map = await open(width, height)
    for (const m of registry.MountainRegistry) {
      const pin = map.named(m.name)
      expect(pin, m.name).toBeDefined()
      expect(pin!.x > 0 && pin!.x < width && pin!.y > 0 && pin!.y < height, m.name).toBe(true)
    }
    for (const [slug, region] of west) {
      const pin = map.alone({ name: slug, region })
      expect(holds(rings(map.root.querySelector(`path[data-region="${region}"]`)!.getAttribute('d')!), map.ground(pin)).within).toBe(true)
    }
  }
})
test('mountains side by side can still be told apart at the closest zoom', async () => {
  await withMountains(['twin-one', 'UT', -111.638, 40.588], ['twin-two', 'UT', -111.6379, 40.588], ['twin-three', 'UT', -111.638, 40.5881])
  const map = await open(...sizes.phone)
  for (const name of ['twin-one', 'twin-two', 'twin-three']) {
    const pin = map.alone({ name, region: 'UT' })
    for (const other of map.buttons()) if (other.node !== pin.node) expect(Math.hypot(other.x - pin.x, other.y - pin.y)).toBeGreaterThanOrEqual(30)
    pin.node.click()
    expect(map.chosen.at(-1)).toBe(name)
  }
})
test('zooming in on any mountain ends at its own pin, which opens it', { timeout: 60_000 }, async () => {
  const map = await open(...sizes.phone)
  for (const m of live) {
    await breathe()
    map.alone(m).node.click()
    expect(map.chosen.at(-1)).toBe(m.slug)
  }
})
test('each pin stands in or beside the outline of its own state or province', { timeout: 60_000 }, async () => {
  const map = await open(...sizes.desktop)
  for (const m of live) {
    await breathe()
    const p = map.ground(map.alone(m))
    const outline = map.root.querySelector(`path[data-region="${m.region}"]`)!.getAttribute('d')!
    const { within, nearest } = holds(rings(outline), p)
    // The outlines are simplified, and Catamount lies on a state line. 80 pixels are 2 km.
    expect(within || nearest < 80, `${m.name} in ${m.region}`).toBe(true)
  }
})
