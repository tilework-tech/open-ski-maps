// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { MountainRegistry, regions } from '../src/registry'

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
afterEach(() => vi.unstubAllGlobals())

async function open(width: number, height: number) {
  document.body.innerHTML = html.match(/<body>([\s\S]*)<\/body>/)![1]
  const root = document.querySelector<HTMLElement>('#atlas')!
  Object.defineProperty(root, 'clientWidth', { value: width })
  Object.defineProperty(root, 'clientHeight', { value: height })
  const { atlas } = await import('../src/atlas')
  const chosen: string[] = []
  const focus = atlas(
    root,
    (m) => chosen.push(m.slug),
    () => {},
  )
  resized()
  const land = root.querySelector<HTMLElement>('#land')!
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
  /** Undo the camera: where on the relief image a point of the screen lies. */
  const ground = ({ x, y }: { x: number; y: number }) => {
    const [, tx, ty, z] = land.style.transform.match(/translate\((.+)px,(.+)px\) scale\((.+)\)/)!.map(Number)
    return { x: (x - tx) / z, y: (y - ty) / z }
  }
  const [, , imageWidth, imageHeight] = land.querySelector('svg')!.getAttribute('viewBox')!.split(' ').map(Number)
  return { root, focus, chosen, named, alone, ground, image: { width: imageWidth, height: imageHeight } }
}
/** One long task would keep every pin that it replaces in memory until it ends. */
const breathe = () => new Promise((resolve) => setTimeout(resolve))
const sizes = { desktop: [1266, 648], laptop: [1266, 576], phone: [355, 565] } as const

for (const [device, [width, height]] of Object.entries(sizes)) {
  // The three zoom buttons stand in the top right corner, 43 pixels each.
  const [margin, top] = device === 'phone' ? [9, 10] : [18, 18]
  const underZoom = (p: { x: number; y: number }) => p.x > width - margin - 43 - 12 && p.y < top + 131 + 12
  const inside = (p: { x: number; y: number }) =>
    p.x >= 15 && p.x <= width - 15 && p.y >= 15 && p.y <= height - 15 && !underZoom(p)

  test(`all regions show every live mountain on a ${device}, with relief from edge to edge`, async () => {
    const map = await open(width, height)
    for (const m of live) {
      const pin = map.named(m.name)
      expect(pin, m.name).toBeDefined()
      expect(inside(pin!), m.name).toBe(true)
    }
    const [topLeft, bottomRight] = [map.ground({ x: 0, y: 0 }), map.ground({ x: width, y: height })]
    expect(Math.min(topLeft.x, topLeft.y)).toBeGreaterThanOrEqual(-0.01)
    expect(bottomRight.x).toBeLessThanOrEqual(map.image.width + 0.01)
    expect(bottomRight.y).toBeLessThanOrEqual(map.image.height + 0.01)
  })
  test.each(Object.entries(regions))(
    `region %s shows each of its mountains on a ${device}, with some country around them`,
    async (code) => {
      const map = await open(width, height)
      map.focus(code, false)
      for (const m of live.filter((m) => m.region === code)) {
        const pin = map.named(m.name)
        expect(pin, m.name).toBeDefined()
        expect(inside(pin!), m.name).toBe(true)
      }
      const miles = parseFloat(map.root.querySelector('.scale')!.textContent!)
      expect(miles).toBeGreaterThan(3)
    },
  )
}
test('the map names every region', async () => {
  const { root } = await open(...sizes.desktop)
  const names = [...root.querySelectorAll('#names .state')].map((node) => node.textContent)
  expect(names.sort()).toEqual(Object.values(regions).sort())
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
    expect(outline, 'every border closes').toMatch(/^(M[^MZ]+Z)+$/)
    const rings = outline
      .split('M')
      .filter(Boolean)
      .map((ring) => ring.replace('Z', '').split('L').map((pair) => pair.split(',').map(Number)))
    let within = false,
      nearest = Infinity
    for (const ring of rings)
      ring.forEach(([x, y], i) => {
        const [u, v] = ring[(i + 1) % ring.length]
        if (y > p.y !== v > p.y && p.x < ((u - x) * (p.y - y)) / (v - y) + x) within = !within
        const along = ((p.x - x) * (u - x) + (p.y - y) * (v - y)) / ((u - x) ** 2 + (v - y) ** 2 || 1)
        const t = Math.max(0, Math.min(1, along))
        nearest = Math.min(nearest, Math.hypot(x + t * (u - x) - p.x, y + t * (v - y) - p.y))
      })
    // The outlines are simplified, and Catamount lies on a state line.
    expect(within || nearest < 6, `${m.name} in ${m.region}`).toBe(true)
  }
})
