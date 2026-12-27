import packs from 'virtual:packs'
import index from '../../mountains/index.json'
import { distance } from './explorer'

export const regions: Record<string, string> = {
  VT: 'Vermont',
  NH: 'New Hampshire',
  ME: 'Maine',
  NY: 'New York',
  MA: 'Massachusetts',
  CT: 'Connecticut',
  NJ: 'New Jersey',
  PA: 'Pennsylvania',
  MD: 'Maryland',
  WV: 'West Virginia',
  VA: 'Virginia',
  NC: 'North Carolina',
  TN: 'Tennessee',
  QC: 'Québec',
  ON: 'Ontario',
  NB: 'New Brunswick',
  NS: 'Nova Scotia',
  NL: 'Newfoundland and Labrador',
}
// Listed under All regions only.
const others: Record<string, string> = { RI: 'Rhode Island' }
export const statuses: Record<string, string> = {
  live: '3D Live',
  queued: 'Pipeline Queued',
  planned: 'Planned',
}
type Entry = Omit<(typeof index)[number], 'aliases'> & { aliases?: string[] }
/** `opens` is the address of a preview that holds this map, when this build does not. */
export type Mountain = Entry & { miles: number; area: string; opens?: string }

// A Nori preview holds part of the maps. Its build lists where the others are, by slug.
const previews: Record<string, string> = JSON.parse(import.meta.env.VITE_PREVIEWS || '{}')

const origin = index.find((m) => m.slug === 'killington')!.center
export const MountainRegistry: Mountain[] = (index as Entry[]).map((m) => ({
  ...m,
  miles: distance(origin, m.center),
  area: regions[m.region] ?? others[m.region],
  opens: Object.hasOwn(packs, m.slug) ? undefined : previews[m.slug],
  status:
    Object.hasOwn(packs, m.slug) || previews[m.slug] ? 'live' : m.status === 'queued' ? 'queued' : 'planned',
}))
/** Older web addresses stay valid as aliases. */
export const findMountain = (slug: string) =>
  MountainRegistry.find((m) => m.slug === slug || m.aliases?.includes(slug))

declare const nori: { ready: Promise<unknown>; store: unknown }
/** What the viewer loads: a folder of static files, or in an artifact the pack itself. */
export async function openPack(slug: string) {
  if (import.meta.env.MODE !== 'artifact') return packs[slug]()
  await nori.ready
  return packs[slug](nori.store)
}
