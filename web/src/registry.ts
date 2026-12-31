import packs from 'virtual:packs'
import index from '../../mountains/index.json'
import names from '../../mountains/regions.json'

/** The states and provinces that hold a mountain, by code, in the order of mountains/regions.json. */
export const regions: Record<string, string> = Object.fromEntries(
  Object.entries(names).filter(([code]) => index.some((m) => m.region === code)),
)
export const statuses: Record<string, string> = {
  live: '3D Live',
  queued: 'Pipeline Queued',
  planned: 'Planned',
}
const BROAD: Record<string, string> = {
  'New England': 'VT NH ME MA CT RI',
  'Mid-Atlantic & South': 'NY NJ PA MD DE DC WV VA NC TN SC GA FL AL MS LA AR KY',
  Midwest: 'MI WI MN OH IN IL IA MO ND SD NE KS',
  'Rockies & Southwest': 'CO UT WY MT ID NM AZ TX OK',
  'West Coast & Alaska': 'CA NV OR WA AK HI',
  'Eastern Canada': 'QC ON NB NS PE NL',
  'Western Canada': 'BC AB SK MB YT NT NU',
}
const broadOf = Object.fromEntries(Object.entries(BROAD).flatMap(([name, codes]) => codes.split(' ').map((code) => [code, name])))
/** Elsewhere the parts of a country, such as JP-01, share its name, and any other region stands alone. */
function broadName(code: string) {
  const country = code.match(/^([A-Z]{2})-/)?.[1]
  return broadOf[code] ?? (country && new Intl.DisplayNames('en', { type: 'region' }).of(country)) ?? regions[code]
}
type Entry = Omit<(typeof index)[number], 'aliases'> & { aliases?: string[] }
/** `area` names the state or province, and `broad` the broad region around it. `opens` is the address of a preview that holds this map, when this build does not. */
export type Mountain = Entry & { area: string; broad: string; opens?: string }

// A Nori preview holds part of the maps. Its build lists where the others are, by slug.
const previews: Record<string, string> = JSON.parse(import.meta.env.VITE_PREVIEWS || '{}')

export const MountainRegistry: Mountain[] = (index as Entry[]).map((m) => ({
  ...m,
  area: regions[m.region],
  broad: broadName(m.region),
  opens: Object.hasOwn(packs, m.slug) ? undefined : previews[m.slug],
  status:
    Object.hasOwn(packs, m.slug) || previews[m.slug] ? 'live' : m.status === 'queued' ? 'queued' : 'planned',
}))
/** The broad regions that hold a live map, by name, each with the codes of its states that do. */
export const broadRegions: Record<string, string[]> = {}
for (const name of new Set([...Object.keys(BROAD), ...MountainRegistry.map((m) => m.broad)])) {
  const live = new Set(MountainRegistry.filter((m) => m.status === 'live' && m.broad === name).map((m) => m.region))
  const order = BROAD[name]?.split(' ') ?? Object.keys(regions)
  if (live.size) broadRegions[name] = order.filter((code) => live.has(code))
}
/** Whether a mountain lies in a place: the code of a state, the name of a broad region, or '' for everywhere. */
export const inPlace = (m: Mountain, place = '') => !place || m.region === place || m.broad === place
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
