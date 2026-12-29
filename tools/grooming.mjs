// node tools/grooming.mjs tags.json geometry.json > assets/grooming.json
// Overpass JSON: out tags for ways with piste:grooming, out geom for classic.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { pathKey } from "../engine/grooming-key.js";

const read = (file) => JSON.parse(readFileSync(file));
const tags = read(process.argv[2]),
  geometry = read(process.argv[3]);
const ways = new Map(geometry.elements.map((w) => [String(w.id), w]));
const excluded = new Set(
  tags.elements
    .filter((w) => w.tags["piste:grooming"] !== "classic")
    .map((w) => String(w.id)),
);
const verified = {},
  blocked = {};
for (const slug of readdirSync("mountains")) {
  const dir = "mountains/" + slug + "/pack/";
  if (!existsSync(dir + "trails.json")) continue;
  const mountain = read(dir + "mountain.json"),
    trails = read(dir + "trails.json");
  if (trails.license !== "ODbL-1.0") continue;
  const {
    origin: [north, west],
    metersPerDegree: [latScale, lonScale],
  } = mountain.projection;
  const project = ({ lat, lon }) => [
    Math.round((lon - west) * lonScale),
    Math.round((north - lat) * latScale),
  ];
  for (const { id, path, area, glade } of trails.features) {
    if (area || glade) continue;
    const w = ways.get(id),
      t = w?.tags;
    if (
      excluded.has(id) ||
      (t &&
        (t["piste:type"] !== "downhill" ||
          t["piste:difficulty"] === "freeride" ||
          [t.gladed, t["piste:gladed"]].some((v) =>
            ["yes", "true", "1"].includes(v),
          )))
    ) {
      blocked[id] = true;
      continue;
    }
    if (t?.["piste:grooming"] !== "classic") continue;
    const points = w.geometry.map(project);
    const start = path.findIndex(
      ([x, z], i) =>
        x === points[0][0] &&
        z === points[0][1] &&
        points.every(
          ([a, b], k) => path[i + k]?.[0] === a && path[i + k][1] === b,
        ),
    );
    if (start < 0) continue;
    const key = pathKey(path);
    verified[id] =
      path.length === points.length ? key : [key, start, start + points.length];
  }
}
console.log(
  JSON.stringify({
    license: "ODbL-1.0",
    source:
      "© OpenStreetMap contributors, https://www.openstreetmap.org/copyright",
    asOf: geometry.osm3s.timestamp_osm_base,
    verified,
    blocked: Object.keys(blocked),
  }),
);
