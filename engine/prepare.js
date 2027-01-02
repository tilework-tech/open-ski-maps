// The heavy work of opening a map: decoding the grids, painting the ground mask,
// shaping the terrain and planting the forest. It has no DOM and no WebGL, so
// workers can do it, and the page does the same when it cannot have them.
import { shapeWater } from "./channels.js";
import { noisePixels } from "./noise.js";
import { layLines } from "./linework.js";
import { EXAGGERATION, decodeGrids, outlinePack } from "./pack.js";
import { random } from "./random.js";
import { steepRuns } from "./snowpack.js";
import { seat } from "./streams.js";
import { coverTexture, litTexture } from "./surface.js";
import { surface, tileData } from "./tiles.js";

// The mesh of the ground uses every second height of the grid.
const STRIDE = 2;
/** The largest change to one part of a normal that `reliefPixels` can hold. */
export const BUMP = 0.6;
/** It holds this many steps of a change to each side of 0. */
export const STEPS = 15;
/**
 * What the ground shader reads for each place of the elevation grid, as 16 bits.
 * The low four are the warning flags. The next ten say how the normal there
 * differs from that of the mesh: five each for x and z, as signed square roots,
 * so that small bumps keep their shape. `steepRuns` fills the last two.
 */
export function reliefPixels({ flags, dem, demScale, size, spacing }) {
  const out = new Uint16Array(flags.length),
    up = demScale * EXAGGERATION,
    { side, nx, ny, nz } = surface({
      n: (size - 1) / STRIDE,
      spacing: STRIDE * spacing,
      elevation: (i, j) => dem[(j * size + i) * STRIDE] * up,
    });
  for (let k = 0; k < nx.length; k++) {
    const long = Math.hypot(nx[k], ny[k], nz[k]);
    nx[k] /= long;
    ny[k] /= long;
    nz[k] /= long;
  }
  // As Math.round does, a half goes up on both sides of 0.
  const bits = (change) => {
    const size = change < 0 ? -change : change,
      root = size < BUMP ? STEPS * Math.sqrt(size / BUMP) : STEPS;
    return STEPS + 1 + Math.floor((change < 0 ? -root : root) + 0.5);
  };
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
        long = Math.sqrt(x * x + 1 + z * z);
      // The mesh at this place lies between two of its corners. Inside a cell
      // they are the ends of the edge that divides it.
      const a = ((j + (j % 2)) / 2) * side + (i - (i % 2)) / 2,
        b = ((j - (j % 2)) / 2) * side + (i + (i % 2)) / 2,
        u = nx[a] + nx[b],
        v = nz[a] + nz[b],
        mesh = Math.hypot(u, ny[a] + ny[b], v);
      out[k] =
        (flags[k] & 15) |
        (bits(x / long - u / mesh) << 4) |
        (bits(z / long - v / mesh) << 9);
    }
  }
  return out;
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

function ground(pack) {
  const { radius, size, dem, demScale, far, height, datum, spacing } = pack,
    { spacing_m: d, scale, size: side } = pack.mountain.terrain.far,
    shown = (meters) => (meters - datum) * EXAGGERATION,
    n = side - 1,
    hole = radius - d,
    farSpan = Math.min(254, Math.ceil(n / 4)),
    cells = (size - 1) / STRIDE;
  // Equal tiles reuse one index and cell buffer, including at the map edges.
  let span = Math.min(cells, 110);
  while (span > 80 && cells % span) span--;
  const shape = (grid) => ({ tiles: tileData(grid), spacing: grid.spacing });
  return {
    far: shape({
      n,
      spacing: d,
      // Square tiles share one smaller grid outside the central opening.
      tile: [farSpan, farSpan],
      elevation(i, j) {
        const x = (i - n / 2) * d,
          z = (j - n / 2) * d;
        return Math.max(Math.abs(x), Math.abs(z)) <= radius
          ? height(x, z) - 8
          : shown(far[j * side + i] * scale);
      },
      // Leave a hole under the detailed terrain.
      solid: (i, j) =>
        Math.max(Math.abs(i + 0.5 - n / 2), Math.abs(j + 0.5 - n / 2)) * d >=
        hole,
    }),
    near: shape({
      n: cells,
      spacing: STRIDE * spacing,
      tile: [span, span],
      elevation: (i, j) => shown(dem[(j * size + i) * STRIDE] * demScale),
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
  const water = shapeWater(pack, seat(pack));
  share?.(grids, water);
  const relief = reliefPixels(pack),
    land = {
      relief,
      runs: steepRuns(relief, pack),
      ...ground(pack),
      water,
      noise: noisePixels(),
    };
  return (density) => ({
    grids,
    land: { ...land, forest: arrange(plant(pack, density)) },
  });
}
/** The lines on the terrain. The map needs them last, when the GPU is ready. */
export function prepareLines(raw, grids) {
  const { pack, fill } = outlinePack(raw);
  fill({ dem: grids.dem });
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
    { canopy, far } = mountain.terrain,
    flat = (spacing) => ({
      tiles: tileData({ n: 2, spacing, elevation: () => 0, tile: [2, 2] }),
      spacing,
    }),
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
    near: flat(STRIDE * spacing),
    far: flat(far.spacing_m),
    water: shapeWater(
      {
        water: water.length ? [brook] : [],
        height: () => 0,
        radius: pack.radius,
      },
      { flows: [brook] },
    ),
    noise: new Uint8Array(1),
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
