// Ranks the resorts of the United States and Canada by size, to decide which to build next:
//   node tools/rank-resorts.mjs [ski_areas.geojson]
// Without a file it downloads the ski areas of OpenSkiMap (about 20 MB). Writes pipeline/top-250-na.json.
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const DATA = 'https://tiles.openskimap.org/geojson/ski_areas.geojson'
const SIZE = 250
/** Resorts on the ground of one map are at most this far from its center. */
const SAME_PLACE_KM = 2

/** Clubs for members. They have no public report, so a map of one cannot have live status. */
const CLUBS = /^(Yellowstone Club|Wasatch Peaks Ranch|The Hermitage Club|Osler Bluff|Craigleith Ski Club|Alpine Ski Club|Georgian Peaks|Devil.s Glen|Beaver Valley Ski)/

/** What a resort is measured by: its weight, and the value that earns all of it. */
const measures = {
  vertical_m: { weight: 35, full: 1000 },
  length_km: { weight: 25, full: 120 },
  trails: { weight: 20, full: 200 },
  aerialLifts: { weight: 20, full: 25 },
}
// Tows and carpets say little about the size of a resort.
const SURFACE = /tow|carpet|platter|t-bar|j-bar|drag/

function distance([lon, lat], [lon2, lat2]) {
  const east = (lon2 - lon) * Math.cos((lat * Math.PI) / 180)
  return Math.hypot(east, lat2 - lat) * 111.2
}

const sum = (list, value) => list.reduce((total, item) => total + (value(item) ?? 0), 0)

function facts({ properties: p }) {
  const place = p.places?.find((x) => ['US', 'CA'].includes(x.iso3166_1Alpha2))
  if (!place || p.status !== 'operating' || !p.activities.includes('downhill') || !p.viewportHint) return []
  // Runs, lifts and heights are measured from OpenStreetMap, also where its outline of the resort is missing.
  const runs = Object.values(p.statistics?.runs?.byActivity?.downhill?.byDifficulty ?? {})
  const lifts = Object.entries(p.statistics?.lifts?.byType ?? {})
  const { minElevation, maxElevation } = p.statistics ?? {}
  const found = {
    name: p.name?.split(';')[0].replace(/,.*\bQ\d+$/, ''),
    state: place.iso3166_2?.split('-')[1],
    country: place.iso3166_1Alpha2,
    center: p.viewportHint.center.map((n) => +n.toFixed(4)),
    vertical_m: Math.round(maxElevation - minElevation),
    trails: sum(runs, (r) => r.count),
    length_km: Math.round(sum(runs, (r) => r.lengthInKm)),
    lifts: sum(lifts, ([, l]) => l.count),
    aerialLifts: sum(lifts, ([type, l]) => (SURFACE.test(type.replaceAll('_', '-')) ? 0 : l.count)),
  }
  if (!found.name || !found.trails || !found.lifts || !(found.vertical_m > 0)) return []
  const score = sum(Object.entries(measures), ([key, { weight, full }]) => weight * Math.sqrt(Math.min(1, found[key] / full)))
  return [{ ...found, score: +score.toFixed(1), source: 'https://openskimap.org/?obj=' + p.id }]
}

/** The resorts, largest first. `catalog` is mountains/index.json. */
export function rank(areas, catalog, size = SIZE) {
  const resorts = areas
    .flatMap(facts)
    .filter((r, i, all) => !all.slice(0, i).some((other) => other.name === r.name && distance(other.center, r.center) < SAME_PLACE_KM))
  const maps = new Map()
  for (const { slug, center, source } of catalog) {
    const near = resorts
      .map((r) => [r, distance(r.center, center)])
      .filter(([, km]) => km < SAME_PLACE_KM)
      .sort((a, b) => a[1] - b[1])
    const resort = resorts.find((r) => r.source.split('obj=')[1] === source.split('obj=')[1]) ?? near[0]?.[0]
    if (resort && !maps.has(resort)) maps.set(resort, slug)
  }
  return resorts
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name) || a.source.localeCompare(b.source))
    .slice(0, size)
    .map((resort, i) => ({ rank: i + 1, slug: maps.get(resort), status: maps.has(resort) ? 'live' : 'next', membersOnly: CLUBS.test(resort.name) || undefined, ...resort }))
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.argv[2]
  const { features } = file ? JSON.parse(readFileSync(file, 'utf8')) : await (await fetch(DATA)).json()
  const at = (path) => new URL('../' + path, import.meta.url)
  const resorts = rank(features, JSON.parse(readFileSync(at('mountains/index.json'), 'utf8')))
  const header = {
    license: 'ODbL-1.0',
    attribution: 'OpenSkiData / OpenSkiMap.org, © OpenStreetMap contributors',
    data: DATA,
    method: 'Score out of 100: ' + Object.entries(measures).map(([key, { weight, full }]) => `${weight} × √(${key} / ${full})`).join(' + ') + ', each part at most its weight. Written by tools/rank-resorts.mjs.',
  }
  // The short lists stay on one line, as the formatter wants them.
  const text = JSON.stringify({ ...header, resorts }, null, 2).replace(/\[\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]/g, '[$1, $2]')
  writeFileSync(at('pipeline/top-250-na.json'), text + '\n')
  const live = resorts.filter((r) => r.status === 'live').length
  console.log(`${resorts.length} resorts: ${live} live, ${resorts.length - live} next`)
}
