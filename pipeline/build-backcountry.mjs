#!/usr/bin/env node
// Refresh the backcountry of built mountains from their packs: whether a map
// offers it, and navigation for eligible mountains unless opted out.
import { existsSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { facts, register } from "./lib/catalog.mjs";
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
cut-back lines, tree density and ski lines unless config.json has
"navigation": false. Reads only the packs and 1 m canopy height.`);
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
    { navigation, liftAccessOnly } = readJson(
      join(mountains, slug, "config.json"),
      {},
    );
  await navigate(pack, {
    work: join(root, ".cache", slug),
    navigation,
    liftAccessOnly,
    exclusions: readJson(join(mountains, slug, "ski-line-exclusions.json"), []),
    ...flags,
  });
  const answer = pack.mountain.backcountry;
  const problems = validatePack(pack);
  if (problems.length) throw new Error(slug + ":\n- " + problems.join("\n- "));
  writeNavigation(folder, pack);
  register(join(mountains, "index.json"), slug, pack);
  const available = facts(pack).backcountry;
  offered += available;
  if (pack.navigation || positionals.length)
    console.log(
      slug.padEnd(28),
      available ? answer.because.join(" · ") : "no backcountry",
      pack.navigation
        ? `· ${pack.navigation.corridors.length} lines, ${pack.navigation.cutback.length} cut-back lines, ${Math.round(pack.grids.navigation.length / 1024)} kB grid`
        : "",
    );
}
console.log(`${offered} of ${slugs.length} mountains offer backcountry`);
