// The small shapes of snow and rock, as one texture that repeats. Working them
// out for every pixel would cost a phone far more than reading them, and the
// smaller sizes of the texture let detail go before it could shimmer. It has no
// DOM and no WebGL, so a worker can make it.

/** Texels along each side. */
export const GRAIN = 256;

/** Noise around 0 that repeats after `across` by `down` cells. */
function noise(seed, across, down = across) {
  const cells = new Float32Array(2 * across * down);
  let state = seed * 2654435761;
  for (let k = 0; k < cells.length; k++) {
    state = Math.imul(state ^ (state >>> 15), 2246822519) + 1013904223;
    cells[k] = ((state >>> 8) / 2 ** 24) * 2 - 1;
  }
  const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  return (x, y) => {
    x *= across;
    y *= down;
    const i = Math.floor(x),
      j = Math.floor(y),
      f = x - i,
      g = y - j,
      u = ease(f),
      west = ((i % across) + across) % across,
      north = ((j % down) + down) % down,
      east = (west + 1) % across,
      south = (north + 1) % down,
      at = (a, b, p, q) => {
        const k = 2 * (b * across + a);
        return cells[k] * p + cells[k + 1] * q;
      },
      top = at(west, north, f, g) * (1 - u) + at(east, north, f - 1, g) * u,
      low =
        at(west, south, f, g - 1) * (1 - u) + at(east, south, f - 1, g - 1) * u;
    return top + (low - top) * ease(g);
  };
}
/** Leaning planes around scattered points, of which the highest one shows. */
function faces(seed, across, down) {
  const planes = new Float32Array(5 * across * down);
  for (let k = 0; k < planes.length; k++) {
    const place = Math.floor(k / 5);
    planes[k] = pick(
      place % across,
      Math.floor(place / across),
      seed + (k % 5),
    );
  }
  return (x, y) => {
    const i = Math.floor(x * across),
      j = Math.floor(y * down);
    let top = -Infinity;
    for (let b = j - 2; b <= j + 2; b++) {
      const row = ((b % down) + down) % down;
      for (let a = i - 2; a <= i + 2; a++) {
        const k = 5 * (row * across + (((a % across) + across) % across)),
          u = x - (a + planes[k]) / across,
          v = y - (b + planes[k + 1]) / down,
          high =
            2.2 * (planes[k + 2] - 0.5) * u +
            1.9 * (planes[k + 3] - 0.5) * v -
            0.3 * (u * u * across + v * v * down) +
            (0.22 * planes[k + 4]) / across;
        if (high > top) top = high;
      }
    }
    return top;
  };
}
const wrap = (k) => (k + GRAIN) % GRAIN;
/** A value from 0 to 1 that is always the same for the same numbers. */
const pick = (a, b, c) => {
  let k = Math.imul(a + 31, 374761393) ^ Math.imul(b + 57, 668265263);
  k = Math.imul(k ^ Math.imul(c + 11, 2147483647) ^ (k >>> 13), 1274126177);
  return ((k ^ (k >>> 16)) >>> 0) / 2 ** 32;
};
const clamp = (v) => Math.max(0, Math.min(1, v));
const step = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/**
 * Two layers of GRAIN x GRAIN texels with four bytes each.
 *
 * Snow, whose first axis lies along the wind: its slope along both axes around
 * 128, then two kinds of blotches. Every shade of those is equally common, so a
 * limit on them covers just that share of the ground.
 *
 * Rock, whose second axis points up: its slope, how far it stands out, and its
 * own shade.
 *
 * It stops after every few rows, so that a page without workers can go on.
 */
export function* bake() {
  const out = new Uint8Array(GRAIN * GRAIN * 8);
  function* field(height) {
    const values = new Float32Array(GRAIN * GRAIN);
    for (let y = 0, k = 0; y < GRAIN; y++) {
      for (let x = 0; x < GRAIN; x++, k++)
        values[k] = height(x / GRAIN, y / GRAIN);
      if (y % 8 === 7) yield;
    }
    return values;
  }
  const write = (layer, channel, value) => {
    const from = layer * GRAIN * GRAIN * 4 + channel;
    for (let k = 0; k < GRAIN * GRAIN; k++)
      out[from + 4 * k] = Math.round(255 * clamp(value(k)));
  };
  const slope = (layer, heights, much) => {
    const at = (x, y) => heights[wrap(y) * GRAIN + wrap(x)];
    write(layer, 0, (k) => {
      const [x, y] = [k % GRAIN, Math.floor(k / GRAIN)];
      return 128 / 255 + much * (at(x + 1, y) - at(x - 1, y));
    });
    write(layer, 1, (k) => {
      const [x, y] = [k % GRAIN, Math.floor(k / GRAIN)];
      return 128 / 255 + much * (at(x, y + 1) - at(x, y - 1));
    });
  };
  /** Replaces each value by the share of all values that are below it. */
  const even = (layer, channel, values) => {
    const BINS = 4096,
      count = new Uint32Array(BINS + 1),
      low = values.reduce((a, b) => Math.min(a, b)),
      high = values.reduce((a, b) => Math.max(a, b)),
      bin = (v) => Math.round(((v - low) / (high - low)) * (BINS - 1));
    for (const v of values) count[bin(v) + 1]++;
    for (let k = 1; k <= BINS; k++) count[k] += count[k - 1];
    write(layer, channel, (k) => count[bin(values[k])] / values.length);
  };

  // Long drifts, the sharp ridges that wind cuts into them, and a crust.
  const sway = noise(1, 3),
    drift = noise(2, 1, 3),
    ridges = [
      [noise(3, 2, 7), 0.075],
      [noise(4, 5, 19), 0.026],
      [noise(5, 13, 43), 0.0085],
    ],
    crust = noise(6, 64),
    worked = noise(7, 3);
  slope(
    0,
    yield* field((x, y) => {
      const bent = y + 0.05 * sway(x, y),
        cut = step(-0.3, 0.3, worked(x, y));
      let high = 0.06 * drift(x, bent) + 0.0011 * crust(x, y);
      ridges.forEach(([ridge, tall], k) => {
        const crest = 1 - Math.min(1, 2.6 * Math.abs(ridge(x, bent)));
        high += tall * crest * crest * (k ? 0.3 + 0.7 * cut : cut);
      });
      return high;
    }),
    7,
  );
  function* mixed(seed, sizes) {
    const parts = sizes.map(([cells, much], k) => [
      noise(seed + k, cells),
      much,
    ]);
    return yield* field((x, y) =>
      parts.reduce((sum, [part, much]) => sum + much * part(x, y), 0),
    );
  }
  even(0, 2, yield* mixed(20, [[4, 1], [10, 0.8], [23, 0.7], [49, 0.6], [85, 0.45]])); // prettier-ignore
  even(0, 3, yield* mixed(30, [[3, 1], [7, 0.6], [17, 0.35]])); // prettier-ignore

  // Broken stone: flat faces that lean their own way and meet in creases, of
  // three sizes. Steps between beds break them, where snow comes to lie.
  const BEDS = 5,
    big = faces(50, 4, 3),
    small = faces(60, 11, 8),
    tiny = faces(70, 27, 21),
    fold = noise(40, 2),
    bend = noise(41, 9),
    tear = noise(42, 30),
    grit = noise(43, 64),
    shelf = noise(44, 4, 5),
    shade = new Float32Array(GRAIN * GRAIN),
    high = new Float32Array(GRAIN * GRAIN);
  const rock = yield* field((x, y) => {
    const u = x + 0.008 * tear(x, y),
      v = y + 0.008 * tear(y, x),
      rough = big(u, v) + 0.75 * small(u, v) + 0.35 * tiny(x, y),
      up = (y + 0.06 * fold(x, y) + 0.02 * bend(x, y) + 0.35 * rough) * BEDS,
      bed = Math.floor(up),
      rise = up - bed,
      deep = 0.2 + 0.5 * bend(x, y) + 0.35 * tear(x, y),
      there = step(-0.15, 0.15, shelf(x, y)),
      ledge = there * (1 - step(deep - 0.04, deep + 0.06, rise));
    const k = Math.round(y * GRAIN) * GRAIN + Math.round(x * GRAIN);
    shade[k] =
      0.2 * (pick(((bed % BEDS) + BEDS) % BEDS, 7, 7) - 0.5) +
      1.3 * rough -
      // It is dark below the next bed.
      0.4 * there * step(0.84, 1, rise) +
      0.14 * grit(x, y);
    high[k] = rough - 0.07 * ledge;
    return rough + 0.0009 * grit(x, y) - 0.006 * ledge;
  });
  slope(1, rock, 24);
  even(1, 2, high);
  const middle = shade.reduce((a, b) => a + b) / shade.length;
  write(1, 3, (k) => 0.5 + shade[k] - middle);
  return out;
}
/** All of it at once, for a worker. */
export function grain() {
  const baking = bake();
  for (;;) {
    const { done, value } = baking.next();
    if (done) return value;
  }
}
