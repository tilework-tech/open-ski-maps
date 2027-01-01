#!/usr/bin/env node
// Add streamed 1 m ground to a built mountain, and change nothing else in it.
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { DETAIL, encodeGrid } from "../engine/pack.js";
import { resolveConfig } from "./lib/config.mjs";
import { detailTiles } from "./lib/detail.mjs";
import { elevationSources, skipSurveys } from "./lib/elevation.mjs";
import { readPack, writeDetail } from "./lib/files.mjs";
import { frameFor } from "./lib/frame.mjs";
import { cache } from "./lib/http.mjs";
import { python } from "./lib/python.mjs";
import { validatePack } from "./lib/validate.mjs";

const slugs = process.argv.slice(2);
if (!slugs.length || slugs.some((slug) => slug.startsWith("-"))) {
  console.error(`Usage: npm run detail -- <slug>...

Streams real 1 m lidar ground near the runs and lifts of a built mountain. Writes
mountains/<slug>/pack/detail/ and its entry in mountain.json.`);
  process.exit(1);
}
const root = resolve(import.meta.dirname, "..");
/** Steps of the stored heights, in meters. Finer ones show no more and cost a quarter more. */
const SCALE = 0.1;

async function build(slug) {
  const home = join(root, "mountains", slug),
    folder = join(home, "pack"),
    work = join(root, ".cache", slug),
    out = join(work, "detail");
  const pack = readPack(folder),
    { mountain } = pack,
    config = resolveConfig(
      JSON.parse(readFileSync(join(home, "config.json"), "utf8")),
    ),
    frame = frameFor({ center: mountain.projection.origin }, mountain.radius_m);
  const load = cache(work);
  const found = await load(
    "surveys",
    [frame.bounds, config.country, config.state, config.usgsSurveys],
    () => elevationSources(frame, config),
  );
  const { lidar } = skipSurveys(found.lidar, config.skipLidar),
    tiles = detailTiles(pack);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const spec = join(work, "detail.json");
  writeFileSync(
    spec,
    JSON.stringify({
      origin: mountain.projection.origin,
      metersPerDegree: mountain.projection.metersPerDegree,
      radius: mountain.radius_m,
      spacing: mountain.terrain.dem.spacing_m,
      scale: SCALE,
      lidar,
      seamless: found.seamless,
      tiles,
    }),
  );
  const run = spawnSync(
    python(),
    [join(root, "pipeline/raster/detail.py"), spec, out],
    { stdio: ["ignore", process.stderr, process.stderr] },
  );
  if (run.status !== 0) throw new Error("detail.py failed");
  const report = JSON.parse(readFileSync(join(out, "report.json"), "utf8")),
    keys = report.tiles.map(([i, j]) => i + "-" + j);
  mountain.detail = {
    folder: "detail",
    scale: SCALE,
    offset_m: report.offset,
    tiles: keys,
  };
  pack.tiles = Object.fromEntries(
    keys.map((key) => {
      const raw = new Uint8Array(readFileSync(join(out, key + ".raw")));
      return [key, encodeGrid(new Uint16Array(raw.buffer), DETAIL.side)];
    }),
  );
  const problems = validatePack(pack);
  if (problems.length)
    throw new Error("The pack is not valid:\n- " + problems.join("\n- "));
  writeDetail(folder, pack);
  writeFileSync(
    join(folder, "mountain.json"),
    JSON.stringify(mountain, null, 2) + "\n",
  );
  const sizes = Object.values(pack.tiles).map((bytes) => bytes.length),
    total = sizes.reduce((sum, size) => sum + size, 0);
  console.log(
    `${slug}: ${keys.length} of ${tiles.length} tiles, ${(total / 1e6).toFixed(2)} MB, ` +
      `${(total / keys.length / 1e3).toFixed(0)} KB each, at most ${(Math.max(...sizes) / 1e3).toFixed(0)} KB`,
  );
}
for (const slug of slugs) await build(slug);
