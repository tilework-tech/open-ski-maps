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
  live: '3D Interactive',
  queued: 'Pipeline Queued',
  planned: 'Planned',
}
export type Mountain = (typeof index)[number] & { miles: number }
const data = import.meta.glob('../../mountains/*/pack/*.json', { import: 'default' })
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
  return { entry, ...Object.fromEntries(entries) }
}
