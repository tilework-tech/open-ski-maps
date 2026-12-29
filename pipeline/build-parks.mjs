// Rebuild park classifications on an existing pack's terrain. Supply a saved
// resortQuery response to replay the exact OSM extract without network access.
import { join, resolve } from "node:path";
import { createPack } from "../engine/pack.js";
import { register } from "./lib/catalog.mjs";
import { resolveConfig } from "./lib/config.mjs";
import { readJson, readPack, writeTrails } from "./lib/files.mjs";
import { frameFor } from "./lib/frame.mjs";
import { buildLayers } from "./lib/layers.mjs";
import { overpass, resortQuery } from "./lib/osm.mjs";
import { validatePack } from "./lib/validate.mjs";
import { views } from "./lib/view.mjs";

const [slug, extract] = process.argv.slice(2);
if (!slug)
  throw new Error("Usage: node pipeline/build-parks.mjs <slug> [osm.json]");
const mountains = resolve(import.meta.dirname, "../mountains"),
  home = join(mountains, slug),
  folder = join(home, "pack"),
  config = resolveConfig(readJson(join(home, "config.json"))),
  pack = readPack(folder),
  { mountain, trails } = pack,
  terrain = createPack(pack),
  frame = frameFor(mountain, mountain.radius_m);
const osm = extract
  ? readJson(extract)
  : await overpass(resortQuery(frame.bounds));
if (
  osm.remark ||
  !osm.osm3s?.timestamp_osm_base ||
  trails.license !== "ODbL-1.0"
)
  throw new Error("Expected an OSM extract and an ODbL trail layer");
const input = {
  config: { ...config, areas: undefined, cameras: undefined },
  frame: { ...frame, project: terrain.project },
  elements: osm.elements,
  elevation: (x, z) => terrain.dem[terrain.cell(x, z)] * terrain.demScale,
  slopeAt: (x, z) => terrain.slope[terrain.cell(x, z)],
};
const rebuilt = buildLayers(input).trails.features;
const existing = new Map(trails.features.map((t) => [t.id, t]));
for (const old of existing.values())
  if (old.park && !rebuilt.some((t) => t.id === old.id && t.park))
    throw new Error(
      old.id + " lost its park designation. Review and rebuild the mountain.",
    );
for (const t of rebuilt.filter((t) => t.park)) {
  const old = existing.get(t.id);
  if (!old) {
    trails.features.push(t);
    continue;
  }
  if (
    t.name !== old.name ||
    JSON.stringify(t.path) !== JSON.stringify(old.path)
  )
    throw new Error(t.id + " changed in OSM. Review and rebuild the mountain.");
  old.park = true;
  old.halfpipe = t.halfpipe;
}
if (trails.features.length !== existing.size) {
  mountain.stats = views({
    ...input,
    config: { ...input.config, elevation: mountain.elevation },
    trails: trails.features,
    lifts: pack.lifts.features,
    lodges: pack.lodges.lodges,
    places: pack.lodges.places,
  }).stats;
}
const problems = validatePack(pack);
if (problems.length) throw new Error(problems.join("\n"));
writeTrails(folder, pack);
register(join(mountains, "index.json"), slug, pack);
console.log(
  slug,
  osm.osm3s.timestamp_osm_base,
  trails.features.filter((t) => t.park).map((t) => t.name || t.id),
);
