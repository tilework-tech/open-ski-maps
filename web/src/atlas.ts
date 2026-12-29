import image from './frame.json'
import outlines from './regions.json'
import { cluster, type Point } from './explorer'
import { MountainRegistry, regions, type Mountain } from './registry'
import { feet } from './directory'
import { icon } from './icons'

// Pixel space of the relief image. tools/bake-atlas.mjs draws it from Web Mercator tiles at zoom 7.
const project = ([lon, lat]: number[]) => ({
  x: (((lon + 180) / 360) * 128 - image.west) * 256,
  y: ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) * 64 - image.north) * 256,
})
const points = MountainRegistry.map((m) => ({ ...project(m.center), m }))
type Place = [string, number, number]
const states: Place[] = [
  ['Québec', -73.03, 46.5],
  ['Ontario', -78.6, 45.35],
  ['Maine', -69.1, 45.3],
  ['New Brunswick', -66.3, 46.6],
  ['Nova Scotia', -63.3, 45.15],
  ['Newfoundland and Labrador', -56, 48.6],
  ['New York', -75.65, 43.03],
  ['Pennsylvania', -77.6, 40.95],
  ['Ohio', -82.85, 40.15],
  ['Maryland', -76.75, 39.45],
  ['Virginia', -78.1, 37.3],
  ['West Virginia', -81, 38.75],
  ['North Carolina', -79.2, 35.55],
  ['Tennessee', -86.4, 35.85],
  ['California', -120.4, 36.8],
  ['Washington', -120.4, 47.55],
  ['Oregon', -120.55, 43.65],
  ['Colorado', -105.3, 38.75],
  ['Utah', -111.7, 39.2],
  ['Wyoming', -107.4, 43],
  ['Vermont', -72.64, 44.8],
  ['New Hampshire', -71.44, 43.55],
  ['Massachusetts', -71.55, 42.22],
  ['New Jersey', -74.5, 39.95],
  ['Connecticut', -72.7, 41.55],
  ['Rhode Island', -71.55, 41.72],
  ['Prince Edward Island', -63.4, 46.42],
]
const cities: Place[] = [
  ['Denver', -104.99, 39.74],
  ['Salt Lake City', -111.89, 40.76],
  ['Montréal', -73.57, 45.5],
  ['Québec City', -71.21, 46.81],
  ['Boston', -71.06, 42.36],
  ['New York City', -74, 40.71],
  ['Philadelphia', -75.16, 39.95],
  ['Pittsburgh', -79.99, 40.44],
  ['Washington', -77.04, 38.9],
  ['Ottawa', -75.69, 45.42],
  ['Toronto', -79.38, 43.65],
  ['Buffalo', -78.87, 42.89],
  ['Cleveland', -81.69, 41.5],
  ['Columbus', -83, 39.96],
  ['London', -81.25, 42.98],
  ['Portland', -70.25, 43.66],
  ['Albany', -73.76, 42.65],
  ['Hartford', -72.67, 41.76],
  ['Richmond', -77.44, 37.54],
  ['Charlotte', -80.84, 35.23],
  ['Charleston', -81.63, 38.35],
  ['Roanoke', -79.94, 37.27],
  ['Asheville', -82.55, 35.6],
  ['Syracuse', -76.15, 43.05],
  ['Scranton', -75.66, 41.41],
  ['Harrisburg', -76.88, 40.27],
  ['Burlington', -73.21, 44.48],
  ['Bangor', -68.77, 44.8],
  ['Fredericton', -66.64, 45.96],
  ['Halifax', -63.58, 44.65],
  ['Moncton', -64.78, 46.09],
  ['Corner Brook', -57.95, 48.95],
  ['Sydney', -60.19, 46.14],
  ['Gaspé', -64.48, 48.83],
  ['Knoxville', -83.92, 35.96],
  ['Baltimore', -76.61, 39.29],
  ['Barrie', -79.69, 44.39],
  ['North Bay', -79.46, 46.31],
  ['Sudbury', -80.99, 46.49],
  ['Thunder Bay', -89.25, 48.38],
  ['Kenora', -94.49, 49.77],
  ['Saguenay', -71.07, 48.43],
  ['Rimouski', -68.52, 48.45],
  ['Sherbrooke', -71.89, 45.4],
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
  svg.setAttribute('viewBox', `0 0 ${image.width} ${image.height}`)
  Object.assign(land.style, { width: image.width + 'px', height: image.height + 'px' })
  for (const [state, d] of Object.entries(outlines)) {
    const path = document.createElementNS(svg.namespaceURI!, 'path')
    path.setAttribute('d', d)
    if (regions[state]) path.setAttribute('data-region', state)
    svg.append(path)
  }
  const labels = [...states, ...cities].map(([name, lon, lat], i) => {
    const node = document.createElement('span')
    node.textContent = name
    if (i < states.length) node.className = 'state'
    root.querySelector('#names')!.append(node)
    return { node, ...project([lon, lat]) }
  })
  let w = 0,
    h = 0,
    cam: Camera = { x: 0, y: 0, z: 1 },
    min = 1,
    frame = 0,
    active = ''
  const screen = (p: Point, { x, y, z } = cam) => ({ x: (p.x - x) * z + w / 2, y: (p.y - y) * z + h / 2 })
  const pinsIn = (view: Camera) =>
    cluster(
      points.map((p) => ({ ...screen(p, view), p })),
      w < 520 ? 44 : 51,
    )
  const fit = (ps: typeof points) => {
    const xs = ps.map((p) => p.x),
      ys = ps.map((p) => p.y)
    const l = Math.min(...xs),
      r = Math.max(...xs),
      t = Math.min(...ys),
      b = Math.max(...ys)
    let view: Camera
    // Keep pins whole and out from under the zoom buttons. Move the map down if there is
    // room, or left. A pin can also merge with neighbors past the edge, so try right too.
    for (const [right, top] of [
      [0, 0],
      [0, 110],
      [52, 0],
      [-52, 0],
      [-52, 110],
    ]) {
      // At least 50 miles across, so that a region with one mountain still shows where it is.
      const z = Math.min((w - 95 - Math.abs(right)) / Math.max(90, r - l), (h - 144 - top) / Math.max(60, b - t))
      view = bound({ x: (l + r + right / z) / 2, y: (t + b - top / z) / 2, z }, 0)
      const shown = pinsIn(view).filter(({ members }) => members.some(({ p }) => ps.includes(p)))
      if (shown.every(({ x, y }) => x > 22 && x < w - 22 && y > 22 && y < h - 22 && (x < w - 76 || y > 164))) break
    }
    return view!
  }
  function draw() {
    tip.hidden = true
    const { x, y } = screen({ x: 0, y: 0 })
    land.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + cam.z + ')'
    const miles =
      (80 * 69.09) / Math.cosh(Math.PI * (1 - (2 * (cam.y / 256 + image.north)) / 128)) / ((cam.z * 32768) / 360)
    scale.textContent = (miles >= 10 ? Math.round(miles) : miles.toFixed(1)) + ' mi'
    const visible = pinsIn(cam).filter((p) => p.x >= -15 && p.x < w + 15 && p.y >= -15 && p.y < h + 15)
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
        const m = members[0].p.m,
          live = members.some(({ p }) => p.m.status === 'live')
        b.className =
          (group ? 'cluster' : 'pin') +
          ' ' +
          (live ? 'live' : members.some(({ p }) => p.m.status === 'queued') ? 'queued' : 'planned')
        b.style.left = x + 'px'
        b.style.top = y + 'px'
        b.setAttribute(
          'aria-label',
          group
            ? members.length + ' mountains · ' + members.map(({ p }) => p.m.name).join(', ')
            : m.name + ' · ' + (live ? '3D Live' : 'Contribute'),
        )
        b.innerHTML = group ? String(members.length) : icon('mountain')
        if (live || (!group && cam.z > min * 4)) {
          const labelName = group
            ? members.find(({ p }) => p.m.status === 'live')!.p.m.name + ' +' + (members.length - 1)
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
                .map(({ p }) => p.m.name)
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
  function bound(p: Camera, least = min) {
    const z = limit(p.z, least, 48)
    const clamp = (v: number, size: number, max: number) =>
      size / z > max ? max / 2 : limit(v, size / z / 2, max - size / z / 2)
    return { x: clamp(p.x, w, image.width), y: clamp(p.y, h, image.height), z }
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
