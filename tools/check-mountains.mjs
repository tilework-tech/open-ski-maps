import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import Ajv from 'ajv/dist/2020.js'

const mountainsDir = fileURLToPath(new URL('../mountains/', import.meta.url))
const schema = name => JSON.parse(readFileSync(join(mountainsDir, 'schema', `${name}.schema.json`), 'utf8'))

export const LAYERS = ['trails', 'glades', 'pois', 'backcountry']

const ajv = new Ajv({ allErrors: true, strict: false })
ajv.addSchema(schema('layer'), 'layer')
const liftsDir = fileURLToPath(new URL('../assets/lifts/', import.meta.url))
const validMountain = ajv.compile(schema('mountain'))
const validFeature = Object.fromEntries(LAYERS.map(layer => [layer, ajv.compile({ $ref: `layer#/$defs/${layer}` })]))

const describe = error => {
  const where = error.instancePath.slice(1).replaceAll('/', '.')
  const allowed = error.params.allowedValues ?? (error.keyword === 'const' ? [error.params.allowedValue] : null)
  const detail = allowed ? `: ${allowed.join(', ')}` : error.params.additionalProperty ? `: ${error.params.additionalProperty}` : ''
  return `${where} ${error.message}${detail}`.trim()
}

// The if/then/else wrapper adds an error that only repeats the one inside it.
const messages = validate => [...new Set(validate.errors.filter(e => e.keyword !== 'if').map(describe))]

function read(dir, file, errors) {
  const path = join(dir, file)
  const label = `${basename(dir)}/${file}`
  if (!existsSync(path)) {
    errors.push(`${label}: file not found`)
    return null
  }
  let data
  try {
    data = JSON.parse(readFileSync(path, 'utf8'))
  } catch (error) {
    errors.push(`${label}: not valid JSON (${error.message})`)
    return null
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    errors.push(`${label}: must contain a JSON object`)
    return null
  }
  return data
}

const positions = coordinates => (typeof coordinates[0] === 'number' ? [coordinates] : coordinates.flatMap(positions))

// GeoJSON repeats the first point of an area at the end.
const closed = ({ type, coordinates }) =>
  type !== 'Polygon' || coordinates.every(ring => ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1])

function inside([west, south, east, north], [lon, lat]) {
  return lon >= west && lon <= east && lat >= south && lat <= north
}

/** Returns a list of problems in one mountain folder. An empty list means it is valid. */
export function checkMountain(dir) {
  const errors = []
  const pack = join(dir, 'pack')
  if (existsSync(pack)) {
    const required = JSON.parse(readFileSync(join(mountainsDir, 'schema/pack-files.json'), 'utf8'))
    for (const file of required) {
      if (!existsSync(join(pack, file))) errors.push(`${basename(dir)}/pack/${file}: file not found`)
    }
    if (!existsSync(join(dir, 'mountain.json')) && !readdirSync(dir).some(name => name.endsWith('.geojson'))) return errors
  }
  const mountain = read(dir, 'mountain.json', errors)
  if (!mountain) return errors

  const label = `${basename(dir)}/mountain.json`
  if (!validMountain(mountain)) return messages(validMountain).map(message => `${label}: ${message}`)
  if (mountain.id !== basename(dir)) errors.push(`${label}: id "${mountain.id}" must match its folder "${basename(dir)}"`)
  if (!inside(mountain.bounds, mountain.summit.coordinates)) errors.push(`${label}: the summit is outside bounds`)

  for (const { model } of mountain.lifts) {
    if (model && !existsSync(join(liftsDir, model, 'carrier.glb'))) errors.push(`${label}: no lift model "${model}" in assets/lifts`)
  }
  for (const file of readdirSync(dir)) {
    if (file.endsWith('json') && file !== 'mountain.json' && !LAYERS.includes(file.replace(/\.geojson$/, ''))) {
      errors.push(`${basename(dir)}/${file}: not a known layer. Use ${LAYERS.map(layer => `${layer}.geojson`).join(', ')}.`)
    }
  }

  for (const layer of LAYERS) {
    const file = `${layer}.geojson`
    const data = read(dir, file, errors)
    if (!data) continue
    if (data.type !== 'FeatureCollection' || !Array.isArray(data.features)) {
      errors.push(`${basename(dir)}/${file}: must be a GeoJSON FeatureCollection`)
      continue
    }
    data.features.forEach((feature, index) => {
      const title = feature?.properties?.name
      const name = `${basename(dir)}/${file}: "${typeof title === 'string' ? title : `feature ${index}`}"`
      if (feature?.type !== 'Feature' || !feature.properties || !feature.geometry) {
        errors.push(`${name} must be a GeoJSON Feature with properties and geometry`)
      } else if (!validFeature[layer](feature)) {
        errors.push(...messages(validFeature[layer]).map(message => `${name} ${message}`))
      } else if (!closed(feature.geometry)) {
        errors.push(`${name} is an area, so its last point must repeat its first point`)
      } else if (!positions(feature.geometry.coordinates).every(position => inside(mountain.bounds, position))) {
        errors.push(`${name} is outside the mountain's bounds. GeoJSON order is longitude, latitude.`)
      }
    })
  }
  return errors
}

export function listMountains(root = mountainsDir) {
  return readdirSync(root, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && entry.name !== 'schema')
    .map(entry => join(root, entry.name))
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const folders = listMountains(process.argv[2])
  const errors = folders.length ? folders.flatMap(checkMountain) : ['No mountains found']
  if (errors.length) {
    console.error(errors.join('\n'))
    process.exitCode = 1
  } else {
    console.log(`Valid: ${folders.map(folder => basename(folder)).join(', ')}`)
  }
}
