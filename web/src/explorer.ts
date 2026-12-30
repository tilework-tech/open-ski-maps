import type { OpenToday } from './live-ops'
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
    if (other.merged) return
    // Keep ties for the ordering rule below, even after a neighbor moves.
    const dx = g.x - other.x
    if (Math.abs(dx) > g.gap) return
    const dy = g.y - other.y
    if (Math.abs(dy) > g.gap) return
    const d = Math.hypot(dx, dy)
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
/** The columns that come from the reports of the resorts, and not from the maps. */
export const openKeys = ['trailsOpen', 'liftsOpen', 'acresOpen'] as const
export type OpenKey = (typeof openKeys)[number]
export type SortKey =
  'name' | 'state' | 'liveOps' | OpenKey | 'vertical' | 'trails' | 'lifts' | 'glades' | 'night'
export interface Filters {
  q?: string
  region?: string
  /** Only mountains whose resort has a live report, or only the others. */
  liveOps?: boolean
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
const isOpenKey = (key: SortKey): key is OpenKey => (openKeys as readonly string[]).includes(key)
/** The rows of the table: the mountains with a 3D map that pass the filters, in order. */
export function selectMountains(rows: Mountain[], f: Filters, open: OpenToday = {}) {
  const key = f.sort ?? 'name'
  const value = (m: Mountain) => (isOpenKey(key) ? open[m.slug]?.[key] : m[key])
  return rows
    .filter(
      (m) =>
        m.status === 'live' &&
        (!f.region || m.region === f.region) &&
        (f.liveOps === undefined || m.liveOps === f.liveOps) &&
        (!f.glades || m.glades) &&
        (!f.night || m.night) &&
        normalize([m.name, m.area, m.state].join(' ')).includes(normalize(f.q ?? '')),
    )
    .sort((a, b) => {
      const x = value(a),
        y = value(b)
      // What nobody reported comes last in both directions.
      const unknown = Number(x === undefined) - Number(y === undefined)
      const order = typeof x === 'string' ? x.localeCompare(String(y)) : Number(x ?? 0) - Number(y ?? 0)
      return unknown || order * (f.descending ? -1 : 1) || a.name.localeCompare(b.name)
    })
}
