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

/**
 * How many of the marked texels are in the square around each one. `marked` has a
 * 1 or a 0 for each. This runs over millions of texels while a map opens, so the
 * second pass goes along the rows too, and adds four bytes at once if it can. No
 * sum is more than a byte holds, so none reaches into its neighbor.
 */
function neighbors(n, reach, marked) {
  const rows = new Uint8Array(n * n),
    out = new Uint8Array(n * n);
  for (let start = 0; start < n * n; start += n) {
    let sum = 0;
    for (let j = 0; j < reach; j++) sum += marked[start + j];
    for (let j = 0; j < n; j++) {
      if (j + reach < n) sum += marked[start + j + reach];
      if (j > reach) sum -= marked[start + j - reach - 1];
      rows[start + j] = sum;
    }
  }
  const Lanes = n % 4 ? Uint8Array : Uint32Array,
    [from, to] = [rows, out].map((a) => new Lanes(a.buffer)),
    wide = from.length / n,
    sums = new Lanes(wide);
  for (let z = -reach; z < n; z++) {
    const enters = (z + reach) * wide,
      leaves = (z - reach - 1) * wide;
    if (z + reach < n)
      for (let x = 0; x < wide; x++) sums[x] += from[enters + x];
    if (z > reach) for (let x = 0; x < wide; x++) sums[x] -= from[leaves + x];
    if (z >= 0) to.set(sums, z * wide);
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
    marked = new Uint8Array(n * n),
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
    for (let k = 0; k < marked.length; k++) marked[k] = canopy[k] ? 1 : 0;
    const reach = texels(REACH),
      near = neighbors(n, reach, marked),
      span = (i) => Math.min(n - 1, i + reach) - Math.max(0, i - reach) + 1;
    for (let z = 0, k = 0; z < n; z++)
      for (let x = 0; x < n; x++, k++)
        if (canopy[k])
          out[k] = near[k] >= CLOSED * span(z) * span(x) ? DENSE : GLADED;
  }
  for (let k = 0; k < marked.length; k++) marked[k] = out[k] === DENSE ? 1 : 0;
  const closed = neighbors(n, texels(EDGE), marked);
  for (let k = 0; k < out.length; k++)
    if (out[k] === GLADED && canopy[k] === TALL && closed[k]) out[k] = DENSE;
  return out;
}
