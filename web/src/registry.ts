import required from '../../mountains/schema/pack-files.json'
import index from '../../mountains/index.json'
import { distance } from './explorer'

export const regions: Record<string, string> = {
  VT: 'Vermont',
  NH: 'New Hampshire',
  ME: 'Maine',
  NY: 'New York',
  SNE: 'Southern New England',
  QC: 'Québec',
}
export const statuses: Record<string, string> = {
  live: '3D Live',
  queued: 'Pipeline Queued',
  planned: 'Planned',
}
export type Mountain = (typeof index)[number] & { miles: number }
const data = import.meta.glob('../../mountains/*/pack/{mountain,field,osm,snapshot,notes,scene}.json', {
  import: 'default',
})
const images = import.meta.glob('../../mountains/*/pack/*.png', { query: '?inline', import: 'default' })
const files = { ...data, ...images }
const base = (slug: string) => '../../mountains/' + slug + '/pack/'
const origin = index.find((m) => m.slug === 'killington')!.center
export const MountainRegistry: Mountain[] = index.map((m) => ({
  ...m,
  miles: distance(origin, m.center),
  status: required.every((file) => files[base(m.slug) + file])
    ? 'live'
    : m.status === 'queued'
      ? 'queued'
      : 'planned',
}))
export async function loadMountainPack(slug: string) {
  const entry = MountainRegistry.find((m) => m.slug === slug)
  if (entry?.status !== 'live') throw new Error('Mountain pack unavailable')
  const names = [...required, 'notes.json', 'scene.json']
  const entries = await Promise.all(
    names.map(async (name) => [name.split('.')[0], await files[base(slug) + name]?.()]),
  )
  const pack = Object.fromEntries(entries)
  if (import.meta.env.MODE === 'artifact' && pack.field.prefix) pack.field = await readTerrain(pack.field)
  return { entry, ...pack }
}

type TerrainPage = { items: { key: string; data: { chunk: string } }[]; cursor?: string }
declare const nori: {
  ready: Promise<unknown>
  store: { list(name: string, query: { prefix: string; cursor?: string }): Promise<TerrainPage> }
}

async function readTerrain({ prefix, count }: { prefix: string; count: number }) {
  await nori.ready
  const chunks: string[] = []
  let cursor: string | undefined
  do {
    const page: TerrainPage = await nori.store.list('terrain', { prefix, cursor })
    for (const item of page.items) {
      if (item.key !== prefix + String(chunks.length).padStart(3, '0')) throw Error('Terrain chunk missing')
      chunks.push(item.data.chunk)
    }
    cursor = page.cursor
  } while (cursor)
  if (chunks.length !== count) throw Error('Incomplete terrain')
  return JSON.parse(chunks.join(''))
}
