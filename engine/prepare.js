// The heavy work of opening a map: decoding the grids, painting the ground mask,
// shaping the terrain and planting the forest. It has no DOM and no WebGL, so
// workers can do it, and the page does the same when it cannot have them.
import { shapeWater } from "./channels.js";
import { mend, refine } from "./horizon.js";
import { noisePixels } from "./noise.js";
import { layLines } from "./linework.js";
import { EXAGGERATION, decodeGrids, outlinePack } from "./pack.js";
import { random } from "./random.js";
import { skylight } from "./skylight.js";
import { steepRuns } from "./snowpack.js";
import { seat } from "./streams.js";
import { coverTexture, litTexture } from "./surface.js";
import { cut, drawnLevels, spread, tilesOf } from "./tiles.js";

/** The largest change to one part of a normal that `reliefPixels` can hold. */
export const BUMP = 0.6;
/** It holds this many steps of a change to each side of 0. */
export const STEPS = 15;
/**
 * The most corners of the ground, for 2.6 MB of memory with its triangles. Large
 * maps may have more, for each place of the elevation grid this many. That is less
 * memory than even cells of 20 m took there.
 */
const CORNERS = 130000,
  SHARE = 0.115;
/** Up to this size, in places along a side, the largest triangles can be small. */
const ROOMY = 801;
/** Most maps then come this close to all heights, in display meters. */
const CLOSE = 0.8;
/** The same for the mountains around it, where errors shrink with the distance. */
const FAR_CORNERS = 30000,
  FAR_CLOSE = 3,
  VIEW = 6000;
/** Cells along a tile of ground, at most. A vertex has one byte to count them. */
const TILE = 200,
  FAR_TILE = 160;

/** As many cells to a tile as fit evenly, in whole blocks of `root`. */
const tileFor = (cells, most, root) =>
  Math.ceil(cells / Math.ceil(cells / most) / root) * root;

/**
 * The heights and normals of a mesh everywhere on the grid, as the GPU blends them
 * from its corners. Those have normals from the heights `arm` cells around them.
 */
function shade(mesh, heights, unit, spacing, arm) {
  const { plan, size } = mesh,
    last = size - 1,
    drawn = Float32Array.from(heights),
    [nx, ny, nz] = [0, 1, 2].map(() => new Float32Array(size * size));
  for (let j = 0, k = 0; j < size; j++) {
    const north = j < arm ? -j : -arm,
      south = j + arm > last ? last - j : arm;
    for (let i = 0; i < size; i++, k++) {
      if (!(plan[k] & 1)) continue;
      const west = i < arm ? -i : -arm,
        east = i + arm > last ? last - i : arm,
        up = k + north * size,
        down = k + south * size,
        nw = heights[up + west],
        ne = heights[up + east],
        sw = heights[down + west],
        se = heights[down + east],
        x =
          ((nw + 2 * heights[k + west] + sw - ne - 2 * heights[k + east] - se) *
            unit) /
          (4 * (east - west) * spacing),
        z =
          ((nw + 2 * heights[up] + ne - sw - 2 * heights[down] - se) * unit) /
          (4 * (south - north) * spacing),
        long = Math.sqrt(x * x + 1 + z * z);
      nx[k] = x / long;
      ny[k] = 1 / long;
      nz[k] = z / long;
    }
  }
  spread(mesh, [drawn, nx, ny, nz]);
  return { drawn, nx, ny, nz };
}

// A change to a normal is at most 2. This has the five bits for each of them,
// because millions of square roots would take longer.
const FINE = 8191,
  MIDDLE = 16384,
  CHANGES = Uint8Array.from({ length: 32768 }, (_, at) => {
    const change = (at + 0.5 - MIDDLE) / FINE,
      root = Math.sqrt(Math.min(1, Math.abs(change) / BUMP));
    return STEPS + 1 + Math.round(STEPS * Math.sign(change) * root);
  });
/**
 * What the ground shader reads for each place of the elevation grid, as 16 bits.
 * The low four are the warning flags. The next ten say how the normal there
 * differs from that of the mesh: five each for x and z, as signed square roots,
 * so that small bumps keep their shape. `steepRuns` fills the last two.
 */
function reliefPixels({ flags, dem, demScale, size, spacing }, { nx, ny, nz }) {
  const out = new Uint16Array(flags.length),
    up = demScale * EXAGGERATION;
  for (let j = 0, k = 0; j < size; j++) {
    const north = j ? -size : 0,
      south = j < size - 1 ? size : 0;
    for (let i = 0; i < size; i++, k++) {
      const west = i ? -1 : 0,
        east = i < size - 1 ? 1 : 0,
        nw = dem[k + north + west],
        ne = dem[k + north + east],
        sw = dem[k + south + west],
        se = dem[k + south + east],
        x =
          ((nw + 2 * dem[k + west] + sw - ne - 2 * dem[k + east] - se) * up) /
          (4 * (east - west) * spacing),
        z =
          ((nw + 2 * dem[k + north] + ne - sw - 2 * dem[k + south] - se) * up) /
          ((4 * (south - north) * spacing) / size),
        long = 1 / Math.sqrt(x * x + 1 + z * z),
        mesh = 1 / Math.sqrt(nx[k] * nx[k] + ny[k] * ny[k] + nz[k] * nz[k]);
      out[k] =
        (flags[k] & 15) |
        (CHANGES[((x * long - nx[k] * mesh) * FINE + MIDDLE) & 32767] << 4) |
        (CHANGES[((z * long - nz[k] * mesh) * FINE + MIDDLE) & 32767] << 9);
    }
  }
  return out;
}

/** How far roads and streams reach to each side of their line, in meters. */
const BANK = 10;
/**
 * Streams are drawn closer to the eye, so this much ground over them does not hide
 * them, and they may hang this high over low ground. Both are in display meters.
 */
const OVER = 1.5,
  UNDER = 5;
/** How many times an error counts in graded cells, and in others with a stream. */
const EXACT = 5,
  CLOSER = 2;
/**
 * The elevation with its roads and streams graded, and in `graded` how many times
 * an error counts there. Both are drawn on even cells of 20 m, from every second height, so the
 * ground takes that shape under roads, and under streams where it differs much.
 */
function grade({ dem, demScale, size, spacing, radius, roads, water }) {
  const heights = dem.slice(),
    graded = new Uint8Array(dem.length),
    wide = 2 * spacing,
    cells = (size - 1) / 2,
    seen = new Uint8Array(cells * cells),
    [over, under] = [OVER, -UNDER].map((v) => (2 * v) / (demScale * EXAGGERATION)); // prettier-ignore
  const far = (k, a, b) => {
    const off = 2 * dem[k] - dem[a] - dem[b];
    return off > over || off < under;
  };
  const level = (k, a, b) => (heights[k] = (dem[a] + dem[b] + 1) >> 1);
  const mark = (nw, many) => {
    for (let n = 0; n < 9; n++) {
      const k = nw + Math.floor(n / 3) * size + (n % 3);
      if (graded[k] < many) graded[k] = many;
    }
  };
  const flatten = (i, j, road) => {
    if (i < 0 || j < 0 || i >= cells || j >= cells) return;
    const done = road ? 2 : 1;
    if (seen[j * cells + i] >= done) return;
    seen[j * cells + i] = done;
    const nw = 2 * (j * size + i),
      ne = nw + 2,
      sw = nw + 2 * size,
      se = sw + 2;
    if (
      !road &&
      !far(nw + 1, nw, ne) &&
      !far(nw + size, nw, sw) &&
      !far(nw + size + 1, ne, sw) &&
      !far(ne + size, ne, se) &&
      !far(sw + 1, sw, se)
    )
      return mark(nw, CLOSER);
    level(nw + 1, nw, ne);
    level(nw + size, nw, sw);
    level(nw + size + 1, ne, sw);
    level(ne + size, ne, se);
    level(sw + 1, sw, se);
    mark(nw, EXACT);
  };
  const along = (path, road) => {
    for (let n = 1; n < path.length; n++) {
      const [[x, z], [u, v]] = [path[n - 1], path[n]],
        steps = Math.ceil(Math.hypot(u - x, v - z) / spacing) || 1;
      for (let s = 0; s <= steps; s++)
        for (const a of [-BANK, BANK])
          for (const b of [-BANK, BANK])
            flatten(
              Math.floor((x + ((u - x) * s) / steps + radius + a) / wide),
              Math.floor((z + ((v - z) * s) / steps + radius + b) / wide),
              road,
            );
    }
  };
  for (const { path, underground } of water) if (!underground) along(path, false); // prettier-ignore
  for (const { path } of roads) along(path, true);
  return { heights, graded };
}

/**
 * The shape of the ground. `drawn` says how high it is drawn at each place of the
 * elevation grid, and `made` also has the normals there. `near` makes its tiles,
 * which take a moment more. For a map with streamed ground they come with `lean`,
 * the normals in bytes.
 */
export function shapeGround(pack) {
  const { size, dem, demScale, datum, spacing, detail } = pack,
    unit = demScale * EXAGGERATION,
    // Triangles of 80 m save much on large maps. Where streamed ground takes over,
    // they would reach too far.
    root = detail || size <= ROOMY ? 4 : 8,
    { heights, graded } = grade(pack),
    mesh = cut({
      heights,
      size,
      unit,
      tile: tileFor(size - 1, TILE, root),
      root,
      most: Math.max(CORNERS, SHARE * size * size),
      least: CLOSE,
      // Roads lie so close to the ground that they would show any error.
      strict: graded,
      // On a cliff, the ground moves less than its height changes.
      weigh(k, error) {
        if (k < size || k >= dem.length - size) return error;
        const x = (dem[k + 1] - dem[k - 1]) * unit,
          z = (dem[k + size] - dem[k - size]) * unit,
          wide = 4 * spacing * spacing;
        return error * Math.sqrt(Math.sqrt(wide / (wide + x * x + z * z)));
      },
    }),
    made = shade(mesh, heights, unit, spacing, 2),
    drawn = drawnLevels(mesh, made.drawn, [unit, -datum * EXAGGERATION]);
  return {
    drawn,
    made,
    near() {
      const tiles = tilesOf(mesh, drawn, made, spacing),
        { nx, nz } = made,
        lean = detail && new Int8Array(2 * nx.length);
      if (lean)
        for (let k = 0; k < nx.length; k++) {
          lean[2 * k] = nx[k] * 127;
          lean[2 * k + 1] = nz[k] * 127;
        }
      return { tiles, spacing, rise: drawn.rise, lean };
    },
  };
}
/** The relief again, for a graphics context that lost it. */
export const reliefOf = (pack) => reliefPixels(pack, shapeGround(pack).made);

/** The mountains around the map, with a hole under its own ground. */
function shapeHorizon(pack) {
  const { radius, far, height, datum } = pack,
    { spacing_m, scale, size: side } = pack.mountain.terrain.far,
    fine = refine(mend(far, side, scale), side),
    size = 2 * side - 1,
    heights = new Uint16Array(size * size),
    spacing = spacing_m / 2,
    middle = (size - 1) / 2,
    hole = radius - spacing_m,
    root = 16;
  /** How far each column and each row is from the middle. */
  const aside = Float64Array.from(
    { length: size },
    (_, v) => Math.abs(v - middle) * spacing,
  );
  /** How far a place is from the middle, along the longer way. */
  const from = (i, j) => (aside[i] > aside[j] ? aside[i] : aside[j]);
  // The columns of the map's own grid between each place and the ones beside it,
  // and the rows alike.
  const [firsts, lasts] = [-1, 1].map((by) =>
    Int32Array.from({ length: size }, (_, v) => {
      const at = ((v - middle + by) * spacing + radius) / pack.spacing;
      return Math.max(0, Math.min(pack.size - 1, Math.round(at + by / 2)));
    }),
  );
  /** The lowest ground between a place and the ones around it. */
  const beneath = (i, j) => {
    const { dem, demScale, size: wide } = pack;
    let low = Infinity;
    for (let b = firsts[j]; b <= lasts[j]; b++)
      for (let a = firsts[i]; a <= lasts[i]; a++) {
        const level = dem[b * wide + a];
        if (level < low) low = level;
      }
    return (low * demScale - datum) * EXAGGERATION;
  };
  let low = Infinity,
    high = -Infinity;
  for (let j = 0, k = 0; j < size; j++)
    for (let i = 0; i < size; i++, k++) {
      const away = from(i, j);
      let level = (fine[k] * scale - datum) * EXAGGERATION;
      // Under the edge of the map, and then steeply down.
      if (away < hole)
        level =
          height((i - middle) * spacing, (j - middle) * spacing) -
          2 * Math.min(300, hole - away);
      else if (away <= radius) level = beneath(i, j) - 8;
      fine[k] = level;
      if (level < low) low = level;
      if (level > high) high = level;
    }
  const unit = (high - low) / 65535 || 1;
  for (let k = 0; k < fine.length; k++)
    heights[k] = (fine[k] - low) / unit + 0.5;
  const mesh = cut({
      heights,
      size,
      unit,
      tile: tileFor(size - 1, FAR_TILE, root),
      root,
      most: FAR_CORNERS,
      least: FAR_CLOSE,
      weigh(k, error) {
        const row = (k / size) | 0,
          away = from(k - row * size, row);
        return away < hole ? 0 : (error * VIEW) / away;
      },
    }),
    made = shade(mesh, heights, unit, spacing, 1),
    drawn = drawnLevels(mesh, made.drawn, [unit, low]);
  return {
    tiles: tilesOf(mesh, drawn, made, spacing, (i, j) => from(i, j) > hole),
    spacing,
    rise: drawn.rise,
  };
}

/** Pick a place for every tree, in random order: x, y, z and size for each. */
function plant({ radius, height }, densities) {
  const cells = Math.sqrt(densities.length),
    extent = 2 * radius,
    perMeter = cells / extent,
    rand = random(),
    // Staggered strata cover the entire frame, including the outer valleys.
    stride = 19,
    strata = Math.floor(extent / stride),
    // Hundreds of thousands of trees in arrays of their own would take longer to
    // clean up than to plant.
    trees = new Float64Array(strata * strata * 4);
  let count = 0;
  for (let row = 0; row < strata; row++) {
    for (let col = 0; col < strata; col++) {
      const x = -radius + (col + 0.1 + rand() * 0.8) * stride,
        z = -radius + (row + 0.1 + rand() * 0.8) * stride;
      const density =
        densities[
          Math.floor((x + radius) * perMeter) +
            cells * Math.floor((z + radius) * perMeter)
        ];
      if (!density) continue;
      // Crowns are wider than real ones and hide the ground between them, so
      // spaced woods need about half of the trees to read as spaced.
      // Fewer still would look like a cut run.
      const dense = density > 200;
      const clump = Math.sin(x * 0.036) * Math.cos(z * 0.028);
      if (rand() > (dense ? 0.88 + 0.16 * clump : 0.48)) continue;
      const s = (dense ? 25 : 21) + (dense ? 21 : 14) * rand() + clump * 4;
      const at = 4 * count++;
      trees[at] = x;
      trees[at + 1] = height(x, z) - 4;
      trees[at + 2] = z;
      trees[at + 3] = s;
    }
  }
  for (let j = count - 1; j > 0; j--) {
    const a = 4 * j,
      b = 4 * Math.floor(rand() * (j + 1));
    for (let k = 0; k < 4; k++) {
      const kept = trees[a + k];
      trees[a + k] = trees[b + k];
      trees[b + k] = kept;
    }
  }
  return trees.subarray(0, 4 * count);
}

// Shared by the forest shader. Instances are clusters of trees, and a texture
// holds each tree as x, y, z and size. Whole numbers of centimeters would halve
// it, but moving a tree that little already changes too many pixels.
export const CLUSTER = 16;
export const ROW = 2048;
export const TURN = 7.5;
// The five-sided foot of a tree reaches this far from its middle, for size 1.
const middle = 0.5,
  foot = [0.31 * Math.cos(Math.PI * 0.8), 0.31 * Math.sin(Math.PI * 0.8)],
  reach = Math.hypot((foot[0] - 0.31) / 2, middle, foot[1]);

/** Smallest growing sphere around the trees in `list`, with double precision. */
function enclose(trees, list) {
  let x = 0,
    y = 0,
    z = 0,
    r = -1;
  const include = (a, b, c) => {
    const dx = a - x,
      dy = b - y,
      dz = c - z,
      d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d <= r) return;
    const more = (d - r) / 2;
    x += (dx * more) / d;
    y += (dy * more) / d;
    z += (dz * more) / d;
    r += more;
  };
  for (let i = 0; i < list.length; i++) {
    const at = 4 * list[i],
      a = trees[at],
      c = trees[at + 2],
      s = trees[at + 3],
      b = trees[at + 1] + middle * s,
      size = reach * s;
    if (r < 0) {
      x = a;
      y = b;
      z = c;
      r = size;
      continue;
    }
    // The far and near side of this tree, seen from the middle so far.
    const dx = a - x,
      dy = b - y,
      dz = c - z,
      d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d + size < r) continue;
    if (!d) {
      r = Math.max(r, size);
      continue;
    }
    const u = (dx * size) / d,
      v = (dy * size) / d,
      w = (dz * size) / d;
    include(a + u, b + v, c + w);
    include(a - u, b - v, c - w);
  }
  return [x, y, z, r];
}
/**
 * Group trees into blocks for the renderer. Each is x, y, z and size, in one array
 * for all or in a small one of its own.
 */
export function arrange(points, block = 1000) {
  const trees = ArrayBuffer.isView(points)
      ? points
      : Float64Array.from(points.flat()),
    count = trees.length / 4,
    // Blocks in the order in which their first tree comes, and that of each tree.
    sizes = new Map(),
    home = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const k =
      Math.floor(trees[4 * i] / block) +
      4096 * Math.floor(trees[4 * i + 2] / block);
    home[i] = k;
    sizes.set(k, (sizes.get(k) ?? 0) + 1);
  }
  const blocks = new Map(),
    filled = new Map();
  for (const [k, size] of sizes) blocks.set(k, new Uint32Array(size));
  for (let i = 0; i < count; i++) {
    const k = home[i],
      n = filled.get(k) ?? 0;
    blocks.get(k)[n] = i;
    filled.set(k, n + 1);
  }
  let slots = 0;
  for (const list of blocks.values()) slots += Math.ceil(list.length / CLUSTER);
  const rows = Math.max(1, Math.ceil((slots * CLUSTER) / ROW)),
    places = new Float32Array(rows * ROW * 4);
  let slot = 0;
  return {
    places,
    rows,
    blockSize: block,
    blocks: Array.from(blocks.values(), (list) => {
      const count = Math.ceil(list.length / CLUSTER),
        start = slot * CLUSTER,
        [x, y, z, radius] = enclose(trees, list),
        stand = [x, y, z];
      let at = start * 4;
      for (let i = 0; i < list.length; i++)
        for (let k = 0; k < 4; k++) places[at++] = trees[4 * list[i] + k];
      slot += count;
      return { start, stand, radius, trees: list.length };
    }),
  };
}

/** Only the masks, for a graphics context that lost them. */
export const masks = (pack, { mask, previous }, createCanvas, sendDensity) => {
  const { density, cover } = coverTexture(
    pack,
    mask,
    createCanvas,
    sendDensity,
  );
  return { density, cover, lights: litTexture(pack, createCanvas, previous) };
};

// The work comes in two parts that can run side by side. The mask needs only
// how closely trees stand, and the terrain needs everything else. The forest comes last,
// because it stands on the terrain where the mask has density.
export const MASK_GRIDS = ["canopy", "navigation"];

/** The first part: { density, made }. `want.mask` names the texture format. */
export function prepareMask(raw, want, createCanvas, sendDensity) {
  const { pack, fill } = outlinePack(raw),
    grids = decodeGrids(
      raw,
      MASK_GRIDS.filter((name) => name in raw.mountain.terrain),
    );
  fill(grids);
  const { density, ...land } = masks(pack, want, createCanvas, sendDensity);
  return { density, made: { grids, land } };
}
/**
 * The second part. Returns a function that finishes it with the density. `share`
 * gets the grids and the water as soon as the ground has its final heights.
 */
export function prepareTerrain(raw, share) {
  const { pack, fill } = outlinePack(raw),
    names = Object.keys(raw.mountain.terrain),
    grids = decodeGrids(
      raw,
      names.filter((name) => !MASK_GRIDS.includes(name)),
    );
  fill(grids);
  // Everything else here stands on the ground, so fit it to the water first.
  const water = shapeWater(pack, seat(pack)),
    shaped = shapeGround(pack);
  grids.drawn = pack.drawn = shaped.drawn;
  share?.(grids, water);
  const relief = reliefPixels(pack, shaped.made),
    land = {
      relief,
      runs: steepRuns(relief, pack),
      near: shaped.near(),
      far: shapeHorizon(pack),
      water,
      noise: noisePixels(),
    };
  return (density) => ({
    grids,
    land: {
      ...land,
      skylight: skylight(pack, density),
      forest: arrange(plant(pack, density)),
    },
  });
}
/**
 * The lines on the terrain. The map needs them last, when the GPU is ready. They
 * need the elevation in `grids`, and how the ground is drawn.
 */
export function prepareLines(raw, { dem, drawn }) {
  const { pack, fill } = outlinePack(raw);
  fill({ dem, drawn });
  return layLines(pack);
}
export const join = (a, b) => ({
  grids: { ...a.grids, ...b.grids },
  land: { ...a.land, ...b.land },
});
/**
 * Decoded grids, and in `land` everything else that the renderer needs from a
 * pack object. Without `want` there are only the grids.
 */
export function prepare(raw, want, createCanvas) {
  if (!want) return { grids: decodeGrids(raw) };
  const finish = prepareTerrain(raw),
    { density, made } = prepareMask(raw, want, createCanvas),
    all = join(made, finish(density));
  all.land.lines = prepareLines(raw, all.grids);
  return all;
}
/**
 * What `prepare` makes, for a map with no more than a tile of each ground, a tree
 * and a brook. It needs no grids, and compiles to every shader of the real one.
 * Nothing of it may be drawn, because its pixels are missing.
 */
export function rehearsal(pack, kind) {
  const { spacing, trails, water, mountain } = pack,
    { canopy } = mountain.terrain,
    // A single triangle.
    flat = {
      tiles: [
        {
          spot: new Uint16Array(6),
          tilt: new Int16Array(6),
          corner: [0, 0],
          index: new Uint16Array([0, 1, 2]),
          center: [0, 0, 0],
          radius: 1,
        },
      ],
      spacing,
      rise: [1, 0],
    },
    brook = {
      path: [
        [0, 0],
        [0, 20],
      ],
      half: [1, 1],
      depth: [1, 1],
      ice: [0, 0],
      hidden: [],
      // Packs that tell the kind of water get other shaders.
      kind: water.find((w) => w.kind)?.kind,
    };
  return {
    cover: {
      kind: canopy.size % 4 ? "plain" : kind,
      size: canopy.size,
      data: new Uint8Array(16),
      half: canopy.size % 4 || kind === "plain" ? null : new Uint16Array(4),
    },
    lights: trails.some((t) => t.lit)
      ? [{ data: new Uint8Array(1), width: 1, height: 1 }]
      : null,
    relief: new Uint16Array(1),
    runs: { holds: [], part: null },
    near: flat,
    far: flat,
    water: shapeWater(
      {
        water: water.length ? [brook] : [],
        height: () => 0,
        radius: pack.radius,
      },
      { flows: [brook] },
    ),
    noise: new Uint8Array(1),
    skylight: { data: new Uint8Array(4), size: 1, step: 1 },
    forest: arrange([[0, 0, 0, 1]]),
  };
}
/** What can move to another thread without a copy, which empties it here. */
export function buffersOf(made) {
  const buffers = new Set();
  (function collect(value) {
    if (ArrayBuffer.isView(value)) buffers.add(value.buffer);
    else if (value && typeof value === "object")
      Object.values(value).forEach(collect);
  })(made);
  return [...buffers];
}
