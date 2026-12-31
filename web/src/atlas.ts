import outlines from './outlines.json'
import places from './places.json'
import { basemap } from './basemap'
import { cluster, searcher, type Point } from './explorer'
import { WORLD, meters, project } from './mercator'
import { MountainRegistry, broadRegions, inPlace, type Mountain } from './registry'
import { MAX_ZOOM } from './tiles'
import { feet } from './directory'
import { icon } from './icons'
import type { Keeper } from './offline'

const points = MountainRegistry.map((m) => ({ ...project(m.center), m }))
/** The states and provinces that have a button, and so can be tapped on the map. */
const inUse = new Set(Object.values(broadRegions).flat())
/** Names by importance. `from` and `to` are the zooms between which each one helps. */
const names = [
  ...places.countries.map(([name, lon, lat, from]) => ({ name, lon, lat, from, to: 3.4, kind: 'state' })),
  ...places.states.map(([name, lon, lat]) => ({ name, lon, lat, from: 3.4, to: 10, kind: 'state' })),
  ...places.cities.map(([name, lon, lat, from]) => ({ name, lon, lat, from, to: Infinity, kind: '' })),
].map(({ name, lon, lat, from, to, kind }) => ({
  name: String(name),
  from: Number(from),
  to,
  kind,
  ...project([Number(lon), Number(lat)]),
  node: undefined as HTMLElement | undefined,
}))
/** The closest view, in pixels for one unit of the world. */
const CLOSEST = 2 ** MAX_ZOOM
/** Vertical shifts for the name of a state, the smallest first. Pins can stand close on both sides. */
const STATE_SHIFTS = [0, 1, 2, 3, 4, 5, 6].flatMap((n) => (n ? [-12 * n, 12 * n] : [0]))
const limit = (x: number, min: number, max: number) => Math.max(min, Math.min(x, max))
type Camera = Point & { z: number }
export function atlas(
  root: HTMLElement,
  choose: (m: Mountain) => void,
  regionChange: (r: string) => void,
  keeper?: Keeper,
) {
  const land = root.querySelector<SVGSVGElement>('#land')!,
    pins = root.querySelector<HTMLElement>('#pins')!,
    tip = root.querySelector<HTMLElement>('[role=tooltip]')!
  const scale = root.querySelector<HTMLElement>('.scale')!
  const shapes = land.querySelector('g')!,
    labels = root.querySelector('#names')!
  const shape = (d: string, code?: string) => {
    const path = document.createElementNS(land.namespaceURI, 'path')
    path.setAttribute('d', d)
    if (code) path.setAttribute('data-code', code)
    if (code && inUse.has(code)) path.setAttribute('data-region', code)
    shapes.append(path)
    return path
  }
  for (const [code, d] of Object.entries(outlines.areas)) shape(d, code)
  shape(outlines.borders).setAttribute('class', 'border')
  for (const label of names) label.node = undefined
  let w = 0,
    h = 0,
    cam: Camera = { x: 0, y: 0, z: 1 },
    min = 1,
    // The scale that shows every mountain.
    home = 1,
    frame = 0,
    active = '',
    // The pins in the chosen region that match the search.
    listed = points,
    query = '',
    // Whether a search moved the camera away from what the visitor chose.
    strayed = false,
    // Whether the map still shows a region as it was fitted, so that a new size fits it again.
    fitted = true,
    calm = 0,
    // The scale and the buttons, which names must not run under.
    corners: { x: number; y: number; width: number; height: number }[] = []
  const relief = basemap(root.querySelector('#relief')!, () => relief.draw(view(), !!calm))
  const view = ({ x, y, z } = cam) => ({ x, y, scale: z, width: w, height: h, ratio: devicePixelRatio || 1 })
  const screen = (p: Point, { x, y, z } = cam) => ({ x: (p.x - x) * z + w / 2, y: (p.y - y) * z + h / 2 })
  const pinsIn = (view: Camera, ps: typeof points) => {
    const close = view.z >= CLOSEST
    const groups = cluster(
      ps.map((p) => ({ ...screen(p, view), p })),
      close ? 32 : w < 520 ? 44 : 51,
    )
    if (!close) return groups
    // Nobody can zoom in further, so the last neighbors stand around their middle.
    return groups.flatMap(({ x, y, members }) => {
      const turn = (2 * Math.PI) / members.length,
        reach = members.length > 1 ? 17 / Math.sin(turn / 2) : 0
      return members.map((m, i) => ({
        x: x + reach * Math.cos(i * turn),
        y: y + reach * Math.sin(i * turn),
        members: [m],
      }))
    })
  }
  const fit = (ps: typeof points) => {
    const xs = ps.map((p) => p.x),
      ys = ps.map((p) => p.y)
    const l = Math.min(...xs),
      r = Math.max(...xs),
      t = Math.min(...ys),
      b = Math.max(...ys)
    let view: Camera
    // Keep pins whole and out from under the zoom buttons. Move the map down if there is room, or left.
    // A cluster can also end up further right, so try right too.
    for (const [right, top] of [
      [0, 0],
      [0, 110],
      [52, 0],
      [-52, 0],
      [-52, 110],
    ]) {
      // At least 50 miles across, so that a region with one mountain still shows where it is.
      const z = Math.min((w - 95 - Math.abs(right)) / Math.max(0.7, r - l), (h - 144 - top) / Math.max(0.47, b - t))
      view = bound({ x: (l + r + right / z) / 2, y: (t + b - top / z) / 2, z }, 0)
      const shown = pinsIn(view, ps)
      const free = ({ x, y }: Point) =>
        x > 22 &&
        x < w - 22 &&
        y > 22 &&
        y < h - 22 &&
        (x < w - 76 || y > 164)
      if (shown.every(free)) break
    }
    return view!
  }
  function draw() {
    tip.hidden = true
    const { x, y } = screen({ x: 0, y: 0 })
    shapes.setAttribute('transform', `translate(${x},${y}) scale(${cam.z / CLOSEST})`)
    // Close up the whole screen lies inside one state, and its color would only gray the relief.
    land.classList.toggle('close', cam.z > 2 ** 8)
    relief.draw(view(), true)
    // Ask for sharper relief once the map rests, not for everything it passes.
    clearTimeout(calm)
    calm = window.setTimeout(rest, 90)
    const miles = ((80 / cam.z) * meters(cam.y)) / 1609.344
    scale.textContent = (miles >= 10 ? Math.round(miles) : miles.toFixed(1)) + ' mi'
    const visible = pinsIn(cam, listed).filter((p) => p.x >= -15 && p.x < w + 15 && p.y >= -15 && p.y < h + 15)
    const occupied = [...visible.map((p) => ({ x: p.x, y: p.y, width: 48 })), ...corners]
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
    const zoom = Math.log2(cam.z)
    /** The first of some vertical shifts that leaves a name free, or undefined. */
    function place(label: (typeof names)[number], shifts: number[]) {
      const { x, y } = screen(label)
      if (zoom < label.from || zoom >= label.to || Math.abs(x - w / 2) >= w / 2 || Math.abs(y - h / 2) >= h / 2) return undefined
      return shifts.find((d) => space(x, y + d, label.name.length * (label.kind ? 12 : 7) + 12))
    }
    // States come before the names of their mountains, which would fill a busy state. They can
    // stand beside their middle, where a pin may be.
    const states = new Map(
      names.filter((n) => n.kind === 'state').map((n) => [n, place(n, STATE_SHIFTS)] as const),
    )
    pins.replaceChildren(
      ...visible.map(({ x, y, members }) => {
        const b = document.createElement('button'),
          group = members.length > 1
        const m = members[0].p.m,
          live = members.some(({ p }) => p.m.status === 'live'),
          saved = members.filter(({ p }) => keeper?.get(p.m.slug)).length
        b.className =
          (group ? 'cluster' : 'pin') +
          ' ' +
          (live ? 'live' : members.some(({ p }) => p.m.status === 'queued') ? 'queued' : 'planned') +
          (saved ? ' kept' : '')
        b.style.left = x + 'px'
        b.style.top = y + 'px'
        b.setAttribute(
          'aria-label',
          group
            ? members.length + ' mountains · ' + members.map(({ p }) => p.m.name).join(', ')
            : m.name + ' · ' + (live ? '3D Live' : 'Contribute') + (saved ? ' · Saved offline' : ''),
        )
        b.innerHTML = group ? String(members.length) : icon('mountain')
        if (live || (!group && cam.z > home * 4)) {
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
              (members.length > 3 ? '…' : '') +
              (saved ? `\n${saved} saved offline` : '')
            : m.name +
              (live ? ' · 3D Live' : ' · Contribute') +
              '\n' +
              feet(m) +
              ' vertical · ' +
              m.trails +
              ' trails' +
              (saved ? '\nSaved offline' : '')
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
    for (const label of names) {
      const { x, y } = screen(label),
        { name, kind } = label
      const shift = kind === 'state' ? states.get(label) : place(label, [0])
      const show = shift !== undefined
      if (show && !label.node) {
        label.node = document.createElement('span')
        label.node.textContent = name
        label.node.className = kind
        labels.append(label.node)
      }
      if (!label.node) continue
      label.node.hidden = !show
      if (!show) continue
      label.node.style.left = x + 'px'
      label.node.style.top = y + shift + 'px'
    }
    limits()
  }
  function rest() {
    // On a slow device two frames of a flight can lie further apart than this pause.
    if (root.getAttribute('aria-busy') === 'true') calm = window.setTimeout(rest, 90)
    else {
      calm = 0
      relief.draw(view(), false)
    }
  }
  /** Buttons that can do no more say so. */
  function limits() {
    for (const [button, over] of [
      [plus, cam.z > CLOSEST * 0.999],
      [minus, cam.z < min * 1.001],
    ] as const) {
      if (over && !button.disabled && document.activeElement === button) root.focus({ preventScroll: true })
      button.disabled = over
    }
  }
  function bound(p: Camera, least = min) {
    const z = limit(p.z, least, CLOSEST)
    const clamp = (v: number, size: number, max: number) =>
      size / z > max ? max / 2 : limit(v, size / z / 2, max - size / z / 2)
    return { x: clamp(p.x, w, WORLD), y: clamp(p.y, h, WORLD), z }
  }
  function stop() {
    cancelAnimationFrame(frame)
    root.setAttribute('aria-busy', 'false')
  }
  function fly(target: Camera, animate = true) {
    stop()
    fitted = false
    const from = cam,
      to = bound(target),
      start = performance.now()
    if (!animate || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      cam = to
      draw()
      return
    }
    root.setAttribute('aria-busy', 'true')
    relief.want(view(to))
    function tick(now: number) {
      const k = limit((now - start) / 570, 0, 1),
        t = k * k * (3 - 2 * k)
      const z = from.z * (to.z / from.z) ** t
      // Two regions can fit at almost the same scale, which leaves nothing to divide by.
      const mix = Math.abs(to.z / from.z - 1) < 1e-6 ? t : (1 - from.z / z) / (1 - from.z / to.z)
      cam = k < 1 ? { x: from.x + (to.x - from.x) * mix, y: from.y + (to.y - from.y) * mix, z } : to
      draw()
      if (k < 1) frame = requestAnimationFrame(tick)
      else stop()
    }
    frame = requestAnimationFrame(tick)
  }
  function choosePins() {
    const rank = searcher(query)
    listed = points.filter(({ m }) => inPlace(m, active) && rank(m) !== undefined)
  }
  /** Shows a place: a state by its code, a broad region by its name, or everything. */
  function focus(place: string, animate = true) {
    active = place
    strayed = false
    choosePins()
    const codes = broadRegions[place] ?? [place]
    for (const path of shapes.children)
      path.classList.toggle('selected', codes.includes(path.getAttribute('data-region') ?? ' '))
    const inside = points.filter(({ m }) => inPlace(m, place))
    if (w) fly(fit(inside), animate)
    fitted = true
  }
  /**
   * Leaves only the pins that match. The camera moves only when all of them lie outside the view, and
   * comes back when the search ends.
   */
  function search(q: string) {
    query = q
    choosePins()
    if (!w) return
    if (!q && strayed) {
      focus(active)
      return
    }
    const seen = listed.map((p) => screen(p)).some(({ x, y }) => x >= 0 && x <= w && y >= 0 && y <= h)
    if (seen || !listed.length) draw()
    else {
      fly(fit(listed))
      strayed = true
    }
  }
  function zoom(factor: number, p = { x: w / 2, y: h / 2 }, animate = true) {
    const z = limit(cam.z * factor, min, CLOSEST)
    fly(
      { x: cam.x + (p.x - w / 2) * (1 / cam.z - 1 / z), y: cam.y + (p.y - h / 2) * (1 / cam.z - 1 / z), z },
      animate,
    )
  }
  keeper?.onChange(() => {
    if (w) draw()
  })
  const [plus, minus, reset] = root.querySelectorAll<HTMLButtonElement>('.zoom button')
  new ResizeObserver(() => {
    if (!root.clientWidth || !root.clientHeight || (w === root.clientWidth && h === root.clientHeight)) return
    const keepView = w > 0 && !fitted
    w = root.clientWidth
    h = root.clientHeight
    const frame = root.getBoundingClientRect()
    corners = [...root.querySelectorAll('.scale, .zoom button')].map((node) => {
      const { left, top, width, height } = node.getBoundingClientRect()
      return { x: left - frame.left + width / 2, y: top - frame.top + height / 2, width, height }
    })
    home = fit(points).z
    min = Math.min(home, Math.max(w, h) / WORLD)
    if (keepView) fly(cam, false)
    else focus(active, false)
  }).observe(root)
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
  return { focus, search }
}
