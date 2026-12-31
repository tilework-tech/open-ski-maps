// How closely trees stand, the same for every part of the map that shows them:
// the planted forest, the shade of the ground and the Tree density layer.
const GLADED = 1,
  DENSE = 2;
// Woods this tall belong to the closed stand beside them. See canopy.bin.
const TALL = 2;

// Canopy height says where trees are, but not how close. Without measured cover,
// woods count as dense when hardly any gap lies within this many meters.
const REACH = 12,
  CLOSED = 0.95;
// Both measures average over a few meters, so closed woods look spaced along
// every run. This many meters of tall trees beside closed woods belong to them.
const EDGE = 8;

/** How many texels `counts` in the square around each one. */
function neighbors(n, reach, counts) {
  const rows = new Uint8Array(n * n),
    out = new Uint8Array(n * n);
  // One pass along the rows, and one down the columns of its sums.
  for (const [from, to, step, line] of [
    [counts, rows, 1, n],
    [(k) => rows[k], out, n, 1],
  ])
    for (let i = 0; i < n; i++) {
      const start = i * line;
      let sum = 0;
      for (let j = 0; j < reach; j++) sum += from(start + j * step);
      for (let j = 0; j < n; j++) {
        if (j + reach < n) sum += from(start + (j + reach) * step);
        if (j > reach) sum -= from(start + (j - reach - 1) * step);
        to[start + j * step] = sum;
      }
    }
  return out;
}

/**
 * The class of every canopy texel. Nothing ever grows where the canopy is open.
 * Tree classes of the navigation grid are the share of ground under trees, which
 * tells tall and spaced woods from closed ones.
 */
export function woods({ canopy, navigation, radius, size, mountain }) {
  const n = mountain.terrain.canopy.size,
    out = new Uint8Array(n * n),
    // The sums of a square fit in a byte up to 7 texels to each side.
    texels = (meters) =>
      Math.min(7, Math.max(1, Math.round((meters * n) / (2 * radius))));
  if (navigation) {
    const cell = Uint16Array.from({ length: n }, (_, i) =>
      Math.round(((i + 0.5) / n) * (size - 1)),
    );
    for (let z = 0, k = 0; z < n; z++) {
      const row = cell[z] * size;
      for (let x = 0; x < n; x++, k++)
        if (canopy[k]) out[k] = navigation.trees[row + cell[x]];
    }
  } else {
    const reach = texels(REACH),
      near = neighbors(n, reach, (k) => +(canopy[k] > 0)),
      span = (i) => Math.min(n - 1, i + reach) - Math.max(0, i - reach) + 1;
    for (let z = 0, k = 0; z < n; z++)
      for (let x = 0; x < n; x++, k++)
        if (canopy[k])
          out[k] = near[k] >= CLOSED * span(z) * span(x) ? DENSE : GLADED;
  }
  const closed = neighbors(n, texels(EDGE), (k) => +(out[k] === DENSE));
  for (let k = 0; k < out.length; k++)
    if (out[k] === GLADED && canopy[k] === TALL && closed[k]) out[k] = DENSE;
  return out;
}
