import outlines from './regions.json'
import { cluster, type Point } from './explorer'
import { MountainRegistry, regions, type Mountain } from './registry'
import { feet } from './directory'
import { icon } from './icons'

// Pixel space of the baked z7 Web Mercator mosaic, starting at tile 34/43.
const project = ([lon, lat]: number[]) => ({
  x: (((lon + 180) / 360) * 128 - 34) * 256,
  y: ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) * 64 - 43) * 256,
})
const points = MountainRegistry.map((m) => ({ ...project(m.center), m }))
const places: [string, number, number][] = [
  ['Québec', -73.03, 46.5],
  ['Maine', -68.7, 45.66],
  ['New York', -75.65, 43.03],
  ['Vermont', -72.64, 44.8],
  ['New Hampshire', -71.44, 43.55],
  ['Massachusetts', -71.55, 42.22],
  ['Montréal', -73.57, 45.5],
  ['Québec City', -71.21, 46.81],
  ['Boston', -71.06, 42.36],
  ['Portland', -70.25, 43.66],
  ['Albany', -73.76, 42.65],
  ['Burlington', -73.21, 44.48],
  ['Bangor', -68.77, 44.8],
  ['Ottawa', -75.69, 45.42],
  ['Toronto', -79.38, 43.65],
  ['Buffalo', -78.87, 42.89],
  ['New York City', -74, 40.71],
  ['Concord', -71.54, 43.21],
  ['Rutland', -72.97, 43.61],
  ['Hanover', -72.29, 43.7],
  ['Waterbury', -72.76, 44.34],
  ['Manchester', -73.05, 43.16],
]
const limit = (x: number, min: number, max: number) => Math.max(min, Math.min(x, max))
type Camera = Point & { z: number }
export function atlas(root: HTMLElement, choose: (m: Mountain) => void, regionChange: (r: string) => void) {
  const land = root.querySelector<HTMLElement>('#land')!,
    pins = root.querySelector<HTMLElement>('#pins')!,
    tip = root.querySelector<HTMLElement>('[role=tooltip]')!
  const scale = root.querySelector<HTMLElement>('.scale')!
  const svg = land.querySelector('svg')!
  for (const [state, d] of Object.entries(outlines)) {
    const region = ['MA', 'CT', 'RI'].includes(state) ? 'SNE' : state
    const path = document.createElementNS(svg.namespaceURI!, 'path')
    path.setAttribute('d', d)
    if (regions[region]) path.setAttribute('data-region', region)
    svg.append(path)
  }
  const labels = places.map(([name, lon, lat], i) => {
    const node = document.createElement('span')
    node.textContent = name
    if (i < 6) node.className = 'state'
    root.querySelector('#names')!.append(node)
    return { node, ...project([lon, lat]) }
  })
  let w = 0,
    h = 0,
    cam: Camera = { x: 0, y: 0, z: 1 },
    min = 1,
    frame = 0,
    active = ''
  const screen = (p: Point) => ({ x: (p.x - cam.x) * cam.z + w / 2, y: (p.y - cam.y) * cam.z + h / 2 })
  const fit = (ps: Point[]) => {
    const xs = ps.map((p) => p.x),
      ys = ps.map((p) => p.y)
    const l = Math.min(...xs),
      r = Math.max(...xs),
      t = Math.min(...ys),
      b = Math.max(...ys)
    return {
      x: (l + r) / 2,
      y: (t + b) / 2,
      z: Math.min(28, (w - 95) / Math.max(1, r - l), (h - 144) / Math.max(1, b - t)),
    }
  }
  function draw() {
    tip.hidden = true
    const { x, y } = screen({ x: 0, y: 0 })
    land.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + cam.z + ')'
    const miles =
      (80 * 69.09) / Math.cosh(Math.PI * (1 - (2 * (cam.y / 256 + 43)) / 128)) / ((cam.z * 32768) / 360)
    scale.textContent = (miles >= 10 ? Math.round(miles) : miles.toFixed(1)) + ' mi'
    const groups = cluster(
      points.map((p) => ({ ...screen(p), m: p.m })),
      w < 520 ? 44 : 51,
    )
    const visible = groups.filter((p) => p.x >= -15 && p.x < w + 15 && p.y >= -15 && p.y < h + 15)
    const occupied = visible.map((p) => ({ x: p.x, y: p.y, width: 48 }))
    function space(x: number, y: number, width: number) {
      if (
        x < width / 2 ||
        x > w - width / 2 ||
        y < 18 ||
        y > h - 16 ||
        occupied.some((p) => Math.abs(p.x - x) < (p.width + width) / 2 && Math.abs(p.y - y) < 34)
      )
        return false
      occupied.push({ x, y, width })
      return true
    }
    pins.replaceChildren(
      ...visible.map(({ x, y, members }) => {
        const b = document.createElement('button'),
          group = members.length > 1
        const m = members[0].m,
          live = members.some((p) => p.m.status === 'live')
        b.className =
          (group ? 'cluster' : 'pin') +
          ' ' +
          (live ? 'live' : members.some((p) => p.m.status === 'queued') ? 'queued' : 'planned')
        b.style.left = x + 'px'
        b.style.top = y + 'px'
        b.setAttribute(
          'aria-label',
          group
            ? members.length + ' mountains · ' + members.map((p) => p.m.name).join(', ')
            : m.name + ' · ' + (live ? '3D Live' : 'Contribute'),
        )
        b.innerHTML = group ? String(members.length) : icon('mountain')
        if (live || (!group && cam.z > min * 4)) {
          const labelName = group
            ? members.find((p) => p.m.status === 'live')!.m.name + ' +' + (members.length - 1)
            : m.name
          const width = 16 + labelName.length * 7
          if (space(x, y + 38, width) || space(x, y - 38, width)) {
            const label = document.createElement('span')
            label.textContent = labelName
            if (occupied.at(-1)!.y < y) label.className = 'above'
            b.append(label)
          }
        }
        const show = () => {
          tip.textContent = group
            ? members.length +
              ' mountains · Zoom in\n' +
              members
                .slice(0, 3)
                .map((p) => p.m.name)
                .join(', ') +
              (members.length > 3 ? '…' : '')
            : m.name +
              (live ? ' · 3D Live' : ' · Contribute') +
              '\n' +
              feet(m) +
              ' vertical · ' +
              m.trails +
              ' trails'
          tip.hidden = false
          tip.style.left = limit(x - tip.offsetWidth / 2, 8, w - tip.offsetWidth - 8) + 'px'
          tip.style.top = (y > tip.offsetHeight + 35 ? y - tip.offsetHeight - 28 : y + 28) + 'px'
        }
        b.onpointerenter = b.onfocus = show
        b.onpointerleave = b.onblur = () => (tip.hidden = true)
        b.onclick = () => {
          if (!group) {
            tip.hidden = true
            choose(m)
            return
          }
          fly({ x: cam.x + (x - w / 2) / cam.z, y: cam.y + (y - h / 2) / cam.z, z: cam.z * 2.15 })
        }
        return b
      }),
    )
    for (const { node, ...point } of labels) {
      const { x, y } = screen(point)
      node.hidden = !space(x, y, node.textContent!.length * (node.className ? 10 : 7) + 12)
      node.style.left = x + 'px'
      node.style.top = y + 'px'
    }
  }
  function bound(p: Camera) {
    const z = limit(p.z, min, 48)
    const clamp = (v: number, size: number, max: number) =>
      size / z > max ? max / 2 : limit(v, size / z / 2, max - size / z / 2)
    return { x: clamp(p.x, w, 2048), y: clamp(p.y, h, 1536), z }
  }
  function stop() {
    cancelAnimationFrame(frame)
    root.setAttribute('aria-busy', 'false')
  }
  function fly(target: Camera, animate = true) {
    stop()
    const from = cam,
      to = bound(target),
      start = performance.now()
    if (!animate || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      cam = to
      draw()
      return
    }
    root.setAttribute('aria-busy', 'true')
    function tick(now: number) {
      const k = limit((now - start) / 570, 0, 1),
        t = k * k * (3 - 2 * k)
      const z = from.z * (to.z / from.z) ** t
      const mix = from.z === to.z ? t : (1 - from.z / z) / (1 - from.z / to.z)
      cam = { x: from.x + (to.x - from.x) * mix, y: from.y + (to.y - from.y) * mix, z }
      draw()
      if (k < 1) frame = requestAnimationFrame(tick)
      else stop()
    }
    frame = requestAnimationFrame(tick)
  }
  function focus(region: string, animate = true) {
    active = region
    for (const path of svg.children)
      path.classList.toggle('selected', path.getAttribute('data-region') === region)
    if (w) fly(fit(region ? points.filter((p) => p.m.region === region) : points), animate)
  }
  function zoom(factor: number, p = { x: w / 2, y: h / 2 }, animate = true) {
    const z = limit(cam.z * factor, min, 48)
    fly(
      { x: cam.x + (p.x - w / 2) * (1 / cam.z - 1 / z), y: cam.y + (p.y - h / 2) * (1 / cam.z - 1 / z), z },
      animate,
    )
  }
  new ResizeObserver(() => {
    if (!root.clientWidth || !root.clientHeight || (w === root.clientWidth && h === root.clientHeight)) return
    const keepView = w > 0 && cam.z > min * 1.01
    w = root.clientWidth
    h = root.clientHeight
    min = fit(points).z
    if (keepView) fly(cam, false)
    else focus(active, false)
  }).observe(root)
  const [plus, minus, reset] = root.querySelectorAll<HTMLButtonElement>('.zoom button')
  plus.onclick = () => zoom(1.8)
  minus.onclick = () => zoom(1 / 1.8)
  reset.onclick = () => regionChange('')
  const local = (e: MouseEvent) => ({
    x: e.clientX - root.getBoundingClientRect().left,
    y: e.clientY - root.getBoundingClientRect().top,
  })
  root.onwheel = (e) => {
    e.preventDefault()
    zoom(Math.exp(-limit(e.deltaY, -120, 120) * 0.0045), local(e), false)
  }
  root.onkeydown = (e) => {
    if (e.key === '+' || e.key === '=') zoom(1.8)
    else if (e.key === '-') zoom(1 / 1.8)
    else if (e.key.startsWith('Arrow')) {
      e.preventDefault()
      const dx = +(e.key === 'ArrowRight') - +(e.key === 'ArrowLeft'),
        dy = +(e.key === 'ArrowDown') - +(e.key === 'ArrowUp')
      fly({ x: cam.x + (dx * 80) / cam.z, y: cam.y + (dy * 80) / cam.z, z: cam.z })
    }
  }
  const fingers = new Map<number, Point>()
  let moved = false,
    start: Point
  const gesture = () => {
    const [a, b = a] = fingers.values()
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) }
  }
  root.onpointerdown = (e) => {
    if ((e.target as Element).closest('.zoom') || e.button !== 0) return
    stop()
    if (!fingers.size) {
      start = local(e)
      moved = false
    }
    fingers.set(e.pointerId, local(e))
    if (fingers.size > 1) moved = true
  }
  root.onpointermove = (e) => {
    if (!fingers.has(e.pointerId)) return
    const prev = gesture(),
      p = local(e)
    if (!moved && fingers.size === 1 && Math.hypot(p.x - start.x, p.y - start.y) < 5) return
    moved = true
    root.setPointerCapture(e.pointerId)
    fingers.set(e.pointerId, p)
    const next = gesture()
    cam.x -= (next.x - prev.x) / cam.z
    cam.y -= (next.y - prev.y) / cam.z
    zoom(prev.d ? next.d / prev.d : 1, next, false)
  }
  root.onpointerup = root.onpointercancel = (e) => {
    fingers.delete(e.pointerId)
  }
  root.addEventListener(
    'click',
    (e) => {
      if (moved && e.detail && !(e.target as Element).closest('.zoom')) {
        e.stopPropagation()
        return
      }
      const code = (e.target as Element).getAttribute('data-region')
      if (code) regionChange(code)
    },
    true,
  )
  return focus
}
