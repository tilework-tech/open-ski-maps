// Marks the lifts of existing packs whose seat count nobody recorded, so that the
// map does not show a guess as a fact. A full build does the same for its mountain.
//   node pipeline/build-seats.mjs [slug ...]
import { readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { readJson, readPack, writeLifts } from "./lib/files.mjs";
import { markSeats } from "./lib/layers.mjs";
import { overpass } from "./lib/osm.mjs";
import { validatePack } from "./lib/validate.mjs";

const mountains = resolve(import.meta.dirname, "../mountains"),
  chosen = process.argv.slice(2),
  slugs = (chosen.length ? chosen : readdirSync(mountains)).filter((slug) =>
    readJson(join(mountains, slug, "pack/lifts.json")),
  );
const packs = slugs.map((slug) => ({
  slug,
  folder: join(mountains, slug, "pack"),
  config: readJson(join(mountains, slug, "config.json"), {}),
  lifts: readJson(join(mountains, slug, "pack/lifts.json")),
}));
const ids = packs.flatMap(({ lifts }) =>
    lifts.features.map(({ id }) => id).filter((id) => /^\d+$/.test(id)),
  ),
  tags = new Map();
const { elements, osm3s } = await overpass(
  `[out:json][timeout:180];way(id:${ids.join()});out tags;`,
);
for (const way of elements) tags.set(String(way.id), way.tags ?? {});

let marked = 0;
for (const { slug, folder, config, lifts } of packs) {
  const names = markSeats(lifts.features, tags, config.lifts);
  marked += names.length;
  const problems = validatePack({ ...readPack(folder), lifts });
  if (problems.length) throw new Error(slug + ": " + problems.join("\n"));
  writeLifts(folder, lifts);
  if (names.length) console.log(slug + ": " + names.join(", "));
}
console.log(
  `${marked} of ${ids.length} lifts in ${slugs.length} packs have no recorded seat count, by OpenStreetMap at ${osm3s.timestamp_osm_base}`,
);
