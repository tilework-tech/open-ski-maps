import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { checkMountain, listMountains } from './check-mountains.mjs'

const committed = fileURLToPath(new URL('../mountains/', import.meta.url))
let root
let dir

const mountain = {
  id: 'testberg',
  name: 'Testberg',
  region: 'Vermont, USA',
  summit: { name: 'Testberg Peak', elevation_m: 1200, coordinates: [-72.82, 43.6], source: 'Test survey' },
  bounds: [-72.9, 43.5, -72.7, 43.7],
  status: 'in-progress',
  lifts: [{ name: 'Test Lift', type: 'gondola', riders: 8, model: 'k1' }],
}
const glade = {
  type: 'Feature',
  properties: { name: 'Test Glade', difficulty: 'black', source: 'GPS track by the contributor, 2026-02-01' },
  geometry: { type: 'LineString', coordinates: [[-72.81, 43.61], [-72.811, 43.612]] },
}

const write = (file, data) => writeFileSync(join(dir, file), typeof data === 'string' ? data : JSON.stringify(data))
const layer = (name, ...features) => write(`${name}.geojson`, { type: 'FeatureCollection', features })
const errors = () => checkMountain(dir).join('\n')

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'mountains-'))
  dir = join(root, 'testberg')
  mkdirSync(dir)
  write('mountain.json', mountain)
  for (const name of ['trails', 'glades', 'pois', 'backcountry']) layer(name)
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

test('every mountain in the repository is valid', () => {
  const found = listMountains(committed)
  expect(found.length).toBeGreaterThan(0)
  for (const path of found) expect(checkMountain(path)).toEqual([])
})

test('a contributor can add a glade', () => {
  layer('glades', glade)
  expect(checkMountain(dir)).toEqual([])
})

test('a feature without a source is rejected and named', () => {
  const { source, ...properties } = glade.properties
  layer('glades', { ...glade, properties })
  expect(errors()).toMatch(/glades\.geojson.*Test Glade.*source/)
})

test('swapped latitude and longitude is reported as outside the mountain', () => {
  const coordinates = glade.geometry.coordinates.map(([lon, lat]) => [lat, lon])
  layer('glades', { ...glade, geometry: { type: 'LineString', coordinates } })
  expect(errors()).toMatch(/glades\.geojson.*Test Glade.*outside.*longitude, latitude/)
})

test('an unknown difficulty is rejected with the allowed values', () => {
  layer('glades', { ...glade, properties: { ...glade.properties, difficulty: 'gnarly' } })
  expect(errors()).toMatch(/glades\.geojson.*Test Glade.*difficulty.*green.*blue.*black/)
})

test('a backcountry line must say how skiers get out', () => {
  layer('backcountry', glade)
  expect(errors()).toMatch(/backcountry\.geojson.*Test Glade.*egress/)
  layer('backcountry', { ...glade, properties: { ...glade.properties, egress: 'Follow the brook to the road.' } })
  expect(errors()).toBe('')
})

test('a point of interest must be a point', () => {
  const properties = { name: 'Test Lodge', kind: 'lodge', source: 'Visited by the contributor' }
  layer('pois', { type: 'Feature', properties, geometry: glade.geometry })
  expect(errors()).toMatch(/pois\.geojson.*Test Lodge.*geometry/)
  layer('pois', { type: 'Feature', properties, geometry: { type: 'Point', coordinates: [-72.8, 43.6] } })
  expect(errors()).toBe('')
})

const area = ring => ({ ...glade, geometry: { type: 'Polygon', coordinates: [ring] } })
const corners = [[-72.81, 43.61], [-72.811, 43.612], [-72.812, 43.61]]

test('an area must return to its first point', () => {
  layer('glades', area([...corners, [-72.813, 43.611]]))
  expect(errors()).toMatch(/glades\.geojson.*Test Glade.*first point/)
  layer('glades', area([...corners, corners[0]]))
  expect(errors()).toBe('')
})

test('a misspelled property is reported so hazards are never lost', () => {
  const properties = { ...glade.properties, egress: 'Follow the brook to the road.', hazard: ['cliff'] }
  layer('backcountry', { ...glade, properties })
  expect(errors()).toMatch(/backcountry\.geojson.*Test Glade.*hazard/)
})

test('a blank source does not count as a source', () => {
  layer('glades', { ...glade, properties: { ...glade.properties, source: '  ' } })
  expect(errors()).toMatch(/Test Glade.*source/)
})

test('a name that is not text is reported instead of crashing', () => {
  layer('glades', { ...glade, properties: { ...glade.properties, name: { toString: 1 } } })
  expect(errors()).toMatch(/glades\.geojson.*feature 0.*name/)
})

test('a file the map would ignore is reported', () => {
  writeFileSync(join(dir, 'glade.geojson'), '{}')
  expect(errors()).toMatch(/glade\.geojson.*not a known layer/)
})

test('a lift can only use a model that exists', () => {
  write('mountain.json', { ...mountain, lifts: [{ ...mountain.lifts[0], model: 'k9' }] })
  expect(errors()).toMatch(/mountain\.json.*k9.*assets\/lifts/)
})

test('bounds must be real longitudes and latitudes', () => {
  write('mountain.json', { ...mountain, bounds: [-999, -999, 999, 999] })
  expect(errors()).toMatch(/mountain\.json.*bounds/)
})

test('a missing layer file is reported', () => {
  rmSync(join(dir, 'trails.geojson'))
  expect(errors()).toMatch(/trails\.geojson.*not found/)
})

test.each([['{ "type": ', /pois\.geojson.*not valid JSON/], ['null', /pois\.geojson.*object/]])(
  'a layer containing %j is reported instead of crashing',
  (content, message) => {
    write('pois.geojson', content)
    expect(errors()).toMatch(message)
  },
)

test('the folder name must match the mountain id', () => {
  write('mountain.json', { ...mountain, id: 'pico' })
  expect(errors()).toMatch(/id "pico".*folder "testberg"/)
})

test('a folder without mountain.json is reported, not skipped', () => {
  mkdirSync(join(root, 'empty-peak'))
  expect(listMountains(root).flatMap(checkMountain).join('\n')).toMatch(/empty-peak.*mountain\.json.*not found/)
})

test('the command fails and prints the problem when a mountain is invalid', () => {
  const command = fileURLToPath(new URL('./check-mountains.mjs', import.meta.url))
  const run = () => execFileSync(process.execPath, [command, root], { encoding: 'utf8', stdio: 'pipe' })
  expect(run()).toContain('testberg')
  rmSync(join(dir, 'trails.geojson'))
  expect(run).toThrow(/trails\.geojson/)
  rmSync(dir, { recursive: true })
  expect(run).toThrow(/No mountains/)
})

test('a standalone render pack needs no empty contribution layers', () => {
  const packDir = join(root, 'other', 'pack')
  mkdirSync(packDir, {recursive:true})
  for (const file of ['field.json','osm.json','snapshot.json','mountain.json','cover.png','lighting.png']) {
    writeFileSync(join(packDir, file),'{}')
  }
  expect(checkMountain(join(root,'other'))).toEqual([])
  rmSync(join(packDir,'cover.png'))
  expect(checkMountain(join(root,'other')).join(' ')).toMatch(/cover.png/)
})
