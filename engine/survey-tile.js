// Turns one tile of streamed ground into what the graphics card needs. It has no
// DOM and no WebGL, so a worker can do it.
import { DETAIL, EXAGGERATION, decodeGrid } from "./pack.js";
import { drawnNodes } from "./lines.js";

const { tile, side } = DETAIL;
/** `lift` counts in hundredths of a display meter. */
export const CENTI = 0.01;
/** Fine ground fades out over this distance beside ground without a survey. */
const EDGE = 60;
/** Cells along one side of the map that says how much of a tile is surveyed. */
export const KNOWN = 32;
/** Nodes of the drawn ground that a job takes beyond each edge of its tile. */
const MARGIN = 2;

const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/**
 * What `shapeTile` needs to know about tile i, j, as plain data for a worker.
 * `flats` lists places [x, z, radius, fade] in meters that keep the map's own
 * ground, because something stands on it.
 */
export function surveyJob(pack, i, j, flats = []) {
  const { radius, size, spacing, dem, demScale, datum, detail } = pack,
    { level, falls: shares } = drawnNodes(pack),
    last = pack.size - 1,
    west = i * tile,
    north = j * tile,
    left = Math.floor(west / spacing) - MARGIN,
    top = Math.floor(north / spacing) - MARGIN,
    n = Math.ceil(tile / spacing) + 2 * MARGIN + 1,
    levels = new Float32Array((n + 1) ** 2),
    falls = new Uint8Array((n + 1) ** 2),
    lean = new Float32Array(2 * (n + 1) ** 2);
  const inside = (v) => Math.max(0, Math.min(last, v)),
    at = (a, b) => dem[inside(b) * size + inside(a)],
    // Carry the slope on past the edge, so that the normals there stay the same.
    beyond = (a, b) => 2 * at(a, b) - at(2 * inside(a) - a, 2 * inside(b) - b),
    up = (demScale * EXAGGERATION) / (8 * spacing);
  for (let b = 0; b <= n; b++)
    for (let a = 0; a <= n; a++) {
      const k = b * (n + 1) + a,
        i = left + a,
        j = top + b,
        rise = (u, v) => beyond(i - u, j - v) - beyond(i + u, j + v),
        aslant = [rise(1, 1), rise(1, -1)],
        x = (2 * rise(1, 0) + aslant[0] + aslant[1]) * up,
        z = (2 * rise(0, 1) + aslant[0] - aslant[1]) * up,
        long = Math.sqrt(x * x + 1 + z * z);
      levels[k] = level(inside(i), inside(j));
      falls[k] = shares(inside(i), inside(j));
      lean[2 * k] = x / long;
      lean[2 * k + 1] = z / long;
    }
  const bare = [];
  for (let b = -1; b <= 1; b++)
    for (let a = -1; a <= 1; a++)
      if (!detail.has(i + a, j + b)) bare.push([a, b]);
  return {
    n,
    spacing,
    levels,
    falls,
    lean,
    // The first node of the drawn ground, from the corner of the tile.
    from: [left * spacing - west, top * spacing - north],
    bare,
    flats: flats
      .map(([x, z, r, fade]) => [
        x + radius - west,
        z + radius - north,
        r,
        fade,
      ])
      .filter(([x, z, r, fade]) =>
        [x, z].every((v) => v > -r - fade && v < tile + r + fade),
      ),
    scale: detail.scale * EXAGGERATION,
    base: (detail.offset - datum) * EXAGGERATION,
  };
}

/** How much of the survey shows at each node, from 0 to 1. */
function shares({ bare, flats }) {
  const share = new Float32Array(tile * tile).fill(1);
  for (const [a, b] of bare)
    for (let z = 0; z < tile; z++) {
      // Distance to a neighbor that has no survey.
      const v = b < 0 ? z : b > 0 ? tile - z : 0;
      if (v >= EDGE) continue;
      for (let x = 0; x < tile; x++) {
        const u = a < 0 ? x : a > 0 ? tile - x : 0;
        if (u >= EDGE) continue;
        const k = z * tile + x;
        share[k] = Math.min(share[k], smooth(Math.hypot(u, v) / EDGE));
      }
    }
  for (const [x, z, r, fade] of flats) {
    const far = r + fade,
      from = (v) => Math.max(0, Math.ceil(v - far)),
      to = (v) => Math.min(tile - 1, Math.floor(v + far));
    for (let b = from(z); b <= to(z); b++)
      for (let a = from(x); a <= to(x); a++) {
        const k = b * tile + a;
        share[k] = Math.min(
          share[k],
          smooth((Math.hypot(a - x, b - z) - r) / fade),
        );
      }
  }
  return share;
}

/**
 * For each of 512 x 512 nodes, `lift` says how far the survey is above the drawn
 * ground, and `tilt` has the x and z of its normal as bytes around 128. `known`
 * is a coarse map of how much of the survey shows. Without `bytes`, the tile is
 * the drawn ground itself.
 */
export function shapeTile(job, bytes) {
  const { n, spacing, levels, falls, lean, from, scale, base } = job,
    wide = n + 1,
    lift = new Int16Array(tile * tile),
    tilt = new Uint8Array(tile * tile * 2),
    fine = bytes && decodeGrid(bytes, { size: side, type: "uint16" }),
    share = fine && shares(job);
  for (let z = 0, k = 0; z < tile; z++) {
    const v = (z - from[1]) / spacing,
      row = Math.floor(v),
      g = v - row;
    for (let x = 0; x < tile; x++, k++) {
      const u = (x - from[0]) / spacing,
        column = Math.floor(u),
        f = u - column;
      // The corners around this node on the drawn ground, and their shares. Where
      // the first and last corner share a side, count rows from below.
      const a = row * wide + column,
        turned = falls[a],
        down = turned ? 1 - g : g,
        west = turned ? a + wide : a,
        below = turned ? a : a + wide,
        right = west + 1,
        far = f + down >= 1,
        corner = far ? below + 1 : west,
        p = far ? f + down - 1 : 1 - f - down,
        q = far ? 1 - down : f,
        r = far ? 1 - f : down;
      const blend = (values, size, at) =>
        values[corner * size + at] * p +
        values[right * size + at] * q +
        values[below * size + at] * r;
      let nx = blend(lean, 2, 0),
        nz = blend(lean, 2, 1);
      const much = share ? share[k] : 0;
      if (much) {
        // The grid starts one node before the tile.
        const at = (z + 1) * side + x + 1,
          high = (fine[at] * scale + base - blend(levels, 1, 0)) * much;
        lift[k] = Math.max(-32767, Math.min(32767, Math.round(high / CENTI)));
        // Slopes over two meters, which also smooths the steps of the heights.
        const north = at - side,
          south = at + side,
          dx =
            ((fine[north + 1] -
              fine[north - 1] +
              fine[south + 1] -
              fine[south - 1]) /
              8 +
              (fine[at + 1] - fine[at - 1]) / 4) *
            scale,
          dz =
            ((fine[south - 1] -
              fine[north - 1] +
              fine[south + 1] -
              fine[north + 1]) /
              8 +
              (fine[south] - fine[north]) / 4) *
            scale,
          length = Math.sqrt(dx * dx + 1 + dz * dz);
        nx += (-dx / length - nx) * much;
        nz += (-dz / length - nz) * much;
      }
      tilt[k * 2] = Math.round(nx * 127) + 128;
      tilt[k * 2 + 1] = Math.round(nz * 127) + 128;
    }
  }
  const known = new Uint8Array(KNOWN * KNOWN);
  if (share) {
    const cell = tile / KNOWN,
      sums = new Float32Array(KNOWN * KNOWN);
    for (let z = 0, k = 0; z < tile; z++)
      for (let x = 0; x < tile; x++, k++)
        sums[Math.floor(z / cell) * KNOWN + Math.floor(x / cell)] += share[k];
    for (let k = 0; k < sums.length; k++)
      known[k] = Math.round((sums[k] / cell ** 2) * 255);
  }
  return { lift, tilt, known };
}
