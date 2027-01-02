// The mountains around the map. Their heights are 125 m apart, and some elevation
// data has holes and spikes out there. This mends those and finds the heights in
// between, along ridges and never across them.

/** No real summit rises so many meters above the slopes that lead up to it. */
const SPIKE = 80;
/** The next slope outside counts up to this drop between two places, in meters. */
const STEEP = 150;
/** Where there is one spike, smaller ones are likely too. */
const BUMP = 40;
/** And no cliff there is this high between two places, in meters. */
const CLIFF = 250;
/** Mending one place can uncover the next. */
const ROUNDS = 6;
/** So many places around a spike can be wrong as well. */
const REACH = 8;
/** They are, this far from what is usual around them. */
const ODD = 60;

/**
 * Places that stand out from all eight around them, as peaks or pits, by more than
 * `limit` steps beyond what the slope of those eight explains. `scale` is a step in meters.
 */
function spikes(heights, side, scale, least) {
  const found = [],
    limit = least / scale;
  for (let j = 2; j < side - 2; j++)
    for (let i = 2; i < side - 2; i++) {
      const k = j * side + i,
        h = heights[k],
        west = h - heights[k - 1];
      // Most places are about as high as their neighbor.
      if (west < limit && west > -limit) continue;
      const sign = Math.sign(west);
      let near = -Infinity,
        far = -Infinity;
      for (let b = -2; b <= 2; b++)
        for (let a = -2; a <= 2; a++) {
          const other = sign * heights[k + b * side + a];
          if (Math.abs(a) === 2 || Math.abs(b) === 2)
            far = Math.max(far, other);
          else if (a || b) near = Math.max(near, other);
        }
      if (
        sign * h - near - Math.max(0, Math.min(STEEP / scale, near - far)) >
        limit
      )
        found.push([i, j]);
    }
  return found;
}
/** Both ends of each step that is too high for a cliff. */
function cliffs(heights, side, scale) {
  const found = [],
    limit = CLIFF / scale;
  for (let j = 0, k = 0; j < side; j++)
    for (let i = 0; i < side; i++, k++) {
      if (i < side - 1 && Math.abs(heights[k] - heights[k + 1]) > limit)
        found.push([i, j], [i + 1, j]);
      if (j < side - 1 && Math.abs(heights[k] - heights[k + side]) > limit)
        found.push([i, j], [i, j + 1]);
    }
  return found;
}
/**
 * The heights with bad places replaced by what lies around them, or the same array
 * if none are bad. `scale` is the size of a step in meters.
 */
export function mend(heights, side, scale) {
  let out = heights;
  if (spikes(out, side, scale, SPIKE).length)
    for (let round = 0; round < ROUNDS; round++) {
      const found = [
        ...spikes(out, side, scale, BUMP),
        ...cliffs(out, side, scale),
      ];
      // So many are noise and not mistakes.
      if (!found.length || found.length > out.length / 50) break;
      out = fill(out, side, scale, found);
    }
  return out;
}
/** Replaces what is odd near the places in `found`. */
function fill(heights, side, scale, found) {
  const bad = new Uint8Array(side * side),
    // Spikes stand close together, and each place needs only one look.
    seen = new Uint8Array(side * side),
    low = (v, far) => Math.max(0, v - far),
    high = (v, far) => Math.min(side - 1, v + far),
    some = new heights.constructor(25);
  /** The usual height within two places of one. */
  const middle = (i, j) => {
    const [w, e, n, s] = [low(i, 2), high(i, 2), low(j, 2), high(j, 2)];
    let count = 0;
    for (let b = n; b <= s; b++)
      for (let a = w; a <= e; a++) {
        const height = heights[b * side + a];
        let at = count++;
        for (; at && some[at - 1] > height; at--) some[at] = some[at - 1];
        some[at] = height;
      }
    return some[count >> 1];
  };
  const spoil = (i, j) => {
    for (let b = low(j, 1); b <= high(j, 1); b++)
      for (let a = low(i, 1); a <= high(i, 1); a++) bad[b * side + a] = 1;
  };
  for (const [x, z] of found) {
    spoil(x, z);
    for (let j = low(z, REACH); j <= high(z, REACH); j++)
      for (let i = low(x, REACH); i <= high(x, REACH); i++) {
        const k = j * side + i;
        if (seen[k]) continue;
        seen[k] = 1;
        if (!(Math.abs(heights[k] - middle(i, j)) * scale < ODD)) spoil(i, j);
      }
  }
  const out = Float32Array.from(heights),
    holes = [];
  let sum = 0;
  for (let k = 0; k < bad.length; k++)
    if (bad[k]) holes.push(k);
    else sum += out[k];
  // Without much good ground there is nothing to mend it with.
  if (holes.length > bad.length / 4) return heights;
  for (const k of holes) out[k] = sum / (bad.length - holes.length);
  // Let each hole settle into the ground around it.
  for (let round = 0; round < 100; round++)
    for (const k of holes) {
      const i = k % side,
        west = i > 0 ? k - 1 : k + 1,
        east = i < side - 1 ? k + 1 : k - 1,
        north = k >= side ? k - side : k + side,
        south = k < bad.length - side ? k + side : k - side;
      out[k] = (out[west] + out[east] + out[north] + out[south]) / 4;
    }
  return out;
}

/**
 * Twice as many heights along each side. The new ones lie on a smooth curve along
 * the direction in which the ground changes least, so a ridge that runs aslant
 * does not become a row of teeth. The old ones stay.
 */
export function refine(heights, side) {
  const wide = 2 * side - 1,
    out = new Float32Array(wide * wide),
    { abs } = Math;
  /**
   * A height between `a` and `b`, or between `c` and `d`, on curves that also go
   * through the next ones outside. One counts less the more the ground changes
   * in its direction.
   */
  const blend = (o, a, b, p, q, c, d, r, one, two) => {
    const u = one * one * one * one,
      v = two * two * two * two;
    return (
      ((9 * (a + b) - o - p) * (1 + v) + (9 * (c + d) - q - r) * (1 + u)) /
      (16 * (2 + u + v))
    );
  };
  for (let j = 0; j < side; j++)
    for (let i = 0; i < side; i++)
      out[2 * j * wide + 2 * i] = heights[j * side + i];
  // The middles of the squares.
  for (let j = 0; j < side - 1; j++)
    for (let i = 0; i < side - 1; i++) {
      const k = j * side + i,
        // Past the edge, the last ones count again.
        west = i ? 1 : 0,
        east = i < side - 2 ? 2 : 1,
        north = j ? side : 0,
        south = j < side - 2 ? 2 * side : side,
        a = heights[k],
        b = heights[k + 1],
        c = heights[k + side],
        d = heights[k + side + 1];
      out[(2 * j + 1) * wide + 2 * i + 1] = blend(
        heights[k - north - west],
        a,
        d,
        heights[k + south + east],
        heights[k - north + east],
        b,
        c,
        heights[k + south - west],
        abs(a - d) +
          abs(heights[k - west] - c) +
          abs(heights[k - north] - b) +
          abs(b - heights[k + side + east]) +
          abs(c - heights[k + south + 1]),
        abs(b - c) +
          abs(heights[k + east] - d) +
          abs(heights[k - north + 1] - a) +
          abs(a - heights[k + side - west]) +
          abs(d - heights[k + south]),
      );
    }
  // The middles of their sides, between two corners and two of those middles.
  const last = wide - 1,
    at = (i, j) =>
      out[(j < 0 ? -j : j > last ? 2 * last - j : j) * wide + (i < 0 ? -i : i > last ? 2 * last - i : i)]; // prettier-ignore
  for (let j = 0; j < wide; j++) {
    const inside = j > 2 && j < wide - 3;
    for (let i = 1 - (j % 2); i < wide; i += 2) {
      const k = j * wide + i;
      if (!inside || i < 3 || i > wide - 4) {
        out[k] = blend(
          at(i - 3, j),
          at(i - 1, j),
          at(i + 1, j),
          at(i + 3, j),
          at(i, j - 3),
          at(i, j - 1),
          at(i, j + 1),
          at(i, j + 3),
          abs(at(i - 1, j) - at(i + 1, j)),
          abs(at(i, j - 1) - at(i, j + 1)),
        );
        continue;
      }
      const up = k - wide,
        down = k + wide,
        a = out[k - 1],
        b = out[k + 1],
        c = out[up],
        d = out[down];
      out[k] = blend(
        out[k - 3],
        a,
        b,
        out[k + 3],
        out[up - 2 * wide],
        c,
        d,
        out[down + 2 * wide],
        abs(a - b) +
          abs(out[up - wide - 1] - out[up - wide + 1]) / 2 +
          abs(out[down + wide - 1] - out[down + wide + 1]) / 2,
        abs(c - d) +
          abs(out[up - 2] - out[down - 2]) / 2 +
          abs(out[up + 2] - out[down + 2]) / 2,
      );
    }
  }
  return out;
}
