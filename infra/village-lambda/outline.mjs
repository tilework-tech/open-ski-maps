/** The number of an object in OpenStreetMap, from the ID that a pack gives it. Null for other sources. */
const numberOf = (id) => id.match(/^(?:lodge[-:])?(?:(?:node|way|relation)[-:])?(\d+)$/)?.[1] ?? null

/** What the function needs from a pack: where the map is, where its lifts start, and which places it shows already. */
export function outline({ mountain: { projection, radius_m: radius }, lodges: { lodges, places }, lifts }) {
  const [lat, lon] = projection.origin,
    [perLat, perLon] = projection.metersPerDegree
  const locate = ([x, z]) => [+(lat - z / perLat).toFixed(5), +(lon + x / perLon).toFixed(5)]
  return {
    center: [lat, lon],
    radius,
    // The path of a lift starts at its bottom.
    lifts: lifts.features.filter((lift) => !lift.retired).map(({ path }) => locate(path[0])),
    known: [...lodges, ...places.filter((place) => place.kind !== 'peak')].map(({ id, name, point }) => [numberOf(id), name, ...locate(point)]),
  }
}
