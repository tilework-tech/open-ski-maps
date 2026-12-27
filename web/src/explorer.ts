import type { Mountain } from './registry'

export type Point = { x: number; y: number }
export function cluster<T extends Point>(points: T[], radius: number) {
  const groups = points.map((p) => ({ x: p.x, y: p.y, members: [p] }))
  // Merge nearest neighbors until all screen-space targets have room.
  while (groups.length > 1) {
    let nearest = radius,
      a = -1,
      b = -1
    for (let i = 0; i < groups.length; i++)
      for (let j = i + 1; j < groups.length; j++) {
        const d = Math.hypot(groups[i].x - groups[j].x, groups[i].y - groups[j].y)
        if (d < nearest) {
          nearest = d
          a = i
          b = j
        }
      }
    if (a < 0) break
    const g = groups[a],
      other = groups.splice(b, 1)[0]
    g.members.push(...other.members)
    const weight = other.members.length / g.members.length
    g.x += (other.x - g.x) * weight
    g.y += (other.y - g.y) * weight
  }
  return groups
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
