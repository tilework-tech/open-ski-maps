#!/usr/bin/env node
// Build one mountain: mountains/<slug>/config.json in, mountains/<slug>/pack out.
import { spawnSync } from "node:child_process";
import {
  createWriteStream,
  existsSync,
  renameSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { pipeline } from "node:stream/promises";
import { join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { FORMAT, VERSION, encodeGrid } from "../engine/pack.js";
import { register } from "./lib/catalog.mjs";
import { resolveConfig } from "./lib/config.mjs";
import { credits, usaStructures, weather } from "./lib/credits.mjs";
import { elevationSources, skipSurveys } from "./lib/elevation.mjs";
import { canopyTiles } from "./lib/canopy.mjs";
import { keepDetail } from "./lib/detail.mjs";
import { readJson, readPack, writePack } from "./lib/files.mjs";
import { frameFor, landCoverTiles, terrariumTiles } from "./lib/frame.mjs";
import { cache, json, request } from "./lib/http.mjs";
import { buildLayers } from "./lib/layers.mjs";
import {
  inheritPistes,
  isDownhill,
  isLift,
  mapQuery,
  membership,
  overpass,
  resortQuery,
  waterQuery,
} from "./lib/osm.mjs";
import { navigate } from "./lib/navigation.mjs";
import { python } from "./lib/python.mjs";
import { structureIds, structures } from "./lib/structures.mjs";
import { validatePack } from "./lib/validate.mjs";
import { streamsLayer } from "./lib/water.mjs";
import { snapshot, weatherStations } from "./lib/weather.mjs";

const SPACING = 10,
  FAR_SPACING = 125,
  FAR_RADIUS = 20000,
  CANOPY_CELL = 12000 / 3072;

const usage = `Usage: npm run mountain -- <slug> [options]
       npm run mountain -- <slug> --init --name <name> --state <state> --center <lat,lon> [--region <region>] [--country <CC>]

Reads mountains/<slug>/config.json and optional notes.json, then writes
mountains/<slug>/pack/. Downloads are cached in .cache/<slug>/.

  --init       write a starter config.json, then build
  --weather    refresh only the weather snapshot of an existing pack
  --water      refresh only the streams, rivers and lakes of an existing pack
  --lodges     refresh only the lodges, places and buildings of an existing pack
  --fresh      ignore every cached download and analysis
  --json       print the result as JSON`;

const { values: flags, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    init: { type: "boolean" },
    weather: { type: "boolean" },
    water: { type: "boolean" },
    lodges: { type: "boolean" },
    fresh: { type: "boolean" },
    json: { type: "boolean" },
    help: { type: "boolean", short: "h" },
    name: { type: "string" },
    state: { type: "string" },
    region: { type: "string" },
    country: { type: "string" },
    center: { type: "string" },
  },
});
const [slug] = positionals;
if (flags.help || !slug || positionals.length > 1) {
  console.error(usage);
  process.exit(flags.help ? 0 : 1);
}
const root = resolve(import.meta.dirname, ".."),
  home = join(root, "mountains", slug),
  packDir = join(home, "pack"),
  work = join(root, ".cache", slug);
const say = (...parts) => console.error(...parts);

function start() {
  if (!flags.init) return;
  if (existsSync(join(home, "config.json")))
    throw new Error("mountains/" + slug + "/config.json already exists");
  const center = flags.center?.split(",").map(Number);
  if (!flags.name || !flags.state || center?.length !== 2)
    throw new Error("--init needs --name, --state and --center lat,lon");
  const config = {
    $schema: "../../pipeline/config.schema.json",
    name: flags.name,
    slug,
    region: flags.region ?? flags.state,
    state: flags.state,
    country: flags.country ?? "US",
    center,
  };
  resolveConfig(config);
  mkdirSync(home, { recursive: true });
  writeFileSync(
    join(home, "config.json"),
    JSON.stringify(config, null, 2) + "\n",
  );
}

function existing() {
  if (!existsSync(join(packDir, "mountain.json")))
    throw new Error("Build " + slug + " before refreshing it");
  return readPack(packDir);
}
async function refreshWeather() {
  const pack = existing();
  pack.weather = await snapshot(pack.mountain);
  const { country, weather: stations, attribution } = pack.mountain;
  pack.mountain.attribution = attribution.map((credit) =>
    credit.text.startsWith("Weather ")
      ? weather(country, stations.nws?.label)
      : credit,
  );
  save(pack);
  return { slug, refreshed: "weather" };
}
/** An existing pack with its config, and the frame that it was built in. */
function surveyed() {
  const config = resolveConfig(readJson(join(home, "config.json"))),
    pack = existing(),
    { projection, radius_m } = pack.mountain,
    frame = frameFor({ center: projection.origin }, radius_m);
  if (`${frame.metersPerDegree}` !== `${projection.metersPerDegree}`)
    throw new Error("The pack has another projection, so it needs a build");
  return { config, pack, frame, load: cache(work, flags.fresh) };
}
async function refreshWater() {
  const { config, pack, frame, load } = surveyed(),
    { country } = pack.mountain,
    query = waterQuery(frame.bounds);
  const [osm, channels] = await Promise.all([
    load("water", query, () => overpass(query)),
    country === "US" ? load("streams", frame.bounds, () => streams(frame)) : [],
  ]);
  pack.streams = {
    ...pack.streams,
    ...streamsLayer({
      elements: osm.elements,
      streams: channels,
      frame,
      channels: config.channels,
    }),
  };
  save(pack);
  const count = (test) => pack.streams.features.filter(test).length;
  return {
    slug,
    refreshed: "water",
    lines: count((w) => !w.lake),
    areas: count((w) => w.lake),
    underground: count((w) => w.underground),
  };
}
/** Carry the lodge models over, which fit only the outlines they were made for. */
function keepLodgeModels(config, pack, old) {
  for (const id of config.lodgeModels) {
    const path = (layer) => layer.buildings.find((b) => b.model === id)?.path;
    if (
      !old.lodgeModels ||
      !path(pack.lodges) ||
      JSON.stringify(path(old.lodges)) !== JSON.stringify(path(pack.lodges))
    )
      throw Error(
        "Rebuild the lodge models for changed footprint " +
          id +
          " before publishing",
      );
  }
  pack.lodgeModels = old.lodgeModels;
}
async function refreshLodges() {
  const { config, pack, frame, load } = surveyed(),
    query = mapQuery(frame.bounds),
    ids = structureIds(config);
  const [osm, outlines] = await Promise.all([
    load("map", [frame.bounds, query], () => overpass(query)),
    load("structures", [frame.bounds, ids], () =>
      structures(ids, frame.bounds),
    ),
  ]);
  // Where a lodge stands does not depend on the height of the ground.
  const { lodges, warnings } = buildLayers({
    config,
    frame,
    elements: osm.elements,
    structures: outlines,
    elevation: () => 0,
    slopeAt: () => 0,
  });
  const names = ({ lodges, places }) =>
    new Map([...lodges, ...places].map((f) => [f.id, f.name]));
  const before = names(pack.lodges),
    after = names(lodges);
  const missing = (from, other) =>
    [...from].filter(([id]) => !other.has(id)).map(([id, n]) => `${n} (${id})`);
  const old = { ...pack };
  delete pack.lodgeModels;
  pack.lodges = lodges;
  if (config.lodgeModels?.length) keepLodgeModels(config, pack, old);
  // Other credits can name the same source in their own words, so compare the text.
  const others = pack.mountain.attribution.filter(
    (credit) => credit.text !== usaStructures.text,
  );
  pack.mountain.attribution = ids.length
    ? [others[0], usaStructures, ...others.slice(1)]
    : others;
  save(pack);
  return {
    slug,
    refreshed: "lodges",
    added: missing(after, before),
    removed: missing(before, after),
    warnings: warnings.filter((w) =>
      /^(config (lodges|places)|Place )/.test(w),
    ),
  };
}
function save(pack) {
  const problems = validatePack(pack);
  if (problems.length)
    throw new Error("The pack is not valid:\n- " + problems.join("\n- "));
  rmSync(packDir, { recursive: true, force: true });
  writePack(packDir, pack);
}

/** Center the square terrain on the resort and size it to fit. */
async function locate(config, load) {
  const search = frameFor(config, 9000);
  const query = resortQuery(search.bounds);
  const found = await load("resort", query, () => overpass(query));
  const elements = inheritPistes(found.elements);
  const member = membership(config, search, elements);
  const mine = elements.filter(
    (e) =>
      e.type === "way" &&
      (isLift(e, config) || isDownhill(e.tags)) &&
      member.has(e),
  );
  if (!mine.length)
    throw new Error(
      "OpenStreetMap has no lifts or runs near " +
        config.center +
        ". Check center, or set bbox",
    );
  const points = mine.flatMap((e) => e.geometry.filter(Boolean)),
    range = (k) => [
      Math.min(...points.map((p) => p[k])),
      Math.max(...points.map((p) => p[k])),
    ];
  const [south, north] = range("lat"),
    [west, east] = range("lon");
  const center = config.lockCenter
    ? config.center
    : [(south + north) / 2, (west + east) / 2].map((v) => +v.toFixed(4));
  const probe = frameFor({ center }, 1000);
  const reach = Math.max(
    ...points.map((p) =>
      Math.max(...probe.project([p.lat, p.lon]).map(Math.abs)),
    ),
  );
  const radius =
    config.radius_m ??
    Math.min(7500, Math.max(3000, 500 * Math.ceil((reach + 1200) / 500)));
  return frameFor({ center }, radius);
}

async function streams(frame) {
  const query = new URLSearchParams({
    geometry: frame.bounds.join(),
    geometryType: "esriGeometryEnvelope",
    inSR: "4326",
    outSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
    where: "1=1",
    outFields: "gnisidlabel,featuretypelabel",
    f: "geojson",
  });
  const features = [];
  for (let offset = 0; ; offset += 2000) {
    query.set("resultOffset", offset);
    query.set("resultRecordCount", 2000);
    const page = await json(
      "https://hydro.nationalmap.gov/arcgis/rest/services/3DHP_all/MapServer/50/query?" +
        query,
      { timeout: 120000 },
    );
    if (!Array.isArray(page.features))
      throw new Error("3DHP: " + (page.error?.message ?? "no features"));
    features.push(...page.features);
    if (page.features.length < 2000) break;
  }
  return features
    .filter((f) => f.properties.featuretypelabel === "Channel Line")
    .flatMap(({ geometry, properties }) =>
      (geometry.type === "MultiLineString"
        ? geometry.coordinates
        : [geometry.coordinates]
      ).map((coordinates) => ({
        name: properties.gnisidlabel,
        coordinates: coordinates.map(([lon, lat]) => [
          +lon.toFixed(6),
          +lat.toFixed(6),
        ]),
      })),
    );
}

function measure(job) {
  const spec = join(work, "terrain.json"),
    out = join(work, "raster"),
    text = JSON.stringify(job);
  const script = readFileSync(join(root, "pipeline/raster/terrain.py"), "utf8");
  const stamp = join(out, "stamp.json");
  if (
    !flags.fresh &&
    existsSync(stamp) &&
    readFileSync(stamp, "utf8") === text + script
  )
    say("Terrain: cached");
  else {
    rmSync(out, { recursive: true, force: true });
    mkdirSync(out, { recursive: true });
    writeFileSync(spec, text);
    const run = spawnSync(
      python(),
      [join(root, "pipeline/raster/terrain.py"), spec, out],
      { stdio: ["ignore", process.stderr, process.stderr] },
    );
    if (run.error || run.status !== 0)
      throw new Error(
        "terrain.py failed" + (run.signal ? " (" + run.signal + ")" : ""),
      );
    writeFileSync(stamp, text + script);
  }
  const read = (name) => new Uint8Array(readFileSync(join(out, name + ".raw")));
  const wide = (name) => new Uint16Array(read(name).buffer);
  return {
    dem: wide("dem"),
    far: wide("far"),
    slope: read("slope"),
    flags: read("flags"),
    canopy: read("canopy"),
    report: JSON.parse(readFileSync(join(out, "report.json"), "utf8")),
  };
}

/** Middle of the 400 m square near the runs with the most steep ground. */
function steepestSpot(flags, size, radius, resort) {
  const block = 20,
    half = (size - 1) / 2;
  let best = 0,
    spot;
  for (let j = 0; j + block * 2 <= size; j += block)
    for (let i = 0; i + block * 2 <= size; i += block) {
      const x = (i + block - half) * SPACING,
        z = (j + block - half) * SPACING;
      let score = 0;
      for (let b = 0; b < block * 2; b++)
        for (let a = 0; a < block * 2; a++) {
          const f = flags[(j + b) * size + i + a];
          score += f & 8 ? 3 : f & 3 ? 1 : 0;
        }
      if (
        score > best &&
        resort.some(([u, v]) => Math.hypot(u - x, v - z) < 350)
      ) {
        best = score;
        spot = [x, z];
      }
    }
  return spot;
}

async function build() {
  const file = join(home, "config.json");
  if (!existsSync(file))
    throw new Error(
      "Missing mountains/" + slug + "/config.json. Create it, or use --init",
    );
  const config = resolveConfig(JSON.parse(readFileSync(file, "utf8")));
  if (config.slug !== slug)
    throw new Error(
      "config.json slug is " + config.slug + ", but the folder is " + slug,
    );
  const notes = readJson(join(home, "notes.json"), []);
  python();
  const load = cache(work, flags.fresh);
  const frame = await locate(config, load);
  say(
    `${config.name}: ${(frame.radius * 2) / 1000} km square around ${frame.origin}`,
  );

  const notices = [];
  const [osm, water, found, canopy, outlines] = await Promise.all([
    load("map", [frame.bounds, mapQuery(frame.bounds)], () =>
      overpass(mapQuery(frame.bounds)),
    ),
    config.country === "US"
      ? load("streams", frame.bounds, () => streams(frame)).catch((error) => {
          notices.push("USGS streams were not available: " + error.message);
          return [];
        })
      : [],
    load(
      "surveys",
      [frame.bounds, config.country, config.state, config.usgsSurveys],
      () => elevationSources(frame, config),
    ),
    load("canopy", frame.bounds, () => canopyTiles(frame)),
    load("structures", [frame.bounds, structureIds(config)], () =>
      structures(structureIds(config), frame.bounds),
    ),
  ]);
  const { unknown, ...reviewed } = skipSurveys(found.lidar, config.skipLidar),
    sources = { ...found, ...reviewed };
  for (const name of unknown)
    notices.push(`config skipLidar names ${name}, which is not a survey here`);
  say(
    `OpenStreetMap: ${osm.elements.length} elements · streams: ${water.length} · 1 m rasters: ${sources.lidar.length}`,
  );
  const size = (2 * frame.radius) / SPACING + 1,
    canopySize = Math.round((2 * frame.radius) / CANOPY_CELL),
    far = frameFor({ center: frame.origin }, FAR_RADIUS + 500);
  const ned = [];
  for (const name of config.usgsNed ?? []) {
    const file = join(work, name + ".zip");
    if (flags.fresh || !existsSync(file)) {
      const response = await request(
        "https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/19/IMG/" +
          name +
          ".zip",
        { timeout: 240000 },
      );
      await pipeline(response.body, createWriteStream(file + ".part"));
      renameSync(file + ".part", file);
    }
    ned.push(file);
  }
  const raster = measure({
    ned,
    origin: frame.origin,
    metersPerDegree: frame.metersPerDegree,
    radius: frame.radius,
    spacing: SPACING,
    lidar: sources.lidar.map(({ project, url, outline, heights }) => ({
      project,
      url,
      outline,
      heights,
    })),
    seamless: sources.seamless,
    terrarium: sources.terrarium,
    // Where the map's own ground is the national model, its horizon must match.
    farModels: config.country === "CA" ? sources.seamless : [],
    farTiles: terrariumTiles(far.bounds, 11),
    farRadius: FAR_RADIUS,
    farSpacing: FAR_SPACING,
    canopy,
    canopySize,
    landCover: landCoverTiles(frame.bounds),
  });
  const { report } = raster;
  const at = (grid, scale) => (x, z) => {
    const mid = (size - 1) / 2;
    const i = Math.round(Math.max(0, Math.min(size - 1, x / SPACING + mid))),
      j = Math.round(Math.max(0, Math.min(size - 1, z / SPACING + mid)));
    return grid[j * size + i] * scale;
  };
  const input = {
    config,
    frame,
    elements: osm.elements,
    streams: water,
    structures: outlines,
    elevation: at(raster.dem, 0.25),
    slopeAt: at(raster.slope, 1),
    flagsAt: at(raster.flags, 1),
  };
  const first = buildLayers(input);
  const { view, warnings, resortBy, follow, ...layers } = buildLayers({
    ...input,
    steepest: steepestSpot(
      raster.flags,
      size,
      frame.radius,
      first.trails.features.flatMap((t) => t.path),
    ),
  });
  const { stations, timezone, notice } = await load(
    "stations",
    [
      config.weather,
      config.timezone,
      config.country,
      view.top,
      view.bottom,
      view.elevation,
      frame.origin,
    ],
    () =>
      weatherStations(
        config,
        frame,
        view,
        readJson(join(packDir, "mountain.json"))?.timezone,
      ),
  );
  warnings.push(...notices, ...(notice ? [notice] : []));
  if (sources.dead.length)
    warnings.push(
      sources.dead.length + " elevation rasters are listed but missing",
    );
  if (report.canopyGap > 0.0005)
    warnings.push(
      `${(report.canopyGap * 100).toFixed(1)}% of the forest map comes from ESA WorldCover, because Meta canopy data is missing there`,
    );
  const lidarShare = report.lidar,
    cliffs = lidarShare >= 0.5;
  // Flags the map does not explain must not be drawn.
  if (!cliffs) raster.flags.forEach((v, i) => (raster.flags[i] = v & 7));
  if (lidarShare < 0.98)
    warnings.push(
      `1 m lidar covers ${Math.round(lidarShare * 100)}% of the map, so ${cliffs ? "some" : "all"} cliff flags are missing`,
    );
  const hazards = new Uint8Array(2 * size * size);
  hazards.set(raster.flags);
  hazards.set(raster.slope, size * size);
  const lit = view.stats.lit;
  const mountain = {
    format: FORMAT,
    version: VERSION,
    id: config.id,
    slug,
    name: config.name,
    region: config.region,
    state: config.state,
    country: config.country,
    website: config.website,
    center: frame.origin,
    bounds: frame.bounds.map((v) => +v.toFixed(5)),
    timezone,
    projection: {
      origin: frame.origin,
      metersPerDegree: frame.metersPerDegree,
    },
    radius_m: frame.radius,
    elevation: view.elevation,
    stats: view.stats,
    nightSkiing:
      config.nightSkiing ??
      (lit
        ? { available: true, source: "OpenStreetMap lit runs" }
        : { available: null }),
    terrain: {
      dem: {
        file: "dem.bin",
        size,
        type: "uint16",
        spacing_m: SPACING,
        scale: 0.25,
      },
      far: {
        file: "far.bin",
        size: (2 * FAR_RADIUS) / FAR_SPACING + 1,
        type: "uint16",
        spacing_m: FAR_SPACING,
        scale: 0.25,
      },
      canopy: { file: "canopy.bin", size: canopySize, type: "uint8" },
      hazards: {
        file: "hazards.bin",
        size,
        type: "uint8",
        planes: 2,
        resolution_m: cliffs
          ? 2
          : report.nedComplete
            ? 3
            : config.country === "US"
              ? 10
              : 30,
        cliffs,
        lidarShare,
      },
    },
    areas: view.areas,
    cameras: view.cameras,
    weather: stations,
    attribution: credits(
      config,
      stations,
      report,
      sources.lidar.filter((s) =>
        report.sources.some((used) => used.name === s.project),
      ),
    ),
    license: {
      data: "ODbL-1.0",
      notice:
        "Layers derived from OpenStreetMap are under the Open Database License. Notes are CC0-1.0.",
    },
    generated: {
      at: new Date().toISOString(),
      by: "pipeline/build-mountain.mjs",
      osm: osm.osm3s?.timestamp_osm_base,
      elevation: report.sources.map(
        (s) => `${s.name} ${Math.round(s.share * 100)}%`,
      ),
      warnings,
    },
    brand: config.brand,
  };
  const pack = {
    mountain: JSON.parse(JSON.stringify(mountain)),
    ...layers,
    notes: notes.map(follow),
    weather: undefined,
    grids: {
      dem: encodeGrid(raster.dem, size),
      far: encodeGrid(raster.far, mountain.terrain.far.size),
      canopy: encodeGrid(raster.canopy, canopySize),
      hazards: encodeGrid(hazards, size),
    },
  };
  if (config.lodgeModels?.length) keepLodgeModels(config, pack, existing());
  // Other packs need not be readable, because a build may be there to repair them.
  if (readJson(join(packDir, "mountain.json"))?.detail) {
    warnings.push(...keepDetail(pack, readPack(packDir)));
    pack.mountain.generated.warnings = warnings;
  }
  try {
    pack.weather = await snapshot(mountain);
  } catch (error) {
    // Keep the last snapshot: a weather outage should not block a map build.
    pack.weather = readJson(join(packDir, "weather.json"));
    warnings.push("Weather was not refreshed: " + error.message);
    pack.mountain.generated.warnings = warnings;
  }
  if (!pack.weather) delete pack.weather;
  await navigate(pack, {
    work,
    canopy,
    fresh: flags.fresh,
    navigation: config.navigation,
    liftAccessOnly: config.liftAccessOnly,
    exclusions: readJson(join(home, "ski-line-exclusions.json"), []),
  });
  save(pack);
  register(join(root, "mountains/index.json"), slug, pack);
  const bytes = readdirSync(packDir).reduce(
    (sum, f) => sum + statSync(join(packDir, f)).size,
    0,
  );
  return {
    slug,
    pack: relative(root, packDir),
    megabytes: +(bytes / 1e6).toFixed(2),
    resortFoundBy: resortBy,
    elevation: mountain.generated.elevation,
    ...view.stats,
    warnings,
  };
}

try {
  start();
  const result = flags.weather
    ? await refreshWeather()
    : flags.water
      ? await refreshWater()
      : flags.lodges
        ? await refreshLodges()
        : await build();
  if (flags.json) console.log(JSON.stringify(result, null, 2));
  else {
    const { warnings = [], ...rest } = result;
    console.log(
      Object.entries(rest)
        .map(([k, v]) => k.padEnd(16) + v)
        .join("\n"),
    );
    if (warnings.length)
      console.log("\nReview:\n" + warnings.map((w) => "- " + w).join("\n"));
  }
} catch (error) {
  // A plain message for expected problems, the full trace for a bug.
  console.error(
    error.constructor === Error ? "Error: " + error.message : error.stack,
  );
  process.exit(1);
}
