// EAC blocks for phones, with two channels of 11 bits. Red holds the forest.
// Green holds both kinds of line: above BARE it is water, and below a lit road.
// Within GAP of BARE, where a line would hardly show, it refines the forest.
//
// A block has eight levels per channel: a base, and a multiple of eight steps
// from a table. The steps can match whole levels of the mask, so blocks with a
// few levels lose nothing.
import { clip, five, matters, weigh } from "./texels.js";

// All of these count in units of 8 out of 2047.
export const FOREST = 8; // Each of 31 levels of forest.
export const LINE = 4; // Each of 31 levels of water or road.
export const BARE = 126; // No line.
export const GAP = 4;
export const LEAN = 3; // Forest per unit of green.

// Steps around a base, from the ETC2 specification, in rising order.
const STEPS = [
    [-15, -9, -6, -3, 2, 5, 8, 14],
    [-13, -10, -7, -3, 2, 6, 9, 12],
    [-13, -8, -5, -2, 1, 4, 7, 12],
    [-13, -6, -4, -2, 1, 3, 5, 12],
    [-12, -8, -6, -3, 2, 5, 7, 11],
    [-11, -9, -7, -3, 2, 6, 8, 10],
    [-11, -8, -7, -4, 3, 6, 7, 10],
    [-11, -8, -5, -3, 2, 4, 7, 10],
    [-10, -8, -6, -2, 1, 5, 7, 9],
    [-10, -8, -5, -2, 1, 4, 7, 9],
    [-10, -8, -4, -2, 1, 3, 7, 9],
    [-10, -7, -5, -2, 1, 4, 6, 9],
    [-10, -7, -4, -3, 2, 3, 6, 9],
    [-10, -3, -2, -1, 0, 1, 2, 9],
    [-9, -8, -6, -4, 3, 5, 7, 8],
    [-9, -7, -5, -3, 2, 4, 6, 8],
  ],
  CODES = [3, 2, 1, 0, 4, 5, 6, 7],
  // The one table with a step of 0. Its small steps lean the forest.
  FLAT = 13,
  LEANS = [-3, -2, -1, 0, 1, 2],
  NONE = LEANS.indexOf(0);
// Errors below this sum are not worth a better fit.
const CLOSE = 24;

// How far each offset from a base is from what a table and multiplier can
// reach, squared. The second one is for forest that leans.
const REACH = 256,
  WIDTH = 2 * REACH;
// Only the encoder for phone textures needs these tables.
let alone, leaning;
function distances(leans) {
  const far = new Uint16Array(16 * 16 * WIDTH);
  STEPS.forEach((steps, table) => {
    for (let scale = 1; scale < 16; scale++) {
      const row = far.subarray(((table << 4) | scale) * WIDTH);
      for (let i = 0; i < WIDTH; i++) {
        let near = Infinity;
        for (const step of steps)
          for (const lean of leans)
            near = Math.min(
              near,
              Math.abs(step * scale + lean * LEAN - (i - REACH)),
            );
        row[i] = near * near;
      }
    }
  });
  return far;
}

// The different values of a block and how much they matter.
const values = new Uint8Array(16),
  weights = new Float32Array(16);
let left = 0; // The error of the last fit.
/** The base, multiplier and table that come closest to the first `n` values. */
function fit(n, far, close = CLOSE) {
  let low = 0,
    high = 0,
    heavy = 0;
  for (let i = 1; i < n; i++) {
    if (values[i] < values[low]) low = i;
    if (values[i] > values[high]) high = i;
    if (weights[i] > weights[heavy]) heavy = i;
  }
  left = 0;
  if (n === 1) return (values[0] << 8) | (1 << 4) | FLAT;
  const span = values[high] - values[low];
  let best = 0;
  left = Infinity;
  for (let extra = 0; extra < 3; extra++)
    for (let table = 0; table < 16; table++) {
      const steps = STEPS[table],
        scale = Math.max(1, Math.floor(span / (steps[7] - steps[0]))) + extra;
      if (scale > 15) continue;
      const row = ((table << 4) | scale) * WIDTH + REACH;
      // Put one of the levels exactly on a value that matters: one of the lower
      // four on the lowest, of the upper four on the highest, or any.
      for (let k = 0; k < 16; k++) {
        const value = values[k < 4 ? low : k < 8 ? high : heavy],
          base = value - steps[k & 7] * scale;
        if (base < 0 || base > 255) continue;
        // The ends are the hardest to reach.
        let error = far[row + values[high] - base] * weights[high];
        for (let i = 0; i < n && error < left; i++)
          // Everything below 0 becomes 0.
          if (i !== high && (values[i] || base + steps[0] * scale > 0))
            error += far[row + values[i] - base] * weights[i];
        if (error >= left) continue;
        left = error;
        best = (base << 8) | (scale << 4) | table;
        if (left < close) return best;
      }
    }
  return best;
}

const texel = new Uint8Array(16),
  place = new Uint8Array(16), // Where each texel's value is in `values`.
  slots = new Uint8Array(256);
/** List the values in `texel`, which matter as `matters` says. */
function list(first) {
  let n = 0;
  for (let i = 0; i < 16; i++) {
    const v = texel[i];
    let k = slots[v];
    if (k >= n || values[k] !== v) {
      slots[v] = k = n++;
      values[k] = v;
      weights[k] = 0;
    }
    place[i] = k;
    weights[k] += matters[first + i];
  }
  return n;
}
const codes = new Uint8Array(16),
  leans = new Uint8Array(16),
  got = new Uint8Array(16); // The level that stands for each value.
/** Pick the closest level, and lean, for each of `n` values. */
function choose(n, found, lean) {
  const base = found >> 8,
    scale = (found >> 4) & 15,
    steps = STEPS[found & 15];
  for (let k = 0; k < n; k++) {
    let near = Infinity;
    for (let s = 0; s < 8; s++) {
      const level = clip(base + steps[s] * scale);
      for (let l = lean ? 0 : NONE; l < (lean ? LEANS.length : NONE + 1); l++) {
        const off = Math.abs(level + LEANS[l] * LEAN - values[k]);
        if (off >= near) continue;
        near = off;
        codes[k] = CODES[s];
        leans[k] = l;
        got[k] = level;
      }
    }
  }
}
/** Write a fit and the code of each texel's value as 8 bytes. */
function write(found, of, out, at) {
  out[at] = found >> 8;
  out[at + 1] = found;
  // Texels go down each column, with the first one in the highest bits.
  for (let half = 0; half < 2; half++) {
    let bits = 0;
    for (let k = half * 8; k < half * 8 + 8; k++)
      bits = (bits << 3) | of[place[((k & 3) << 2) | (k >> 2)]];
    out[at + 2 + half * 3] = bits >> 16;
    out[at + 3 + half * 3] = bits >> 8;
    out[at + 4 + half * 3] = bits;
  }
}
const PLAIN = (BARE << 8) | (1 << 4) | FLAT;

/** Encode the shared texels into 16 bytes of `out`. */
export function eac(out, at) {
  alone ??= distances([0]);
  weigh();
  let bare = true;
  for (let i = 0; i < 16; i++) {
    // A block never has both.
    texel[i] = BARE + LINE * (five[32 + i] - five[16 + i]);
    if (texel[i] !== BARE) bare = false;
  }
  if (!bare) {
    const n = list(32),
      found = fit(n, alone, CLOSE * 4);
    choose(n, found, false);
    write(found, codes, out, at + 8);
  }
  for (let i = 0; i < 16; i++) {
    // Faint lines lean the forest too. Make up for it.
    const v = bare ? 0 : got[place[i]] - BARE,
      line = Math.min(1, Math.max(0, Math.abs(v) / GAP - 1));
    texel[i] = clip(five[i] * FOREST - v * (1 - line) * LEAN);
  }
  const n = list(0);
  let found = fit(n, alone);
  const lean = bare && left > CLOSE;
  if (lean) found = fit(n, (leaning ??= distances(LEANS)));
  choose(n, found, lean);
  write(found, codes, out, at);
  if (!bare) return;
  for (let k = 0; k < n; k++)
    codes[k] = CODES[STEPS[FLAT].indexOf(LEANS[leans[k]])];
  write(PLAIN, codes, out, at + 8);
}
