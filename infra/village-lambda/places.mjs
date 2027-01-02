// Turns an answer of Overpass into the places that help a skier in town: parking, buses, ski shops,
// food and essentials, without what the map already shows.

/** How many places a mountain gets, so that a large town stays readable. */
const MOST = 120
/** What each category gets before the nearest of all others fill the rest. */
const SHARES = { parking: 30, transit: 25, ski: 20, dining: 30, essentials: 15 }
/** In meters: how near a lift parking without a name has to be, and how far apart two objects can be that are one place. */
const BESIDE_LIFT = 250,
  SAME_LODGE = 250,
  SAME_PLACE = 150
/** Stations and named parking are worth a walk of this many meters more. */
const WORTH = 1000

/** By tag and value: the category, and the words on the card. */
const KINDS = {
  amenity: {
    parking: ['parking', 'Parking'],
    bus_station: ['transit', 'Bus station'],
    ski_rental: ['ski', 'Ski rental'],
    restaurant: ['dining', 'Restaurant'],
    bar: ['dining', 'Bar'],
    pub: ['dining', 'Pub'],
    cafe: ['dining', 'Cafe'],
    fast_food: ['dining', 'Quick service'],
    pharmacy: ['essentials', 'Pharmacy'],
    clinic: ['essentials', 'Clinic'],
    hospital: ['essentials', 'Hospital'],
  },
  shop: {
    ski: ['ski', 'Ski shop'],
    sports: ['ski', 'Sports shop'],
    outdoor: ['ski', 'Outdoor shop'],
    supermarket: ['essentials', 'Supermarket'],
    convenience: ['essentials', 'Convenience store'],
  },
  highway: { bus_stop: ['transit', 'Bus stop'] },
  public_transport: { station: ['transit', 'Station'], platform: ['transit', 'Stop'] },
}
const STATIONS = ['Bus station', 'Station']

const DEGREE = 111320
/** A function that gives the meters between two places on this map. */
const ruler =
  ([lat]) =>
  (a, b) =>
    Math.hypot(a[0] - b[0], (a[1] - b[1]) * Math.cos((lat * Math.PI) / 180)) * DEGREE

/** South, west, north and east of a map. */
export function bounds({ center: [lat, lon], radius }) {
  const up = radius / DEGREE,
    across = up / Math.cos((lat * Math.PI) / 180)
  return [lat - up, lon - across, lat + up, lon + across]
}

export function villageQuery(map, seconds) {
  const any = (values) => `"^(${Object.keys(values).join('|')})$"`
  const wanted = Object.entries(KINDS).map(([tag, values]) => `nwr["${tag}"~${any(values)}];`)
  const box = bounds(map).map((v) => v.toFixed(5))
  return `[out:json][timeout:${seconds}][maxsize:67108864][bbox:${box}];\n(${wanted.join('')});\nout tags center;`
}

const clean = (text, longest) => text?.replace(/\s+/g, ' ').trim().slice(0, longest) || undefined
const plain = (name) => name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const website = (tags) => [tags.website, tags['contact:website']].find((url) => url?.length < 300 && /^https?:\/\//i.test(url) && URL.canParse(url))

/** One object of OpenStreetMap as a place, or null when it is none for the map. */
function placeOf({ type, id, tags = {}, center, ...own }) {
  const { lat, lon } = center ?? own
  const [category, kind] = Object.entries(KINDS).flatMap(([tag, values]) => (Object.hasOwn(values, tags[tag]) ? [values[tags[tag]]] : []))[0] ?? []
  // Stations of lifts are on the map as lifts.
  if (!category || !Number.isFinite(lat) || !Number.isFinite(lon) || tags.aerialway) return null
  if (['private', 'no', 'permit', 'residents'].includes(tags.access) || ['closed', 'off'].includes(tags.opening_hours)) return null
  const name = clean(tags.name, 80)
  if (!name && category !== 'parking') return null
  return {
    id: type[0] + id,
    number: String(id),
    name: name ?? kind,
    named: !!name,
    category,
    kind,
    lat: +lat.toFixed(6),
    lon: +lon.toFixed(6),
    url: website(tags),
    hours: clean(tags.opening_hours, 120),
    fee: category === 'parking' && ['yes', 'no'].includes(tags.fee) ? tags.fee : undefined,
  }
}

/**
 * The places of a map, with the most useful first. `lifts` are the bottom stations, and `known` the
 * lodges and restaurants that the map has already, each as [id, name, latitude, longitude].
 */
export function villagePlaces(elements, map) {
  const apart = ruler(map.center),
    at = (p) => [p.lat, p.lon],
    [south, west, north, east] = bounds(map)
  const ids = new Set(map.known.map(([id]) => id)),
    lodges = map.known.map(([, name, ...place]) => [plain(name), place])
  const walk = (p) => Math.min(...[...map.lifts, ...(map.lifts.length ? [] : [map.center])].map((lift) => apart(at(p), lift)))
  const found = elements
    .map(placeOf)
    .filter((p) => p && p.lat > south && p.lat < north && p.lon > west && p.lon < east)
    .filter((p) => !ids.has(p.number) && !lodges.some(([name, place]) => name === plain(p.name) && apart(at(p), place) < SAME_LODGE))
    .map((p) => ({ ...p, walk: walk(p) }))
    .filter((p) => p.named || p.walk < BESIDE_LIFT)
    .map((p) => ({ ...p, far: p.walk - (STATIONS.includes(p.kind) || (p.category === 'parking' && p.named) ? WORTH : 0) }))
    .sort((a, b) => a.far - b.far || (a.id < b.id ? -1 : 1))
  const one = []
  for (const p of found)
    if (!one.some((other) => other.category === p.category && plain(other.name) === plain(p.name) && apart(at(p), at(other)) < SAME_PLACE)) one.push(p)

  const turn = {}
  for (const p of one) p.turn = turn[p.category] = (turn[p.category] ?? 0) + 1
  const first = one.filter((p) => p.turn <= SHARES[p.category]),
    rest = one.filter((p) => p.turn > SHARES[p.category])
  // The nearest of each category come first, so that a view with little room shows some of all.
  const order = Object.keys(SHARES)
  return [...first, ...rest.slice(0, MOST - first.length)]
    .sort((a, b) => a.turn - b.turn || order.indexOf(a.category) - order.indexOf(b.category))
    .map(({ number, named, walk, far, turn, ...place }) => place)
}
