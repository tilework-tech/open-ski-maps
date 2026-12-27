// ETC2 blocks for phones. Forest is in alpha. The format moves all three colors
// together, so one gray holds both kinds of line: above BARE it is water, and
// below a lit road. Within GAP of BARE, where a line would hardly show, the gray
// refines the forest instead.
import { GOOD, WIDE, clip, five, matters, weigh } from "./texels.js";

export const BARE = 128;
export const GAP = 11;
export const LEAN = 1.8; // Forest per step of gray.

// Alpha steps around a base, from the ETC2 specification, positive ones first.
const ALPHA = [
  [2, 5, 8, 14, -3, -6, -9, -15],
  [2, 6, 9, 12, -3, -7, -10, -13],
  [1, 4, 7, 12, -2, -5, -8, -13],
  [1, 3, 5, 12, -2, -4, -6, -13],
  [2, 5, 7, 11, -3, -6, -8, -12],
  [2, 6, 8, 10, -3, -7, -9, -11],
  [3, 6, 7, 10, -4, -7, -8, -11],
  [2, 4, 7, 10, -3, -5, -8, -11],
  [1, 5, 7, 9, -2, -6, -8, -10],
  [1, 4, 7, 9, -2, -5, -8, -10],
  [1, 3, 7, 9, -2, -4, -8, -10],
  [1, 4, 6, 9, -2, -5, -7, -10],
  [2, 3, 6, 9, -3, -4, -7, -10],
  [0, 1, 2, 9, -1, -2, -3, -10],
  [3, 5, 7, 8, -4, -6, -8, -9],
  [2, 4, 6, 8, -3, -5, -7, -9],
];
const ALPHA_CODE = [4, 5, 6, 7, 0, 1, 2, 3];
// Color steps around a base. Each also counts down.
const COLOR = [
  [2, 8],
  [5, 17],
  [9, 29],
  [13, 42],
  [18, 60],
  [24, 80],
  [33, 106],
  [47, 183],
];
function nearest(levels, v) {
  let best = 0,
    off = Infinity;
  for (let i = 0; i < levels.length; i++) {
    const d = Math.abs(levels[i] - v);
    if (d >= off) continue;
    off = d;
    best = i;
  }
  return best;
}

// Every gray base and step size, and its four levels.
const GRAYS = Array.from({ length: 128 }, (_, i) => ({
  base: i >> 3,
  table: i & 7,
  levels: [1, -1].flatMap((sign) =>
    COLOR[i & 7].map((m) => clip((i >> 3) * 17 + sign * m)),
  ),
}));
// 136 with a step of 8 down is exactly BARE.
const PLAIN = 8 * 8,
  PLAIN_STEP = 3;
// The gray of a line has 63 values: 31 roads, bare ground and 31 waters.
const INKS = Array.from({ length: 63 }, (_, i) =>
    i < 31
      ? BARE - (WIDE[31 - i] * BARE) / 255
      : BARE + (WIDE[i - 31] * (255 - BARE)) / 255,
  ),
  pick = new Uint8Array(128 * 63),
  miss = new Float32Array(128 * 63);
GRAYS.forEach(({ levels }, g) =>
  INKS.forEach((v, i) => {
    const k = nearest(levels, v);
    pick[g * 63 + i] = k;
    miss[g * 63 + i] = (levels[k] - v) ** 2;
  }),
);
// Grays that reach from one ink to another, found when first needed.
const reach = new Array(63 * 63);
const reaching = (low, high) =>
  (reach[low * 63 + high] ??= GRAYS.flatMap(({ levels }, g) =>
    levels[1] > INKS[high] - 24 && levels[3] < INKS[low] + 24 ? [g] : [],
  ));

// Grays close to BARE that refine the forest, and how far each leans from it.
const SHADES = GRAYS.flatMap(({ levels, table }, g) =>
    table < 2 && levels.some((v) => Math.abs(v - BARE) < 3) ? [g] : [],
  ),
  leans = [
    ...new Set(SHADES.flatMap((g) => GRAYS[g].levels.map((v) => v - BARE))),
  ].filter((x) => Math.abs(x) <= GAP),
  uses = SHADES.map((g) => GRAYS[g].levels.map((v) => leans.indexOf(v - BARE)));

/** The base, multiplier and table that come closest to three values. */
function fitForest(low, high, middle) {
  let best,
    off = Infinity;
  const consider = (base, scale, table) => {
    if (base < 0 || base > 255) return;
    const levels = ALPHA[table].map((m) => clip(base + scale * m));
    let error = 0;
    for (const v of [low, high, middle])
      error += (levels[nearest(levels, v)] - v) ** 2;
    if (error >= off) return;
    off = error;
    best = { base, scale, table, levels };
  };
  // The one table with a step of 0 holds a flat value exactly.
  if (low === high) consider(low, 1, 13);
  for (let table = 0; table < 16 && off; table++) {
    const top = ALPHA[table][3],
      first = Math.max(1, Math.floor((high - low) / (2 * top + 1)));
    for (let scale = first; scale <= Math.min(15, first + 2); scale++) {
      // Aim the two ends, or let clamping at 0 and 255 hide what is too much.
      const from = high - scale * top,
        to = low + scale * (top + 1);
      for (const base of [from, to, (from + to) >> 1])
        consider(base, scale, table);
    }
  }
  // What each of the 32 forest levels becomes, alone and with every lean.
  const n = leans.length + 1,
    level = new Uint8Array(32 * n),
    error = new Float32Array(32 * n);
  WIDE.forEach((v, i) =>
    [0, ...leans].forEach((x, j) => {
      const wanted = v - x * LEAN,
        k = nearest(best.levels, wanted);
      level[i * n + j] = k;
      error[i * n + j] = (best.levels[k] - wanted) ** 2;
    }),
  );
  return { ...best, level, error };
}
const fits = new Map(),
  count = new Uint8Array(32);
/** A fit for the lowest, highest and most common value between them. */
function forestFit() {
  let low = 31,
    high = 0;
  for (let i = 0; i < 16; i++) {
    const v = five[i];
    if (v < low) low = v;
    if (v > high) high = v;
  }
  let middle = low,
    most = 0;
  for (let i = 0; i < 16; i++) {
    const v = five[i];
    if (v === low || v === high || ++count[v] <= most) continue;
    most = count[v];
    middle = v;
  }
  for (let i = 0; i < 16; i++) count[five[i]] = 0;
  const key = (low << 10) | (high << 5) | middle;
  let found = fits.get(key);
  if (!found)
    fits.set(key, (found = fitForest(WIDE[low], WIDE[high], WIDE[middle])));
  return found;
}

// A block splits into halves side by side, or one above the other.
const halves = [0, 1].map((flip) =>
  [0, 1].map((half) =>
    Uint8Array.from(
      Array.from({ length: 16 }, (_, i) => i).filter(
        (i) => (flip ? i >> 2 : i & 3) >> 1 === half,
      ),
    ),
  ),
);
const alpha = new Uint8Array(16),
  steps = new Uint8Array(16),
  ink = new Uint8Array(16);
/** Try both ways to split the block. `best` returns [choice, error]. */
function choose(best) {
  let off = Infinity,
    flip = 0,
    chosen;
  for (let way = 0; way < 2; way++) {
    const [a, x] = best(halves[way][0]),
      [b, y] = best(halves[way][1]);
    if (x + y >= off) continue;
    off = x + y;
    flip = way;
    chosen = [a, b];
  }
  return { flip, chosen };
}
/** Pick a forest level and a gray per texel that add up to the forest. */
function refine({ level, error }) {
  const n = leans.length + 1;
  const { flip, chosen } = choose((places) => {
    let found = 0,
      off = Infinity;
    for (let s = 0; s < uses.length; s++) {
      const use = uses[s];
      let total = 0;
      for (let q = 0; q < 8; q++) {
        const i = places[q],
          row = five[i] * n + 1;
        let least = Infinity;
        for (let j = 0; j < 4; j++)
          if (use[j] >= 0 && error[row + use[j]] < least)
            least = error[row + use[j]];
        total += least * matters[i];
      }
      if (total >= off) continue;
      off = total;
      found = s;
    }
    return [found, off];
  });
  chosen.forEach((s, half) => {
    for (const i of halves[flip][half]) {
      const row = five[i] * n + 1;
      let least = Infinity;
      for (let j = 0; j < 4; j++) {
        const at = row + uses[s][j];
        if (uses[s][j] < 0 || error[at] >= least) continue;
        least = error[at];
        alpha[i] = level[at];
        steps[i] = j;
      }
    }
  });
  return { flip, grays: chosen.map((s) => SHADES[s]) };
}
/** The two grays that come closest to the lines of a block. */
function drawLines() {
  const { flip, chosen } = choose((places) => {
    let low = 62,
      high = 0;
    for (let q = 0; q < 8; q++) {
      const v = ink[places[q]];
      if (v < low) low = v;
      if (v > high) high = v;
    }
    if (low === 31 && high === 31) return [PLAIN, 0];
    let best = 0,
      off = Infinity;
    for (const g of reaching(low, high)) {
      let error = 0;
      for (let q = 0; q < 8 && error < off; q++) {
        const i = places[q];
        error += miss[g * 63 + ink[i]] * matters[32 + i];
      }
      if (error >= off) continue;
      off = error;
      best = g;
    }
    return [best, off];
  });
  chosen.forEach((g, half) => {
    for (const i of halves[flip][half]) steps[i] = pick[g * 63 + ink[i]];
  });
  return { flip, grays: chosen };
}

/** Encode the shared texels into 16 bytes of `out`. */
export function etc2(out, at) {
  weigh();
  const forest = forestFit(),
    n = leans.length + 1;
  let rough = 0,
    bare = true;
  for (let i = 0; i < 16; i++) {
    const road = five[16 + i],
      water = five[32 + i];
    alpha[i] = forest.level[five[i] * n];
    rough += forest.error[five[i] * n] * matters[i];
    ink[i] = water >= road ? 31 + water : 31 - road;
    if (ink[i] !== 31) bare = false;
  }
  let flip = 0,
    grays = [PLAIN, PLAIN];
  if (!bare) ({ flip, grays } = drawLines());
  else if (rough > GOOD / 4) ({ flip, grays } = refine(forest));
  else steps.fill(PLAIN_STEP);
  out[at] = forest.base;
  out[at + 1] = (forest.scale << 4) | forest.table;
  // Texels go down each column, with the first one in the highest bits.
  for (let half = 0; half < 2; half++) {
    let bits = 0;
    for (let k = half * 8; k < half * 8 + 8; k++)
      bits = (bits << 3) | ALPHA_CODE[alpha[((k & 3) << 2) | (k >> 2)]];
    out[at + 2 + half * 3] = bits >> 16;
    out[at + 3 + half * 3] = bits >> 8;
    out[at + 4 + half * 3] = bits;
  }
  const [a, b] = grays.map((g) => GRAYS[g]);
  out[at + 8] = out[at + 9] = out[at + 10] = (a.base << 4) | b.base;
  out[at + 11] = (a.table << 5) | (b.table << 2) | flip;
  let high = 0,
    low = 0;
  for (let i = 0; i < 16; i++) {
    const bit = (i & 3) * 4 + (i >> 2);
    high |= (steps[i] >> 1) << bit;
    low |= (steps[i] & 1) << bit;
  }
  out[at + 12] = high >> 8;
  out[at + 13] = high;
  out[at + 14] = low >> 8;
  out[at + 15] = low;
}
