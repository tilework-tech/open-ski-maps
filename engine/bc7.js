// BC7 blocks for computers. Forest is in alpha, lit roads in green and water in
// blue. Two of the format's eight modes are enough: one mixes all of them in 16
// shared steps, and the other gives colors and alpha their own steps.
import {
  GOOD,
  WIDE,
  clip,
  five,
  forestMatters,
  matters,
  texels,
  weigh,
} from "./texels.js";

// Mixing amounts out of 64, by bits per texel.
const STEPS = {
  2: [0, 21, 43, 64],
  3: [0, 9, 18, 27, 37, 46, 55, 64],
  4: [0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64],
};
const closest = (list, v) =>
  list.reduce(
    (best, s, i) => (Math.abs(s - v) < Math.abs(list[best] - v) ? i : best),
    0,
  );
// The step closest to each 64th of the way, to skip a search.
const CLOSEST = Object.fromEntries(
  Object.entries(STEPS).map(([bits, steps]) => [
    bits,
    Uint8Array.from({ length: 65 }, (_, v) => closest(steps, v)),
  ]),
);
/** An uneven forest needs more than 8 steps, so red can add up to this much. */
export const REST = 28;

// Ends of a line are stored with 5, 6 or 7 bits.
const depth = (bits) => ({
  pack: (v) => Math.round((v * ((1 << bits) - 1)) / 255),
  unpack: (v) => (v << (8 - bits)) | (v >> (2 * bits - 8)),
});
const fiveBits = depth(5),
  sixBits = depth(6),
  // The shared mode gives both colors one more low bit, left at 0.
  even = { pack: (v) => Math.min(127, (v + 1) >> 1), unpack: (v) => v * 2 },
  split = [sixBits, fiveBits, fiveBits],
  shared = [even, even, even];

const words = new Uint32Array(4),
  bytes = new Uint8Array(words.buffer);
let bit = 0;
/** Write the next bits of a block, lowest first. */
function put(value, width) {
  const at = bit >> 5,
    shift = bit & 31;
  words[at] |= value << shift;
  if (shift + width > 32) words[at + 1] |= value >>> (32 - shift);
  bit += width;
}
function begin(mode) {
  words.fill(0);
  bit = 0;
  put(1 << mode, mode + 1);
}
function pair(a, b, width, swap) {
  put(swap ? b : a, width);
  put(swap ? a : b, width);
}
/**
 * One step per texel. The first texel has a bit less, so its step must be in the
 * lower half. Callers swap the two ends where it is not.
 */
function putSteps(codes, bits, swap) {
  const top = (1 << bits) - 1;
  for (let i = 0; i < 16; i++)
    put(swap ? top - codes[i] : codes[i], i ? bits : bits - 1);
}
/** Forest and lines apart. One of them has 4 steps and the other 8. */
function writeSplit(forest, lines, forestBits, rest = 0) {
  const a = forest.codes[0] >> (forestBits - 1),
    b = lines.codes[0] >> (4 - forestBits);
  begin(4);
  put(0, 2);
  put(forestBits === 3 ? 0 : 1, 1);
  pair(0, rest, 5, b);
  pair(lines.ends[2], lines.ends[3], 5, b);
  pair(lines.ends[4], lines.ends[5], 5, b);
  pair(forest.ends[0], forest.ends[1], 6, a);
  if (forestBits === 2) {
    putSteps(forest.codes, 2, a);
    putSteps(lines.codes, 3, b);
  } else {
    putSteps(lines.codes, 2, b);
    putSteps(forest.codes, 3, a);
  }
}
/** Everything on one line with 16 steps. */
function writeShared({ ends, codes }) {
  const swap = codes[0] >> 3;
  begin(6);
  put(0, 14);
  pair(ends[2], ends[3], 7, swap);
  pair(ends[4], ends[5], 7, swap);
  pair(ends[0], ends[1], 7, swap);
  put(0, 2);
  putSteps(codes, 4, swap);
}

const slot = () => ({
  ends: new Uint8Array(6),
  codes: new Uint8Array(16),
  error: 0,
});
const [spare, other, forest, lines, forest2, lines2, all] = Array.from(
    { length: 7 },
    slot,
  ),
  range = new Uint8Array(6), // Lowest and highest of forest, roads and water.
  real = new Float64Array(6);
function measure() {
  for (let c = 0; c < 3; c++) {
    let low = 31,
      high = 0;
    for (let i = c * 16; i < c * 16 + 16; i++) {
      if (five[i] < low) low = five[i];
      if (five[i] > high) high = five[i];
    }
    range[c * 2] = low;
    range[c * 2 + 1] = high;
  }
}

/** Give every texel its closest step between the ends of `into`. */
function assign(into, kinds, bits, precision) {
  const steps = STEPS[bits],
    near = CLOSEST[bits];
  let length = 0,
    error = 0;
  for (let n = 0; n < kinds.length; n++) {
    const c = kinds[n],
      { unpack } = precision[c],
      from = unpack(into.ends[c * 2]),
      span = unpack(into.ends[c * 2 + 1]) - from;
    real[c * 2] = from;
    real[c * 2 + 1] = span;
    length += span * span;
  }
  const scale = length ? 64 / length : 0;
  for (let i = 0; i < 16; i++) {
    let along = 0.5;
    for (let n = 0; n < kinds.length; n++) {
      const c = kinds[n];
      along += (texels[c * 16 + i] - real[c * 2]) * real[c * 2 + 1] * scale;
    }
    const code = near[along < 0 ? 0 : along > 64 ? 64 : along | 0],
      part = steps[code] / 64;
    into.codes[i] = code;
    for (let n = 0; n < kinds.length; n++) {
      const c = kinds[n],
        off = real[c * 2] + real[c * 2 + 1] * part - texels[c * 16 + i];
      error += off * off * matters[c * 16 + i];
    }
  }
  into.error = error;
}
/** Whether `kind` rises where `lead` falls. */
function opposed(lead, kind) {
  let a = 0,
    b = 0,
    ab = 0;
  for (let i = 0; i < 16; i++) {
    a += five[lead * 16 + i];
    b += five[kind * 16 + i];
    ab += five[lead * 16 + i] * five[kind * 16 + i];
  }
  return ab * 16 < a * b;
}
/** Put some kinds of value on one line between two ends. */
function fit(into, kinds, bits, precision) {
  const wide = (c) => range[c * 2 + 1] - range[c * 2];
  let lead = kinds[0];
  for (const c of kinds) if (wide(c) > wide(lead)) lead = c;
  into.ends.fill(0);
  for (const c of kinds) {
    const down = c !== lead && opposed(lead, c) ? 1 : 0;
    into.ends[c * 2] = precision[c].pack(WIDE[range[c * 2 + down]]);
    into.ends[c * 2 + 1] = precision[c].pack(WIDE[range[c * 2 + 1 - down]]);
  }
  assign(into, kinds, bits, precision);
  // Move the ends to where these steps would fit best, while that helps.
  for (let tries = 0; tries < 3 && into.error > GOOD; tries++) {
    spare.ends.set(into.ends);
    for (const c of kinds) {
      let aa = 0,
        ab = 0,
        bb = 0,
        low = 0,
        high = 0;
      for (let i = 0; i < 16; i++) {
        const t = STEPS[bits][into.codes[i]] / 64,
          u = 1 - t,
          w = matters[c * 16 + i],
          v = texels[c * 16 + i] * w;
        aa += u * u * w;
        ab += u * t * w;
        bb += t * t * w;
        low += u * v;
        high += t * v;
      }
      const det = aa * bb - ab * ab;
      if (det < 1e-3) continue;
      const { pack } = precision[c];
      spare.ends[c * 2] = pack(clip((low * bb - high * ab) / det));
      spare.ends[c * 2 + 1] = pack(clip((high * aa - low * ab) / det));
    }
    assign(spare, kinds, bits, precision);
    if (spare.error >= into.error) return;
    into.ends.set(spare.ends);
    into.codes.set(spare.codes);
    into.error = spare.error;
  }
}
const FOREST = [0],
  LINES = [1, 2],
  WATER = [2],
  ALL = [0, 1, 2];
function fitLines(into, bits) {
  fit(into, LINES, bits, split);
  if (!range[3] || !range[5] || into.error <= GOOD) return;
  // Bare ground, a road and water do not lie on one line. Where a road crosses
  // a stream, the glow may skip a few meters so that the water fits.
  let lost = 0;
  for (let i = 16; i < 32; i++) lost += texels[i] ** 2 * 0.05;
  fit(other, WATER, bits, split);
  if (other.error + lost >= into.error) return;
  into.ends.set(other.ends);
  into.codes.set(other.codes);
  into.error = other.error + lost;
}

// Values have 32 levels, so blocks with one kind of value need no search: the
// lowest and highest give the ends, and a table the step of each level.
const byRange = (make) => {
  const known = new Array(1024);
  return (low, high) =>
    (known[low * 32 + high] ??= make(WIDE[low], WIDE[high]));
};
/** Forest alone in 32 steps: 8 in alpha, and red holds those in between. */
const fine = byRange((low, high) => {
  const a = sixBits.pack(low),
    from = sixBits.unpack(a),
    // Three of 31 steps are left to red above the highest one in alpha.
    top = sixBits.pack(from + ((high - from) * 28) / 31);
  let best,
    least = Infinity;
  // The ends are coarse, so try the ones around them too.
  for (let b = Math.max(a, top - 2); b <= Math.min(63, top + 2); b++) {
    const span = sixBits.unpack(b) - from,
      ideal = fiveBits.pack(((span * 3) / 28) * (255 / REST));
    for (let rest = Math.max(0, ideal - 1); rest <= ideal + 1; rest++) {
      if (rest > 31) break;
      const more = (fiveBits.unpack(rest) * REST) / 255,
        mixes = STEPS[3].flatMap((k) =>
          STEPS[2].map((j) => from + (span * k + more * j) / 64),
        );
      let error = 0;
      const codes = Uint8Array.from(WIDE, (v, i) => {
        if (v < low || v > high) return 0;
        const code = closest(mixes, v);
        error += (mixes[code] - v) ** 2 * forestMatters[i];
        return code;
      });
      if (error >= least) continue;
      least = error;
      best = { a, b, rest, codes };
    }
  }
  return best;
});
const sixteen = byRange((low, high) => {
  const a = even.pack(low),
    b = even.pack(high),
    mixes = STEPS[4].map((s) => a * 2 + ((b - a) * 2 * s) / 64);
  return { a, b, codes: Uint8Array.from(WIDE, (v) => closest(mixes, v)) };
});

function encode() {
  measure();
  const [low, high, road0, road1, water0, water1] = range;
  if (!road1 && !water1) {
    const { a, b, rest, codes } = fine(low, high);
    forest.ends[0] = a;
    forest.ends[1] = b;
    lines.ends.fill(0);
    for (let i = 0; i < 16; i++) {
      const code = codes[five[i]];
      forest.codes[i] = code >> 2;
      lines.codes[i] = code & 3;
    }
    return writeSplit(forest, lines, 3, rest);
  }
  if (low === high && (!road1 || !water1)) {
    const c = road1 ? 1 : 2,
      { a, b, codes } = road1 ? sixteen(road0, road1) : sixteen(water0, water1);
    all.ends.fill(0);
    all.ends[0] = all.ends[1] = even.pack(WIDE[low]);
    all.ends[c * 2] = a;
    all.ends[c * 2 + 1] = b;
    for (let i = 0; i < 16; i++) all.codes[i] = codes[five[c * 16 + i]];
    return writeShared(all);
  }
  weigh();
  fit(forest, FOREST, 3, split);
  fitLines(lines, 2);
  const least = forest.error + lines.error;
  if (least <= GOOD) return writeSplit(forest, lines, 3);
  fit(all, ALL, 4, shared);
  fit(forest2, FOREST, 2, split);
  fitLines(lines2, 3);
  const swapped = forest2.error + lines2.error;
  if (all.error < Math.min(least, swapped)) writeShared(all);
  else if (swapped < least) writeSplit(forest2, lines2, 2);
  else writeSplit(forest, lines, 3);
}
/** Encode the shared texels into 16 bytes of `out`. */
export function bc7(out, at) {
  encode();
  out.set(bytes, at);
}
