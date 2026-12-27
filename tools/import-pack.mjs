import { existsSync, mkdirSync, readFileSync, writeFileSync, realpathSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../mountains/', import.meta.url))
const catalog = JSON.parse(readFileSync(join(root, 'index.json')))
const inputs = process.argv.slice(2)
if (!inputs.length) throw Error('Pass one or more parent pack directories')

for (const input of inputs) {
  const directory = realpathSync(input)
  function read(name) {
    const path = realpathSync(join(directory, name))
    if (dirname(path) !== directory) throw Error('Expected a local pack file')
    return readFileSync(path)
  }
  const json = (name) => JSON.parse(read(name))
  const pack = json('pack.json')
  const slug = pack.slug === 'magic' ? 'magic-mountain' : pack.slug
  if (
    pack.format !== 'OpenSkiMountainPack' ||
    pack.version !== 1 ||
    !/^[a-z0-9-]+$/.test(slug) ||
    !catalog.some((m) => m.slug === slug) ||
    json(pack.projection).id !== pack.slug
  )
    throw Error('Expected a registered v1 pack with matching projection')
  const out = join(root, slug, 'pack')
  if (existsSync(out)) throw Error('Pack already present for ' + slug)
  const { places, views, website } = json(pack.presentation)
  if (new URL(website).protocol !== 'https:') throw Error('Expected an HTTPS resort website')
  const { summit, base, grid, station } = json(pack.weather)
  const osm = json(pack.vectors)
  const labels = places.map((place) => {
    const peak = osm.peaks.find((a) => a.name === place.key)
    const footprint = osm.buildings.find((a) => a.name === place.key)
    if (!peak && !footprint?.p.length) throw Error('Unmapped place ' + place.key)
    const [x, z] =
      peak?.p || [0, 1].map((i) => Math.round(footprint.p.reduce((v, q) => v + q[i], 0) / footprint.p.length))
    return { ...place, name: place.name || place.key, url: website, x, z, peak: !!peak }
  })
  const sources = json('terrain-sources.json')
  const projects = [...new Set(Object.values(sources.terrain?.tiles ?? {}).map(t => t.Name).filter(Boolean))]
  const scene = {
    labels,
    cameras: views.map((v) => v.label),
    views: views.map((v) => v.eye),
    mobileViews: views.map((v) => v.mobile ?? null),
    relief: views.map((v) => [v.eye[0], v.eye[2], v.span]),
    readings: views.map((v) => [v.eye[0], v.eye[2]]),
    areas: labels.map((l, i) => [l.name, i]),
    weather: {
      summit,
      base,
      forecast: 'https://api.weather.gov/gridpoints/' + grid + '/forecast/hourly',
      station: 'https://api.weather.gov/stations/' + station + '/observations?limit=240',
    },
    credits:
      'USGS 3DEP ' + (projects.join(', ') || 'VT Statewide A23') + ' · 3DHP · ' +
      (sources.distant?.resolutionArcSec ? '3DEP' : 'Mapzen') +
      ' · Canopy adapted from Meta and WRI (2026) CC BY 4.0 · imagery © 2016 Vantor' +
      (sources.canopy?.gapFillPixels === 0 ? '' : ' · ESA WorldCover 2021 v200 CC BY 4.0') +
      ' · Open-Meteo CC BY 4.0 · NWS ' + grid.split('/')[0] + ' / ' + station,
  }
  const files = {
    'mountain.json': read(pack.projection),
    'field.json': read(pack.terrain),
    'osm.json': read(pack.vectors),
    'lighting.png': read(pack.lighting),
    'cover.png': read(pack.cover),
    'notes.json': read(pack.notes),
    'snapshot.json': read(pack.snapshot),
    'weather.json': read(pack.weather),
    'scene.json': JSON.stringify(scene, null, 2) + '\n',
    'lift-specs.json': read('lift-specs.json'),
    'terrain-sources.json': read('terrain-sources.json'),
    'sources.md': read('sources.md')
      .toString()
      .replaceAll('(config.json)', '(mountain.json)')
      .replace('[analysis method](../../docs.md)', 'terrain analysis'),
  }
  mkdirSync(out, { recursive: true })
  for (const [name, data] of Object.entries(files)) writeFileSync(join(out, name), data)
  console.log('Imported', slug)
}
