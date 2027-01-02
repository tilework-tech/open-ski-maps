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
  const bits = (change) =>
    STEPS +
    1 +
    Math.round(
      STEPS *
        Math.sign(change) *
        Math.sqrt(Math.min(1, Math.abs(change) / BUMP)),
    );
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

/** Pick a place for every tree, in random order. */
function plant({ radius, height }, densities) {
  const cells = Math.sqrt(densities.length),
    extent = 2 * radius,
    perMeter = cells / extent,
    rand = random(),
    points = [];
  // Staggered strata cover the entire frame, including the outer valleys.
  const stride = 19;
  for (let row = 0; row < Math.floor(extent / stride); row++) {
    for (let col = 0; col < Math.floor(extent / stride); col++) {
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
      points.push([x, height(x, z) - 4, z, s]);
    }
  }
  for (let j = points.length - 1; j > 0; j--) {
    const k = Math.floor(rand() * (j + 1));
    [points[j], points[k]] = [points[k], points[j]];
  }
  return points;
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

/** Smallest growing sphere around trees, with double precision. */
function enclose(trees) {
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
  for (const [a, low, c, s] of trees) {
    const b = low + middle * s,
      size = reach * s;
    if (r < 0) {
      [x, y, z, r] = [a, b, c, size];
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
    const [u, v, w] = [(dx * size) / d, (dy * size) / d, (dz * size) / d];
    include(a + u, b + v, c + w);
    include(a - u, b - v, c - w);
  }
  return [x, y, z, r];
}
/** Group trees, each [x, y, z, size], into blocks for the renderer. */
export function arrange(points, block = 1000) {
  const blocks = new Map();
  for (const point of points) {
    const k =
      Math.floor(point[0] / block) + 4096 * Math.floor(point[2] / block);
    if (!blocks.has(k)) blocks.set(k, []);
    blocks.get(k).push(point);
  }
  let slots = 0;
  for (const trees of blocks.values())
    slots += Math.ceil(trees.length / CLUSTER);
  const rows = Math.max(1, Math.ceil((slots * CLUSTER) / ROW)),
    places = new Float32Array(rows * ROW * 4);
  let slot = 0;
  return {
    places,
    rows,
    blocks: Array.from(blocks.values(), (trees) => {
      const count = Math.ceil(trees.length / CLUSTER),
        first = new Float32Array(count * 4),
        [x, y, z, radius] = enclose(trees),
        stand = [x, y, z];
      let at = slot * CLUSTER * 4;
      for (const tree of trees) {
        places[at++] = tree[0];
        places[at++] = tree[1];
        places[at++] = tree[2];
        places[at++] = tree[3];
      }
      for (let i = 0; i < count; i++)
        first.set(
          [
            (slot + i) * CLUSTER,
            0, // One bit per tree replaced with snow boughs.
            Math.cos(i * CLUSTER * TURN),
            Math.sin(i * CLUSTER * TURN),
          ],
          i * 4,
        );
      slot += count;
      return { first, stand, radius, trees: trees.length };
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
/** The second part. Returns a function that finishes it with the density. */
export function prepareTerrain(raw) {
  const { pack, fill } = outlinePack(raw),
    names = Object.keys(raw.mountain.terrain),
    grids = decodeGrids(
      raw,
      names.filter((name) => !MASK_GRIDS.includes(name)),
    );
  fill(grids);
  // Everything else here stands on the ground, so fit it to the water first.
  const seated = seat(pack),
    relief = reliefPixels(pack),
    land = {
      relief,
      runs: steepRuns(relief, pack),
      ...ground(pack),
      water: shapeWater(pack, seated),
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
