import type { OpenToday } from './live-ops'
import { MountainRegistry, inPlace, type Mountain } from './registry'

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
  /** The code of a state, or the name of a broad region. */
  region?: string
  /** Only mountains whose resort has a live report, or only the others. */
  liveOps?: boolean
  glades?: boolean
  night?: boolean
  sort?: SortKey
  descending?: boolean
}
/** Short forms, and the French word, that people use for each other. */
const FULL: Record<string, string> = { mt: 'mount', mont: 'mount', mtn: 'mountain', st: 'saint', ste: 'sainte' }
const full = (word: string) => (Object.hasOwn(FULL, word) ? FULL[word] : word)
const words = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’]/g, '')
    .toLowerCase()
    .replaceAll('&', ' and ')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
const joined = (list: string[]) => list.map(full).join('')
/** Whether the text holds the phrase from the start of a word on, wherever the spaces are. */
const holds = (text: string[], phrase: string) => text.some((_, i) => joined(text.slice(i)).startsWith(phrase))
/**
 * How well a mountain matches a search, with 0 as the best, or undefined when it does not. Each word of
 * the search starts a word of the name, an older address, or the state or province. The name of a broad
 * region counts only when no mountain matches otherwise. So "Alaska" means the state, and not all of West
 * Coast & Alaska.
 */
export function searcher(q: string) {
  const wanted = words(q),
    typed = wanted.join(''),
    phrase = joined(wanted)
  const starts = (text: string, word: string, last: boolean) => {
    // "Mt Baker" is not Baker Mountain, but "mount" can still become "mountain" while someone types.
    if (full(word) === 'mount') return full(text) === 'mount' || (last && text.startsWith(word))
    return text.startsWith(word) || full(text).startsWith(full(word))
  }
  const matches = (text: string[]) =>
    holds(text, phrase) || wanted.every((word, i) => text.some((t) => starts(t, word, i === wanted.length - 1)))
  const rank = (m: Mountain) => {
    const name = words(m.name),
      known = [...name, ...[m.slug, ...(m.aliases ?? [])].flatMap(words)]
    const same = [
      name.join('') === typed,
      joined(name) === phrase,
      name.join('').startsWith(typed),
      joined(name).startsWith(phrase),
      matches(name),
      matches(known),
      matches([...known, ...words(m.area), ...words(m.state)]),
    ].indexOf(true)
    return same < 0 ? undefined : same
  }
  if (!wanted.length) return () => 0
  if (MountainRegistry.some((m) => rank(m) !== undefined)) return rank
  return (m: Mountain) => (holds(words(m.broad), phrase) ? 0 : undefined)
}
/** The mountains that match a search, the best first: those in a place, and those elsewhere. */
export function findMountains(rows: Mountain[], q: string, place = '') {
  const rank = searcher(q)
  const found = rows
    .map((m) => ({ m, rank: rank(m) }))
    .filter((r): r is { m: Mountain; rank: number } => r.rank !== undefined)
    .sort((a, b) => a.rank - b.rank || a.m.name.localeCompare(b.m.name))
    .map(({ m }) => m)
  return { here: found.filter((m) => inPlace(m, place)), elsewhere: found.filter((m) => !inPlace(m, place)) }
}
const isOpenKey = (key: SortKey): key is OpenKey => (openKeys as readonly string[]).includes(key)
/** The rows of the table: the mountains with a 3D map that pass the filters, in order. */
export function selectMountains(rows: Mountain[], f: Filters, open: OpenToday = {}) {
  const key = f.sort ?? 'name'
  const rank = searcher(f.q ?? '')
  const value = (m: Mountain) => (isOpenKey(key) ? open[m.slug]?.[key] : m[key])
  return rows
    .filter(
      (m) =>
        m.status === 'live' &&
        inPlace(m, f.region) &&
        (f.liveOps === undefined || m.liveOps === f.liveOps) &&
        (!f.glades || m.glades) &&
        (!f.night || m.night) &&
        rank(m) !== undefined,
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
