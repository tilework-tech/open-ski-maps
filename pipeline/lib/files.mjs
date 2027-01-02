import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { LAYERS, OPTIONAL } from "../../engine/pack.js";

const read = (file) => JSON.parse(readFileSync(file, "utf8"));

// One feature per line keeps the files compact and their diffs readable.
function stringify(value) {
  const compact = (v) => JSON.stringify(v);
  if (Array.isArray(value))
    return "[\n" + value.map(compact).join(",\n") + "\n]\n";
  const parts = Object.entries(value).map(
    ([key, v]) =>
      compact(key) +
      ": " +
      (Array.isArray(v) && v.length && typeof v[0] === "object"
        ? "[\n" + v.map(compact).join(",\n") + "\n]"
        : compact(v)),
  );
  return "{\n" + parts.join(",\n") + "\n}\n";
}
export function readPack(folder) {
  const mountain = read(join(folder, "mountain.json"));
  const raw = { mountain, grids: {} };
  for (const name of LAYERS) raw[name] = read(join(folder, name + ".json"));
  for (const name of Object.keys(OPTIONAL)) {
    const file = mountain.files?.[name];
    if (file) raw[name] = read(join(folder, file));
  }
  for (const [name, { file }] of Object.entries(mountain.terrain))
    raw.grids[name] = new Uint8Array(readFileSync(join(folder, file)));
  if (raw.lodges.buildings.some((b) => b.model))
    raw.lodgeModels = readFileSync(join(folder, "lodges.glb"));
  const { detail } = mountain;
  // A tile that is missing stays away, and validation names it.
  if (detail)
    raw.tiles = Object.fromEntries(
      detail.tiles
        .map((key) => [key, join(folder, detail.folder, key + ".bin")])
        .filter(([, file]) => existsSync(file))
        .map(([key, file]) => [key, new Uint8Array(readFileSync(file))]),
    );
  return raw;
}
/** Write the streamed ground of a pack in place of what was there. */
export function writeDetail(folder, { mountain: { detail }, tiles }) {
  if (!detail) return;
  const into = join(folder, detail.folder);
  rmSync(into, { recursive: true, force: true });
  mkdirSync(into, { recursive: true });
  for (const key of detail.tiles)
    writeFileSync(join(into, key + ".bin"), tiles[key]);
}
export function writeLodges(folder, layer, models) {
  writeFileSync(join(folder, "lodges.json"), stringify(layer));
  if (models) writeFileSync(join(folder, "lodges.glb"), models);
}
export function writePack(folder, raw) {
  mkdirSync(folder, { recursive: true });
  const files = {};
  for (const [name, file] of Object.entries(OPTIONAL))
    if (raw[name]) {
      files[name] = file;
      writeFileSync(join(folder, file), stringify(raw[name]));
    }
  writeLodges(folder, raw.lodges, raw.lodgeModels);
  for (const name of LAYERS)
    if (name !== "lodges")
      writeFileSync(join(folder, name + ".json"), stringify(raw[name]));
  for (const [name, { file }] of Object.entries(raw.mountain.terrain))
    writeFileSync(join(folder, file), raw.grids[name]);
  writeDetail(folder, raw);
  writeFileSync(
    join(folder, "mountain.json"),
    JSON.stringify({ ...raw.mountain, files }, null, 2) + "\n",
  );
}
/** Write the computed navigation and the description of a pack, and nothing else. */
export function writeNavigation(folder, { mountain, navigation, grids }) {
  const { terrain, files } = mountain,
    out = { ...mountain };
  if (navigation) {
    out.files = { ...files, navigation: OPTIONAL.navigation };
    writeFileSync(join(folder, OPTIONAL.navigation), stringify(navigation));
    writeFileSync(join(folder, terrain.navigation.file), grids.navigation);
  } else {
    rmSync(join(folder, OPTIONAL.navigation), { force: true });
    rmSync(join(folder, "navigation.bin"), { force: true });
  }
  writeFileSync(
    join(folder, "mountain.json"),
    JSON.stringify(out, null, 2) + "\n",
  );
}
export const readJson = (file, fallback) =>
  existsSync(file) ? read(file) : fallback;
/** Write the lifts of a pack, and nothing else. */
export const writeLifts = (folder, lifts) =>
  writeFileSync(join(folder, "lifts.json"), stringify(lifts));
/** Preserve all other layers and the original filenames in legacy packs. */
export function writeTrails(folder, { mountain, trails }) {
  writeFileSync(join(folder, "trails.json"), stringify(trails));
  writeFileSync(
    join(folder, "mountain.json"),
    JSON.stringify(mountain, null, 2) + "\n",
  );
}
