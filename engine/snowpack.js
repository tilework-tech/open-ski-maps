// How much rock shows for the snow that lies on a mountain, and where runs hold
// snow on steep ground. Depths come from reports. The slopes are a look and not
// a measurement, so no panel and no card may repeat them as numbers.
import { clamp } from "./pack.js";
import { contains } from "./geometry.js";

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
const WIDTH = 32;
/** Ground gentler than this never shows rock. It rises this much per meter. */
const GENTLE = 0.4;

/** How well each run holds snow on a day, in the order of the pack. */
export const runHolds = ({ trails, ops }, previous) =>
  Uint8Array.from(trails, (f) =>
    f.retired
      ? 0
      : ops.closed(f, previous)
        ? CLOSED
        : ops.groomedPath(f, previous)
          ? GROOMED
          : OPEN,
  );

/**
 * Writes `holds` into the two high bits of `relief`. Returns whether any run
 * crosses ground so steep that it matters.
 */
export function markRuns(relief, pack, holds) {
  const { trails, size, spacing, dem, demScale } = pack,
    middle = (size - 1) / 2,
    rise = (a, b) => ((dem[a] - dem[b]) * demScale) / (2 * spacing);
  for (let k = 0; k < relief.length; k++) relief[k] &= 0x3fff;
  let steep = false;
  const mark = (i, j, hold) => {
    const k = j * size + i;
    if (relief[k] >> 14 < hold) relief[k] = (relief[k] & 0x3fff) | (hold << 14);
    steep ||= Math.hypot(rise(k - 1, k + 1), rise(k - size, k + size)) > GENTLE;
  };
  const span = (low, high) => [
    Math.max(0, Math.ceil(low / spacing + middle)),
    Math.min(size - 1, Math.floor(high / spacing + middle)),
  ];
  for (const [n, { path, area, glade, width_m }] of trails.entries()) {
    const hold = holds[n];
    if (!hold) continue;
    const reach = (width_m ?? (glade ? 68 : WIDTH)) / 2;
    for (let k = 1; k < path.length; k++) {
      const [a, b] = path[k - 1],
        u = path[k][0] - a,
        v = path[k][1] - b,
        long = u * u + v * v || 1,
        [left, right] = span(
          Math.min(a, a + u) - reach,
          Math.max(a, a + u) + reach,
        ),
        [top, bottom] = span(
          Math.min(b, b + v) - reach,
          Math.max(b, b + v) + reach,
        );
      for (let j = top; j <= bottom; j++)
        for (let i = left; i <= right; i++) {
          const x = (i - middle) * spacing - a,
            z = (j - middle) * spacing - b,
            t = clamp((x * u + z * v) / long);
          if ((x - t * u) ** 2 + (z - t * v) ** 2 <= reach * reach)
            mark(i, j, hold);
        }
    }
    if (!area) continue;
    const xs = path.map((p) => p[0]),
      zs = path.map((p) => p[1]),
      [left, right] = span(Math.min(...xs), Math.max(...xs)),
      [top, bottom] = span(Math.min(...zs), Math.max(...zs));
    for (let j = top; j <= bottom; j++)
      for (let i = left; i <= right; i++)
        if (contains([(i - middle) * spacing, (j - middle) * spacing], path))
          mark(i, j, hold);
  }
  return steep;
}
