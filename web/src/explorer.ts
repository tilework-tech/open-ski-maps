import type { Mountain } from './registry'

export type Point = { x: number; y: number }
export function cluster<T extends Point>(points: T[], radius: number) {
  const groups = points.map((p) => ({ x: p.x, y: p.y, members: [p], next: -1, gap: radius, merged: false }))
  // Every group remembers its nearest later neighbor, so that a merge rechecks only a few.
  const look = (i: number) => {
    const g = groups[i]
    g.next = -1
    g.gap = radius
    for (let j = i + 1; j < groups.length; j++) consider(g, j)
  }
  const consider = (g: (typeof groups)[number], j: number) => {
    const other = groups[j]
    const d = other.merged ? Infinity : Math.hypot(g.x - other.x, g.y - other.y)
    // Of two neighbors just as near, the earlier one wins.
    if (d < g.gap || (d === g.gap && j < g.next)) {
      g.gap = d
      g.next = j
    }
  }
  groups.forEach((_, i) => look(i))
  // Merge nearest neighbors until all screen-space targets have room.
  for (;;) {
    let a = -1
    groups.forEach((g, i) => {
      if (!g.merged && g.next >= 0 && (a < 0 || g.gap < groups[a].gap)) a = i
    })
    if (a < 0) break
    const g = groups[a],
      b = g.next,
      other = groups[b]
    other.merged = true
    g.members.push(...other.members)
    const weight = other.members.length / g.members.length
    g.x += (other.x - g.x) * weight
    g.y += (other.y - g.y) * weight
    groups.forEach((h, i) => {
      if (h.merged) return
      if (i === a || h.next === a || h.next === b) look(i)
      else if (i < a) consider(h, a)
    })
  }
  return groups.filter((g) => !g.merged).map(({ x, y, members }) => ({ x, y, members }))
}
export function distance([lon, lat]: number[], [lng, y]: number[]) {
  const rad = Math.PI / 180
  const term =
    Math.sin(((lat - y) * rad) / 2) ** 2 +
    Math.cos(lat * rad) * Math.cos(y * rad) * Math.sin(((lon - lng) * rad) / 2) ** 2
  return 7917.6 * Math.asin(Math.sqrt(term))
}
export type SortKey =
  'name' | 'state' | 'status' | 'vertical' | 'trails' | 'lifts' | 'glades' | 'night' | 'miles'
export interface Filters {
  q?: string
  region?: string
  status?: string
  glades?: boolean
  night?: boolean
  sort?: SortKey
  descending?: boolean
}
const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f']/g, '')
    .toLowerCase()
    .trim()
export function selectMountains(rows: Mountain[], f: Filters) {
  const key = f.sort ?? 'miles'
  return rows
    .filter(
      (m) =>
        (!f.region || m.region === f.region) &&
        (!f.status || m.status === f.status) &&
        (!f.glades || m.glades) &&
        (!f.night || m.night) &&
        normalize([m.name, m.area, m.state].join(' ')).includes(normalize(f.q ?? '')),
    )
    .sort((a, b) => {
      const x = a[key],
        y = b[key]
      const order = typeof x === 'string' ? x.localeCompare(String(y)) : Number(x) - Number(y)
      return order * (f.descending ? -1 : 1) || a.name.localeCompare(b.name)
    })
}
