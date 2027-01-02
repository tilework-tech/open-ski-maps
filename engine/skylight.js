// How much light ground in the shade gets, from the sky and from sunlit snow
// around it. Both follow from the shape of the mountain alone, so the terrain
// worker works them out once and the ground shader reads a small texture.
import { EXAGGERATION } from "./pack.js";

/** Places along a side, at most. A bowl is far larger than one of them. */
const SIDE = 241;
/**
 * The part of the light that snow, woods and bare rock send back. Snow sends
 * back most of it, so bowls are bright inside and wooded valleys are not.
 */
const SNOW = 0.85,
  WOODS = 0.12,
  ROCK = 0.4;
/** Ground that rises as much as it is wide is mostly rock. This is its square. */
const BARE = EXAGGERATION ** 2;

// Directions that lead from one place of a grid exactly to another, with the
// part of the full turn that each stands for.
const TURNS = [
  [1, 0],
  [2, 1],
  [1, 1],
  [1, 2],
].flatMap(([a, b]) => [
  [a, b],
  [-b, a],
  [-a, -b],
  [b, -a],
]);
const DIRECTIONS = TURNS.map(([a, b]) => {
  const long = Math.hypot(a, b),
    angle = (p, q) => Math.atan2(q, p),
    here = angle(a, b),
    apart = TURNS.map(([p, q]) => angle(p, q) - here)
      .map((d) => d - 2 * Math.PI * Math.round(d / (2 * Math.PI)))
      .filter((d) => d),
    after = Math.min(...apart.filter((d) => d > 0)),
    before = Math.max(...apart.filter((d) => d < 0));
  return { a, b, x: a / long, z: b / long, long, part: (after - before) / 4 / Math.PI }; // prettier-ignore
});

/** Close to the angle of a place that lies `up` above and `across` from here. */
const angle = (up, across) => {
  const steep = up > across,
    t = steep ? across / up : up / across,
    turn = t / (1 + 0.28 * t * t);
  return steep ? Math.PI / 2 - turn : turn;
};
/** A horizon this little above the slope of a place hides under 0.1% of its sky. */
const SLIGHT = 0.03;

/** The mean height of the cells around each place of a coarser grid. */
function level({ dem, demScale, size, spacing }, every) {
  const side = Math.floor((size - 1) / every) + 1,
    reach = every >> 1,
    unit = (demScale * EXAGGERATION) / (spacing * every),
    out = new Float32Array(side * side);
  for (let j = 0, at = 0; j < side; j++) {
    const north = Math.max(0, j * every - reach),
      south = Math.min(size - 1, j * every + reach);
    for (let i = 0; i < side; i++, at++) {
      const west = Math.max(0, i * every - reach),
        east = Math.min(size - 1, i * every + reach);
      let sum = 0;
      for (let b = north; b <= south; b++)
        for (let k = b * size + west, end = b * size + east; k <= end; k++)
          sum += dem[k];
      out[at] = (sum * unit) / ((south - north + 1) * (east - west + 1));
    }
  }
  return { side, heights: out };
}

/**
 * Four bytes for each place of a grid of `size` by `size`, `step` meters apart,
 * all as parts of the light on open flat ground. The first is the light of the
 * sky. The others are a vector, with 128 for 0 in the last two: its product with
 * the direction toward the sun, height first and then east and south, is what the
 * ground around sends here of its light. So one texture fits every time of day.
 *
 * Each direction is a walk over the whole grid that keeps the outline of the
 * ground behind it, which finds every horizon in one pass. See Timonen and
 * Westerholm, "Scalable Height Field Self-Shadowing" (2010). `densities` says
 * how closely trees stand.
 */
export function skylight(pack, densities) {
  const every = Math.max(1, Math.ceil((pack.size - 1) / (SIDE - 1))),
    { side, heights } = level(pack, every),
    count = side * side,
    step = every * pack.spacing,
    // For each place how much it falls to the east and to the south, how upright
    // its normal is, and how much light it sends back.
    places = new Float32Array(4 * count),
    // What the ground around hides of the sky, the same with the light that it
    // sends back, and the vector.
    found = new Float32Array(5 * count),
    wide = Math.sqrt(densities.length),
    perStep = (wide * step) / (2 * pack.radius);
  for (let j = 0, k = 0; j < side; j++) {
    const north = j ? side : 0,
      south = j < side - 1 ? side : 0,
      down = side / (north + south),
      row = wide * Math.min(wide - 1, Math.round(j * perStep));
    for (let i = 0; i < side; i++, k++) {
      const west = i ? 1 : 0,
        east = i < side - 1 ? 1 : 0,
        x = (heights[k - west] - heights[k + east]) / (west + east),
        z = (heights[k - north] - heights[k + south]) * down,
        trees =
          densities[row + Math.min(wide - 1, Math.round(i * perStep))] / 255,
        ground = x * x + z * z > BARE ? ROCK : SNOW;
      places[4 * k] = x;
      places[4 * k + 1] = z;
      places[4 * k + 2] = 1 / Math.sqrt(1 + x * x + z * z);
      places[4 * k + 3] = ground + (WOODS - ground) * trees;
    }
  }
  // The outline of the ground behind a walk: after how many steps each of its
  // corners came, and how high they are.
  const corner = new Int32Array(side),
    tops = new Float64Array(side);
  /** Adds what every place hides from the next ones of a walk from `k`. */
  function walk(k, steps, on, { x, z, long, part }) {
    let kept = 0;
    for (let n = 0; n < steps; n++, k += on) {
      const here = heights[k];
      let far = n,
        high = 0,
        away = 1;
      // Drop what this place hides from all that come later.
      if (kept) {
        far = corner[--kept];
        high = tops[kept] - here;
        away = n - far;
        while (kept) {
          const h = tops[kept - 1] - here,
            d = n - corner[kept - 1];
          if (h * away < high * d) break;
          high = h;
          away = d;
          far = corner[--kept];
        }
        corner[kept] = far;
        tops[kept++] = high + here;
      }
      corner[kept] = n;
      tops[kept++] = here;
      // How steeply the slope of this place climbs that way, and the line to the
      // horizon.
      const even = places[4 * k] * x + places[4 * k + 1] * z;
      if (!n || high <= (even + SLIGHT) * long * away) continue;
      const line = high / (long * away),
        over = line - even,
        square = 1 / (1 + line * line),
        across = 1 + even * line,
        // The sky between the two, each part weighed by how the place faces it.
        hidden =
          part *
          places[4 * k + 2] *
          (line * over * square - even * angle(over, across)),
        // The ground on the way there, which hides the sky, lies on that line.
        back = hidden * places[4 * (k - ((away + 1) >> 1) * on) + 3],
        level = back * Math.sqrt(square);
      found[5 * k] += hidden;
      found[5 * k + 1] += back;
      found[5 * k + 2] += level;
      found[5 * k + 3] += level * line * x;
      found[5 * k + 4] += level * line * z;
    }
  }
  const last = side - 1;
  for (const way of DIRECTIONS) {
    const { a, b } = way;
    // Start where the walk enters the grid: on whole rows, and else on the first
    // columns.
    for (let j = 0; j < side; j++) {
      const down = b > 0 ? last - j : j,
        whole = b > 0 ? j < b : b < 0 && j > last + b,
        from = whole || a >= 0 ? 0 : side + a,
        to = whole || a < 0 ? side : a;
      for (let i = from; i < to; i++) {
        const right = a > 0 ? last - i : i,
          steps = Math.min(
            a ? Math.floor(right / Math.abs(a)) : last,
            b ? Math.floor(down / Math.abs(b)) : last,
          );
        walk(j * side + i, steps + 1, b * side + a, way);
      }
    }
  }
  const data = new Uint8ClampedArray(4 * count);
  for (let k = 0, at = 0; k < count; k++, at += 5) {
    // Ground around that is lit alike passes the light on again and again.
    const all = 255 / (1 - found[at + 1]);
    data[4 * k] = all * (1 - found[at]);
    data[4 * k + 1] = all * found[at + 2];
    data[4 * k + 2] = 128 + all * found[at + 3];
    data[4 * k + 3] = 128 + all * found[at + 4];
  }
  return { data: new Uint8Array(data.buffer), size: side, step };
}
