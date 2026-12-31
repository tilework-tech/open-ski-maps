// Computed backcountry navigation: runs raster/navigation.py on a pack's own
// grids and lines, and puts the result into the pack.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { createPack, decodeGrids, encodeGrid } from "../../engine/pack.js";
import { eligibility } from "./backcountry.mjs";
import { canopyTiles } from "./canopy.mjs";
import { frameFor } from "./frame.mjs";
import { python } from "./python.mjs";

const scripts = join(import.meta.dirname, "../raster");

function linesOf({ trails, lifts, roads, backcountry, streams, lodges }) {
  const paths = (list) => list.map((f) => f.path).filter(Boolean);
  return {
    // A lift that does not run takes nobody up, so its top needs a hike.
    lifts: paths(lifts.features.filter((l) => !l.retired && !l.outOfService)),
    // Glades and areas are ground to ski through, not groomed ways home.
    runs: paths(trails.features.filter((t) => !t.glade && !t.area)),
    roads: paths(roads.features),
    tracks: paths(backcountry.features.filter((f) => f.kind === "track")),
    streams: paths(streams.features),
    buildings: paths(lodges.buildings),
    // The glide model still knows these, but no ski line may use or cross them.
    closed: paths(trails.features.filter((t) => t.outOfService)),
    gates: backcountry.features
      .filter((f) => f.kind === "exit")
      .map((f) => f.point),
  };
}

/** What navigation is computed from. `streams` is the layer of the pack. */
export const navigationSource = (streams) =>
  "Computed from this map's elevation, Meta and WRI canopy height, " +
  (/USGS|nationalmap\.gov/.test(streams.source) ? "USGS 3DHP streams, " : "") +
  "and OpenStreetMap lifts, runs, roads and streams. Not checked by anyone";

/** Reassess the base map without any results from a previous build. */
export function prepareNavigation(pack, navigation) {
  const { mountain } = pack;
  delete mountain.files?.navigation;
  delete mountain.terrain.navigation;
  delete pack.grids.navigation;
  delete pack.navigation;
  mountain.backcountry = eligibility(createPack(pack));
  return mountain.backcountry.available && navigation !== false;
}

/** Compute navigation when eligible. `work` is a folder for its cache. */
export async function navigate(
  pack,
  { work, canopy, fresh, navigation, liftAccessOnly, exclusions = [] },
) {
  if (!prepareNavigation(pack, navigation)) return;
  const { mountain } = pack,
    { terrain, projection, radius_m: radius } = mountain,
    { size, spacing_m: spacing, scale } = terrain.dem;
  const frame = frameFor({ center: projection.origin }, radius);
  const job = {
    size,
    spacing,
    scale,
    radius,
    origin: projection.origin,
    metersPerDegree: projection.metersPerDegree,
    canopy: canopy ?? (await canopyTiles(frame)),
    lines: {
      ...linesOf(pack),
      liftAccessOnly,
      exclusions: exclusions.map(({ coordinates }) =>
        coordinates.map(frame.project),
      ),
    },
  };
  const folder = join(work, "navigation"),
    file = (name) => join(folder, name),
    grids = decodeGrids(pack, ["dem", "hazards", "canopy"]),
    stamp = JSON.stringify([
      job,
      ...["navigation.py", "terrain.py"].map((s) =>
        readFileSync(join(scripts, s), "utf8"),
      ),
      ...Object.values(grids).map((g) =>
        createHash("sha256").update(g).digest("hex"),
      ),
    ]);
  if (
    fresh ||
    !existsSync(file("stamp.json")) ||
    readFileSync(file("stamp.json"), "utf8") !== stamp
  ) {
    rmSync(folder, { recursive: true, force: true });
    mkdirSync(folder, { recursive: true });
    writeFileSync(file("job.json"), JSON.stringify(job));
    for (const [name, cells] of Object.entries(grids))
      writeFileSync(
        file(name + ".raw"),
        new Uint8Array(cells.buffer, cells.byteOffset, cells.byteLength),
      );
    const run = spawnSync(
      python(),
      [join(scripts, "navigation.py"), file("job.json"), folder],
      { stdio: ["ignore", process.stderr, process.stderr] },
    );
    if (run.error || run.status !== 0)
      throw new Error(
        "navigation.py failed" + (run.signal ? " (" + run.signal + ")" : ""),
      );
    writeFileSync(file("stamp.json"), stamp);
  }
  const { model, cutback, corridors } = JSON.parse(
    readFileSync(file("lines.json"), "utf8"),
  );
  terrain.navigation = {
    file: "navigation.bin",
    size,
    type: "uint8",
    planes: 2,
  };
  pack.grids.navigation = encodeGrid(
    new Uint8Array(readFileSync(file("navigation.raw"))),
    size,
  );
  pack.navigation = {
    // The search starts and ends on lifts, runs and roads from OpenStreetMap.
    license: "ODbL-1.0",
    source: navigationSource(pack.streams),
    model,
    cutback: cutback.map((path, i) => ({ id: "cutback-" + (i + 1), path })),
    corridors: corridors.map((c, i) => ({ id: "corridor-" + (i + 1), ...c })),
  };
}
