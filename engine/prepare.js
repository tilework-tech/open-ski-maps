// The heavy work of opening a map: decoding the grids, painting the ground mask,
// shaping the terrain and planting the forest. It has no DOM and no WebGL, so
// workers can do it, and the page does the same when it cannot have them.
import { EXAGGERATION, decodeGrids, outlinePack } from "./pack.js";
import { random } from "./random.js";
import { coverTexture, litTexture } from "./surface.js";
import { tileData } from "./tiles.js";

/** Warning flags as 5-bit red, green and blue. The shader rescales red. */
export function hazardPixels(flags) {
  const out = new Uint16Array(flags.length);
  for (let i = 0; i < out.length; i++) {
    const v = flags[i];
    out[i] =
      ((v & 2 ? 30 : v & 1 ? 15 : 0) << 11) |
      ((v & 4 ? 31 : 0) << 6) |
      ((v & 8 ? 31 : 0) << 1) |
      1;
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
    cells = (size - 1) / 2;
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
      spacing: 2 * spacing,
      tile: [span, span],
      elevation: (i, j) => shown(dem[(j * size + i) * 2] * demScale),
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
  const land = { hazards: hazardPixels(pack.flags), ...ground(pack) };
  return (density) => ({
    grids,
    land: { ...land, forest: arrange(plant(pack, density)) },
  });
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
    { density, made } = prepareMask(raw, want, createCanvas);
  return join(made, finish(density));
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
