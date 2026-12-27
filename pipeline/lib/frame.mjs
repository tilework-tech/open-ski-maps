// A local flat frame in meters around one resort, and the tile grids it touches.
const rad = Math.PI / 180;

export function frameFor({ center: [lat, lon] }, radius) {
  const perLat = 111132.95 - 559.82 * Math.cos(2 * lat * rad),
    perLon = 111412.84 * Math.cos(lat * rad) - 93.5 * Math.cos(3 * lat * rad);
  const metersPerDegree = [perLat, perLon].map((v) => +v.toFixed(1));
  const project = ([a, b]) => [
    Math.round((b - lon) * metersPerDegree[1]),
    Math.round((lat - a) * metersPerDegree[0]),
  ];
  const locate = (x, z) => [
    lat - z / metersPerDegree[0],
    lon + x / metersPerDegree[1],
  ];
  const [north, west] = locate(-radius, -radius),
    [south, east] = locate(radius, radius);
  return {
    origin: [lat, lon],
    metersPerDegree,
    radius,
    bounds: [west, south, east, north],
    project,
    locate,
    inside: ([x, z], margin = 0) =>
      Math.max(Math.abs(x), Math.abs(z)) <= radius - margin,
  };
}

const column = (lon, z) => Math.floor(((lon + 180) / 360) * 2 ** z);
const row = (lat, z) =>
  Math.floor(((1 - Math.asinh(Math.tan(lat * rad)) / Math.PI) / 2) * 2 ** z);
export function tiles([west, south, east, north], z) {
  const out = [];
  for (let y = row(north, z); y <= row(south, z); y++)
    for (let x = column(west, z); x <= column(east, z); x++)
      out.push({ x, y, z });
  return out;
}
export const quadkeys = (bounds, zoom) =>
  tiles(bounds, zoom).map(({ x, y }) =>
    Array.from({ length: zoom }, (_, i) => {
      const bit = zoom - 1 - i;
      return ((x >> bit) & 1) + 2 * ((y >> bit) & 1);
    }).join(""),
  );
/** ESA WorldCover 2021 tiles, named by their south-west corner every 3 degrees. */
export function landCoverTiles([west, south, east, north]) {
  const out = [];
  const step = (v) => Math.floor(v / 3) * 3;
  const name = (v, digits, [plus, minus]) =>
    (v < 0 ? minus : plus) + String(Math.abs(v)).padStart(digits, "0");
  for (let lat = step(south); lat <= step(north); lat += 3)
    for (let lon = step(west); lon <= step(east); lon += 3)
      out.push(
        "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_" +
          `${name(lat, 2, "NS")}${name(lon, 3, "EW")}_Map.tif`,
      );
  return out;
}
export const terrariumTiles = (bounds, zoom) =>
  tiles(bounds, zoom).map((t) => ({
    ...t,
    url: `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${t.z}/${t.x}/${t.y}.png`,
  }));
