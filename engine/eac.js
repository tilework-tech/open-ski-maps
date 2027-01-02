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
// For each table and multiplier, how far each of its levels is from the base, and
// where that level is in the table of distances.
const offsets = new Int16Array(256 * 8),
  places = new Int32Array(256 * 8);
STEPS.forEach((steps, table) => {
  for (let scale = 1; scale < 16; scale++)
    steps.forEach((step, k) => {
      const kind = (table << 4) | scale;
      offsets[kind * 8 + k] = step * scale;
      places[kind * 8 + k] = kind * WIDTH + REACH + step * scale;
    });
});
/** The tables to try for values that lie `span` apart, in order. */
const spans = new Array(256);
const kindsFor = (span) =>
  (spans[span] ??= Uint8Array.from(
    [0, 1, 2].flatMap((extra) =>
      STEPS.flatMap((steps, table) => {
        const scale =
          Math.max(1, Math.floor(span / (steps[7] - steps[0]))) + extra;
        return scale > 15 ? [] : [(table << 4) | scale];
      }),
    ),
  ));
/**
 * With a level exactly on one end of values that lie `span` apart, how far the
 * other end is from what it can reach. Eight for each of `kindsFor`. The search
 * starts with these, and reads them in order, which a processor does best.
 */
function endsFor(span, far) {
  const known = far === alone ? aloneEnds : leaningEnds;
  return (known[span] ??= Uint16Array.from(
    { length: kindsFor(span).length * 8 },
    (_, i) => {
      const k = i & 7,
        at = places[kindsFor(span)[i >> 3] * 8 + k];
      return far[k < 4 ? at + span : at - span];
    },
  ));
}
const aloneEnds = new Array(256),
  leaningEnds = new Array(256);
let left = 0; // The error of the last fit.
/**
 * The base, multiplier and table that come closest to the first `n` values. The
 * first one of several that are as good wins, and so does the first close one.
 *
 * This runs for every uneven block of a map, and tries hundreds of places for
 * each. A few likely ones come first. They say how good a fit there is, so that
 * the search can drop most others after a look at one end.
 */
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
  const least = values[low],
    most = values[high],
    top = weights[high],
    bottom = weights[low],
    kinds = kindsFor(most - least),
    ends = endsFor(most - least, far);
  let best = 0,
    error = Infinity; // Of the best fit so far.
  for (let c = 0; c < 16 && c < kinds.length; c++) {
    const level = kinds[c] * 8,
      base = least - offsets[level],
      row = places[level] - least;
    if (base > 255) continue;
    let sum = ends[c * 8] * top;
    for (let i = 0; i < n && sum < error; i++)
      if (i !== high) sum += far[row + values[i]] * weights[i];
    if (sum < error) error = sum;
  }
  // Look a little beyond, so that the search finds the best of these again.
  error = Math.max(close, error * 1.0001 + 1e-3);
  const middle = values[heavy],
    // Levels that were tried on an end already need no second try.
    from = heavy === low ? 12 : 8,
    to = heavy === high ? 12 : 16;
  for (let c = 0; c < kinds.length; c++) {
    const kind = kinds[c];
    // Put one of the levels exactly on a value that matters: one of the lower
    // four on the lowest, of the upper four on the highest, or any.
    for (let k = 0; k < to; k++) {
      if (k === 8) k = from;
      const level = kind * 8 + (k & 7);
      let value = middle;
      // The ends are the hardest to reach, so most places fail at them. Below 0
      // everything becomes 0.
      if (k < 8) {
        const other = ends[c * 8 + k];
        if (k < 4) {
          if (other * top >= error) continue;
          value = least;
        } else {
          if (least && other * bottom >= error * 1.0001) continue;
          value = most;
        }
      } else {
        const row = places[level] - value,
          sum = far[row + most] * top;
        if (sum >= error) continue;
        if (least && sum + far[row + least] * bottom >= error * 1.0001)
          continue;
      }
      const base = value - offsets[level];
      if (base < 0 || base > 255) continue;
      const sinks = base + offsets[kind * 8] <= 0,
        row = places[level] - value;
      let sum = far[row + most] * top;
      for (let i = 0; i < n && sum < error; i++)
        if (i !== high && !(sinks && !values[i]))
          sum += far[row + values[i]] * weights[i];
      if (sum >= error) continue;
      error = sum;
      best = (base << 8) | ((kind & 15) << 4) | (kind >> 4);
      if (error < close) {
        left = error;
        return best;
      }
    }
  }
  left = error;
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
