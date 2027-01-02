// OpenSkiMountainPack v1: grid storage, loading, and the lookups the renderer
// needs. No DOM or WebGL here, so Node tools and tests use the same code.
import { unzlibSync, zlibSync } from "fflate";
import { isLit } from "./hours.js";
import { operations } from "./operations.js";
import { findSummit } from "./summit.js";

export const FORMAT = "OpenSkiMountainPack";
export const VERSION = 1;
export const EXAGGERATION = 1.55;
export const LAYERS = [
  "trails",
  "lifts",
  "backcountry",
  "lodges",
  "streams",
  "roads",
  "notes",
];
export const OPTIONAL = {
  operations: "operations.json",
  weather: "weather.json",
  navigation: "navigation.json",
};
/** What the two planes of the navigation grid stand for. */
export const ZONES = ["clear", "hike-in", "hike-out", "no-way-out"];
export const TREES = ["open", "gladed", "dense"];

/**
 * Streamed ground: tiles of 512 m with a height every meter. The grid of a tile
 * has one more node before each edge and after it.
 */
export const DETAIL = { tile: 512, side: 514 };
/** The position of a tile, from its name in the pack. */
export const tileAt = (key) => key.split("-").map(Number);

export const clamp = (a, l = 0, r = 1) => Math.max(l, Math.min(r, a));

// Each plane starts with a predictor byte. The rest is the zigzag difference
// between each cell and its prediction from the west, north and north-west.
function predict(kind, west, north, corner) {
  if (kind === 0) return 0;
  if (kind === 2) {
    if (corner >= Math.max(west, north)) return Math.min(west, north);
    if (corner <= Math.min(west, north)) return Math.max(west, north);
  }
  return west + north - corner;
}
function filter(plane, size, kind, wide) {
  const n = plane.length,
    out = new Uint8Array(1 + n * (wide ? 2 : 1)),
    span = wide ? 0x10000 : 0x100;
  out[0] = kind;
  for (let i = 0; i < n; i++) {
    const x = i % size,
      west = x ? plane[i - 1] : 0,
      north = i >= size ? plane[i - size] : 0,
      corner = x && i >= size ? plane[i - size - 1] : 0;
    let d = (plane[i] - predict(kind, west, north, corner)) & (span - 1);
    if (d >= span / 2) d -= span;
    const zig = ((d << 1) ^ (d >> 31)) & (span - 1);
    out[1 + i] = zig & 255;
    if (wide) out[1 + n + i] = zig >> 8;
  }
  return out;
}
export function encodeGrid(cells, size) {
  const wide = cells instanceof Uint16Array,
    area = size * size;
  if (cells.length % area) throw new Error("Grid size does not match its data");
  const planes = [];
  for (let start = 0; start < cells.length; start += area) {
    const plane = cells.subarray(start, start + area);
    planes.push(
      [0, 1, 2]
        .map((kind) => filter(plane, size, kind, wide))
        .map((bytes) => [zlibSync(bytes, { level: 6 }).length, bytes])
        .sort((a, b) => a[0] - b[0])[0][1],
    );
  }
  const all = new Uint8Array(planes.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const p of planes) {
    all.set(p, at);
    at += p.length;
  }
  return zlibSync(all, { level: 9 });
}
export function decodeGrid(bytes, { size, type, planes = 1 }) {
  const wide = type === "uint16",
    area = size * size,
    stride = 1 + area * (wide ? 2 : 1),
    // The size is known, so the inflated bytes need no growing buffer. One byte
    // to spare shows when there are too many.
    raw = unzlibSync(bytes, { out: new Uint8Array(planes * stride + 1) });
  if (raw.length !== planes * stride)
    throw new Error("Grid data does not match size " + size);
  const mask = wide ? 0xffff : 0xff,
    out = new (wide ? Uint16Array : Uint8Array)(area * planes);
  for (let p = 0; p < planes; p++) {
    const kind = raw[p * stride],
      low = p * stride + 1,
      base = p * area;
    if (!kind && !wide) {
      // Without a prediction, each byte stands for itself. Take four at once, from
      // a copy, because whole words need to start at a fourth byte.
      const own = new Uint8Array((area + 3) & ~3),
        four = new Uint32Array(own.buffer);
      own.set(raw.subarray(low, low + area));
      for (let i = 0; i < four.length; i++) {
        const zig = four[i];
        four[i] = ((zig >>> 1) & 0x7f7f7f7f) ^ ((zig & 0x01010101) * 255);
      }
      out.set(own.subarray(0, area), base);
      continue;
    }
    // Millions of cells pass through here, so carry the neighbors along the row
    // and skip the call to predict.
    for (let y = 0, i = 0; y < size; y++) {
      let west = 0,
        corner = 0;
      for (let x = 0; x < size; x++, i++) {
        const zig = raw[low + i] | (wide ? raw[low + area + i] << 8 : 0),
          north = y ? out[base + i - size] : 0;
        let guess = 0;
        if (kind === 2) {
          const most = west > north ? west : north,
            least = west > north ? north : west;
          guess =
            corner >= most
              ? least
              : corner <= least
                ? most
                : west + north - corner;
        } else if (kind) guess = west + north - corner;
        west = out[base + i] = (guess + ((zig >>> 1) ^ -(zig & 1))) & mask;
        corner = north;
      }
    }
  }
  return out;
}

// Packs come from many contributors, so nothing in them is trusted to be a
// safe link or a number until it has been checked here.
/** The address if it leads to a page, and nothing if it could run code. */
export const link = (url) =>
  /^https?:\/\//i.test(url ?? "") ? url : undefined;
function positive(grid, name) {
  for (const key of ["spacing_m", "scale"])
    if (!(Number.isFinite(grid[key]) && grid[key] > 0))
      throw new Error("Terrain " + name + " has no usable " + key);
}
/** The report if every number that the map shows is there, or null. */
export function usableWeather(weather) {
  const reading = (r) =>
    ["temp", "wind", "snow", "low", "high"].every((k) =>
      Number.isFinite(r?.[k]),
    );
  const report = (r) =>
    !!r &&
    !Number.isNaN(Date.parse(r.time)) &&
    Number.isFinite(r.cloud) &&
    reading(r.summit) &&
    reading(r.base);
  return report(weather?.today) && report(weather?.previous) ? weather : null;
}
function safeFile(name) {
  if (!/^[\w.-]+$/.test(name)) throw new Error("Unsafe file name in the pack");
  return name;
}
function toBytes(value) {
  if (typeof value === "string")
    return Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
  return value instanceof ArrayBuffer ? new Uint8Array(value) : value;
}
/**
 * Where the streamed ground of a pack is. Null when it has none, has no address
 * to read it from, or describes it in a way that makes no sense.
 */
function streamed({ mountain: { detail, terrain, radius_m }, folder }) {
  if (!detail || !folder) return null;
  const { folder: name, scale, offset_m: offset, tiles } = detail,
    { size, spacing_m: spacing } = terrain.dem;
  if (
    !/^[\w-]+$/.test(name) ||
    !(scale > 0) ||
    !Number.isFinite(offset) ||
    !Array.isArray(tiles) ||
    !tiles.every((key) => /^\d{1,2}-\d{1,2}$/.test(key)) ||
    // Blocks of fine ground fit a grid with a node every 10 m. The radius becomes
    // a part of shaders, so it must be a number that the grid bears out.
    spacing !== 10 ||
    !Number.isInteger(radius_m) ||
    radius_m % 10 ||
    (size - 1) * spacing !== 2 * radius_m
  )
    return null;
  const known = new Set(tiles);
  return {
    scale,
    offset,
    has: (i, j) => known.has(i + "-" + j),
    url: (i, j) => `${folder}${name}/${i}-${j}.bin`,
  };
}
function check(mountain) {
  if (mountain?.format !== FORMAT)
    throw new Error("Not an " + FORMAT + " mountain.json");
  if (mountain.version !== VERSION)
    throw new Error(
      "This map reads pack version " +
        VERSION +
        ", but the mountain is version " +
        mountain.version,
    );
}

/** The optional layers that a pack holds. */
const extras = ({ files = {} }) =>
  Object.keys(OPTIONAL)
    // Samples are for people who edit a pack. The map shows only reports.
    .filter((name) => files[name] && !/\.sample\./.test(files[name]));
/**
 * Every file that `readFiles` asks for, by name, for hosts that keep a copy.
 * Streamed ground is not among them.
 */
export const packFiles = (mountain) => [
  "mountain.json",
  ...LAYERS.map((name) => name + ".json"),
  ...extras(mountain).map((name) => safeFile(mountain.files[name])),
  ...Object.values(mountain.terrain).map((grid) => safeFile(grid.file)),
];

/** Read a pack from its folder URL, its mountain.json URL, or an object. */
export const loadPack = async (source, options) =>
  createPack(await readFiles(source, options));

/** The same, with its grids still compressed. */
export async function readFiles(source, { signal, fetch: get = fetch } = {}) {
  if (typeof source !== "string" && !(source instanceof URL)) {
    check(source.mountain);
    // The host may change or give away its grids as soon as this returns.
    const grids = Object.entries(source.grids).map(([name, data]) => [
      name,
      typeof data === "string" ? data : data.slice(),
    ]);
    return { ...source, grids: Object.fromEntries(grids) };
  }
  const folder =
    String(source)
      .replace(/[?#].*$/, "")
      .replace(/\/?(mountain\.json)?$/, "") + "/";
  async function read(file, how = "json") {
    const response = await get(folder + safeFile(file), { signal });
    if (!response.ok)
      throw new Error("Could not load " + file + " (" + response.status + ")");
    return response[how]();
  }
  const mountain = await read("mountain.json");
  check(mountain);
  const { terrain } = mountain;
  const entries = async (list) =>
    Object.fromEntries(
      await Promise.all(list.map(async ([key, job]) => [key, await job])),
    );
  const [layers, grids] = await Promise.all([
    entries([
      ...LAYERS.map((name) => [name, read(name + ".json")]),
      ...extras(mountain).map((name) => [name, read(mountain.files[name])]),
    ]),
    entries(
      Object.entries(terrain).map(([name, grid]) => [
        name,
        read(grid.file, "arrayBuffer"),
      ]),
    ),
  ]);
  return { mountain, ...layers, grids, folder };
}

/** Decode the grids of a pack object, or only some of them by name. */
export const decodeGrids = (
  { mountain: { terrain }, grids },
  names = Object.keys(terrain),
) =>
  Object.fromEntries(
    names.map((name) => [
      name,
      decodeGrid(toBytes(grids[name]), terrain[name]),
    ]),
  );
/** Decode a pack object and add terrain sampling and feature lookups. */
export function createPack(raw) {
  const { pack, fill } = outlinePack(raw);
  fill(decodeGrids(raw));
  return pack;
}
/**
 * A pack that waits for its terrain. Everything but elevation, slope and grids
 * works at once, and those do after `fill` gets the decoded grids. It takes
 * them all at once or in turns.
 */
export function outlinePack(raw) {
  check(raw.mountain);
  positive(raw.mountain.terrain.dem, "dem");
  positive(raw.mountain.terrain.far, "far");
  const { dem: relief, navigation: ways } = raw.mountain.terrain;
  // Shifted zones would show ground without a way out as safe.
  if (ways && (ways.size !== relief.size || ways.planes !== 2))
    throw new Error("Terrain navigation does not fit the elevation grid");
  const mountain = {
    ...raw.mountain,
    website: link(raw.mountain.website),
    attribution: raw.mountain.attribution.map((a) => ({
      ...a,
      url: link(a.url),
    })),
  };
  const { terrain, projection, elevation: range } = mountain;
  const radius = mountain.radius_m,
    { size, spacing_m: spacing, scale } = terrain.dem,
    mid = (size - 1) / 2,
    area = size * size;
  let dem;
  const vertical = Math.max(200, range.summit_m - range.base_m);
  // Zero display height sits a third of the way up, near the shadow center.
  const datum = Math.round(range.base_m + vertical * 0.314);
  const cell = (x, z) =>
    Math.round(clamp(z / spacing + mid, 0, size - 1)) * size +
    Math.round(clamp(x / spacing + mid, 0, size - 1));
  function elevation(x, z) {
    const i = clamp(x / spacing + mid, 0, size - 1.001),
      j = clamp(z / spacing + mid, 0, size - 1.001),
      k = Math.floor(j) * size + Math.floor(i),
      a = i % 1,
      b = j % 1;
    return (
      ((dem[k] * (1 - a) + dem[k + 1] * a) * (1 - b) +
        (dem[k + size] * (1 - a) + dem[k + size + 1] * a) * b) *
      scale
    );
  }
  const height = (x, z) => (elevation(x, z) - datum) * EXAGGERATION;
  const line = (type) => (f) => ({ ...f, type, path: f.path ?? [f.point] });
  const spot = (type) => (f) => {
    const [x, z] = f.point;
    return { ...f, url: link(f.url), type, x, z, y: 0 };
  };
  const trails = raw.trails.features.map(line("trail")),
    lifts = raw.lifts.features.map(line("lift")),
    offmap = raw.backcountry.features.map(line("offmap")),
    lodges = raw.lodges.lodges.map(spot("lodge")),
    places = raw.lodges.places.map(spot("place"));
  // The grid and the lines come from one computation and mean little apart.
  const navigation =
    raw.navigation && terrain.navigation
      ? {
          cutback: raw.navigation.cutback.map(line("cutback")),
          corridors: raw.navigation.corridors.map(line("corridor")),
          /** What the computation found at a place, once the grids are there. */
          at(x, z) {
            const k = cell(x, z);
            return {
              // Whatever is not known to be safe is not.
              zone: ZONES[this.zones[k]] ?? "no-way-out",
              trees: TREES[this.trees[k]],
            };
          },
        }
      : null;
  const index = new Map(
    [
      ...trails,
      ...lifts,
      ...offmap,
      ...lodges,
      ...places,
      ...(navigation?.corridors ?? []),
    ].map((f) => [f.id, f]),
  );
  const [originLat, originLon] = projection.origin,
    [perLat, perLon] = projection.metersPerDegree;
  const pack = {
    mountain,
    radius,
    size,
    spacing,
    demScale: scale,
    datum,
    base: range.base_m,
    vertical,
    trails,
    lifts,
    offmap,
    lodges,
    places,
    buildings: raw.lodges.buildings,
    lodgeUrl:
      raw.folder && raw.lodges.buildings.some((b) => b.model)
        ? raw.folder + "lodges.glb"
        : null,
    water: raw.streams.features,
    roads: raw.roads.features,
    notes: raw.notes,
    navigation,
    weather: usableWeather(raw.weather),
    ops: operations(raw.operations, { lifts, lit: isLit(mountain, trails) }),
    detail: streamed(raw),
    find: (id) => index.get(String(id)),
    cell,
    elevation,
    height,
    project: ([lat, lon], precise = false) => {
      const point = [(lon - originLon) * perLon, (originLat - lat) * perLat];
      return precise === true ? point : point.map(Math.round);
    },
    locate: (x, z) => [
      +(originLat - z / perLat).toFixed(6),
      +(originLon + x / perLon).toFixed(6),
    ],
  };
  function fill(grids) {
    pack.grids = { ...pack.grids, ...grids };
    const { far, canopy, hazards } = pack.grids;
    const { dem: heights, drawn } = pack.grids;
    Object.assign(pack, { dem: heights, drawn, far, canopy });
    if (grids.hazards) {
      pack.flags = hazards.subarray(0, area);
      pack.slope = hazards.subarray(area);
    }
    if (navigation && grids.navigation) {
      navigation.zones = grids.navigation.subarray(0, area);
      navigation.trees = grids.navigation.subarray(area);
    }
    if (!grids.dem) return;
    dem = grids.dem;
    if (!pack.summit) {
      const summit = findSummit(pack);
      pack.summit = summit;
      if (!places.includes(summit)) {
        while (index.has(summit.id)) summit.id += "-";
        places.push(summit);
        index.set(summit.id, summit);
      }
    }
    for (const f of [...lodges, ...places]) f.y = height(f.x, f.z);
  }
  return { pack, fill };
}
