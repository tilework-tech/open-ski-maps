#!/usr/bin/env node
// Refresh the backcountry of built mountains from their packs: whether a map
// offers it, and the computed navigation of those whose config asks for it.
import { existsSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { createPack } from "../engine/pack.js";
import { eligibility } from "./lib/backcountry.mjs";
import { register } from "./lib/catalog.mjs";
import { readJson, readPack, writeNavigation } from "./lib/files.mjs";
import { navigate } from "./lib/navigation.mjs";
import { validatePack } from "./lib/validate.mjs";

const root = resolve(import.meta.dirname, ".."),
  mountains = join(root, "mountains");
const { values: flags, positionals } = parseArgs({
  allowPositionals: true,
  options: { fresh: { type: "boolean" }, help: { type: "boolean" } },
});
if (flags.help) {
  console.error(`Usage: npm run backcountry -- [slug...] [--fresh]

Decides which mountains offer the backcountry layer, and computes hike zones,
cut-back lines, tree density and ski lines where config.json has
"navigation": true. Reads only the packs and 1 m canopy height.`);
  process.exit(0);
}
const slugs = positionals.length
  ? positionals
  : readdirSync(mountains).filter((s) =>
      existsSync(join(mountains, s, "pack/mountain.json")),
    );
let offered = 0;
for (const slug of slugs) {
  const folder = join(mountains, slug, "pack"),
    pack = readPack(folder),
    { navigation } = readJson(join(mountains, slug, "config.json"), {});
  if (navigation)
    await navigate(pack, { work: join(root, ".cache", slug), ...flags });
  const answer = eligibility(createPack(pack));
  if (navigation && !answer.available)
    throw new Error(slug + " asks for navigation, but has no backcountry");
  pack.mountain.backcountry = answer;
  const problems = validatePack(pack);
  if (problems.length) throw new Error(slug + ":\n- " + problems.join("\n- "));
  writeNavigation(folder, pack);
  register(join(mountains, "index.json"), slug, pack);
  offered += answer.available;
  if (navigation || positionals.length)
    console.log(
      slug.padEnd(28),
      answer.available ? answer.because.join(" · ") : "no backcountry",
      navigation
        ? `· ${pack.navigation.corridors.length} lines, ${pack.navigation.cutback.length} cut-back lines, ${Math.round(pack.grids.navigation.length / 1024)} kB grid`
        : "",
    );
}
console.log(`${offered} of ${slugs.length} mountains offer backcountry`);
