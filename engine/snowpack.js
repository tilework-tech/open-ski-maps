// How much rock shows for the snow that lies on a mountain, and where runs hold
// snow on steep ground. Depths come from reports. The slopes are a look and not
// a measurement, so no panel and no card may repeat them as numbers.
import { clamp } from "./pack.js";

/** Where rock shows without a report, in degrees. */
export const USUAL = 36.5;
// A bare mountain shows rock from here, and no snow hides what is steeper than
// the second. Measured faces lose most of their snow between 50 and 60 degrees.
const BAREST = 28,
  FULLEST = 50;
/** The depth that looks as usual, in inches. */
const TYPICAL = 40;
// Snow first has to fill the ground between the rocks, which takes about a
// meter. So the first inches change little, and those beyond 100 as well.
const FILL = TYPICAL * Math.cbrt((FULLEST - USUAL) / (USUAL - BAREST));
/** Snow grows deeper by this much on every meter up, in inches. */
const GRADIENT = 0.06,
  /** But the top never has more than this many times the depth of the foot. */
  STEEPEST = 1.6;
/** New snow sticks to rock, for up to this many degrees. */
const STICKS = 5;
// Skiers pack the snow of an open run, which then holds on slopes that much
// steeper, but never beyond the second.
const PACKED = 11.5,
  SKIED = 51;
/** What machines built up and hold with a winch stays on up to this slope. */
export const COMBED = 56;

const known = (n) => Number.isFinite(n) && n >= 0;
const bareFrom = (inches) =>
  BAREST + ((FULLEST - BAREST) * inches ** 3) / (inches ** 3 + FILL ** 3);

/** Depths at the foot and at the top, in inches, or null. */
function depths({ base_in: one, baseMax_in: two } = {}, vertical) {
  const more = GRADIENT * Math.max(0, vertical);
  if (known(one) && known(two)) return [Math.min(one, two), Math.max(one, two)];
  if (known(one)) return [one, Math.min(one + more, one * STEEPEST)];
  if (known(two)) return [Math.max(two - more, two / STEEPEST), two];
  return null;
}

/**
 * The slope in degrees from which rock shows, at the foot of the resort and at
 * its top: `off` the runs, and on `open` ones. `snow` is what the resort
 * reported, and `fresh` what fell in 24 hours by the weather, in inches.
 */
export function bareSlopes({ snow, fresh, vertical }) {
  const deep = depths(snow ?? {}, vertical),
    off = {},
    open = {};
  for (const [i, end] of ["base", "summit"].entries()) {
    const reported = snow?.new24h_in,
      fell = known(reported) ? reported : known(fresh?.[end]) ? fresh[end] : 0,
      settled = deep ? bareFrom(deep[i]) : USUAL;
    off[end] = Math.min(FULLEST, settled + STICKS * (1 - Math.exp(-fell / 10)));
    open[end] = Math.min(SKIED, off[end] + PACKED);
  }
  return { off, open };
}

/**
 * The same for the ground shader: how far from the usual slope rock shows, and
 * the square of the gentlest slope with any, also where there is a cliff.
 */
export function bareUniforms({ off, open }) {
  const least = Math.min(off.base, off.summit) - 8;
  return {
    from: [off.base, open.base, off.summit, open.summit].map((d) => d - USUAL),
    least: Math.tan((least * Math.PI) / 180) ** 2,
  };
}

// How well a place holds snow, in two bits for each cell of the elevation grid.
const CLOSED = 1,
  OPEN = 2,
  GROOMED = 3;
/** Runs without a width are about this wide, in meters. */
const WIDTH = 32,
  /** A pack cannot ask for more, which would keep the browser busy. */
  WIDEST = 200;
/** Ground that rises less than 0.4 per meter never shows rock. This is its square. */
const GENTLE = 0.4 ** 2;

/**
 * How well each run holds snow on a day, in the order of the pack. Corduroy on
 * the whole of a run lies there also while it is closed. One that nobody reported on, or that waits to
 * open, holds as much as an open one, because nobody said that it lacks snow. So
 * does one that closed for the night.
 */
export const runHolds = ({ trails, ops }, previous) =>
  Uint8Array.from(trails, (f) => {
    if (f.retired) return 0;
    if (ops.groomed(f, previous)) return GROOMED;
    const shut =
      ops.closed(f, previous) &&
      ops.reported(f, previous) &&
      !ops.state(f, previous) &&
      !ops.resting(f, previous);
    return shut || f.outOfService ? CLOSED : OPEN;
  });

/**
 * Writes `holds` into the two high bits of `pixels`, which are those of the
 * relief inside `part`: its first column and row, its width and its height.
 * Returns the part where runs cross ground so steep that it matters, or null.
 */
export function markRuns(
  pixels,
  pack,
  holds,
  part = [0, 0, pack.size, pack.size],
) {
  const { trails, size, spacing, dem, demScale } = pack,
    [west, north, wide, high] = part,
    middle = (size - 1) / 2,
    /** The square of how much the ground rises between two places. */
    rise = (a, b) => (((dem[a] - dem[b]) * demScale) / (2 * spacing)) ** 2;
  let [left, top, right, bottom] = [size, size, -1, -1];
  for (let k = 0; k < pixels.length; k++) pixels[k] &= 0x3fff;
  const mark = (i, j, hold) => {
    const at = (j - north) * wide + i - west,
      k = j * size + i;
    if (pixels[at] >> 14 < hold)
      pixels[at] = (pixels[at] & 0x3fff) | (hold << 14);
    if (
      (i >= left && i <= right && j >= top && j <= bottom) ||
      !(rise(k - 1, k + 1) + rise(k - size, k + size) > GENTLE)
    )
      return;
    left = Math.min(left, i);
    top = Math.min(top, j);
    right = Math.max(right, i);
    bottom = Math.max(bottom, j);
  };
  /** The cells of a column or a row from one place to another. */
  const span = (from, to, first, count) => [
    Math.max(first, Math.ceil(from / spacing + middle)),
    Math.min(first + count - 1, Math.floor(to / spacing + middle)),
  ];
  for (const [n, { path, area, glade, width_m }] of trails.entries()) {
    const hold = holds[n];
    if (!hold) continue;
    const reach = Math.min(WIDEST, width_m ?? (glade ? 68 : WIDTH)) / 2;
    // The path of an area is its outline.
    for (let k = 1; !area && k < path.length; k++) {
      const [[a, b], [c, d]] = [path[k - 1], path[k]],
        [u, v] = [c - a, d - b],
        long = u * u + v * v || 1,
        columns = [Math.min(a, c) - reach, Math.max(a, c) + reach],
        rows = [Math.min(b, d) - reach, Math.max(b, d) + reach],
        [i0, i1] = span(...columns, west, wide),
        [j0, j1] = span(...rows, north, high);
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const x = (i - middle) * spacing - a,
            z = (j - middle) * spacing - b,
            t = clamp((x * u + z * v) / long);
          if ((x - t * u) ** 2 + (z - t * v) ** 2 <= reach * reach)
            mark(i, j, hold);
        }
    }
    if (!area) continue;
    const zs = path.map((p) => p[1]),
      [from, to] = span(Math.min(...zs), Math.max(...zs), north, high);
    for (let j = from; j <= to; j++) {
      // Where this row enters the outline and where it leaves it.
      const z = (j - middle) * spacing,
        cuts = path
          .flatMap(([a, b], k) => {
            const [c, d] = path.at(k - 1);
            return b > z !== d > z ? [a + ((c - a) * (z - b)) / (d - b)] : [];
          })
          .sort((a, b) => a - b);
      for (let k = 0; k < cuts.length; k += 2) {
        const [i0, i1] = span(cuts[k], cuts[k + 1], west, wide);
        for (let i = i0; i <= i1; i++) mark(i, j, hold);
      }
    }
  }
  return right < 0 ? null : [left, top, right - left + 1, bottom - top + 1];
}

/**
 * What the map keeps of the relief to mark runs again when a report changes
 * them: only the part where they cross steep ground.
 */
export function steepRuns(relief, pack) {
  const holds = runHolds(pack, false),
    part = markRuns(relief, pack, holds);
  if (!part) return { holds, part, pixels: null };
  const [left, top, wide, high] = part,
    pixels = new Uint16Array(wide * high);
  for (let j = 0; j < high; j++) {
    const from = (top + j) * pack.size + left;
    pixels.set(relief.subarray(from, from + wide), j * wide);
  }
  return { holds, part, pixels };
}
