// How much ground the mapped runs cover, for resorts that do not report it. This
// is an estimate, and the map says so: runs have no mapped width, and bowls or
// woods between them are not counted.
import { contains } from "./geometry.js";

/** A usual width for a run without one, in meters. */
export const RUN_WIDTH = 40;
/** The side of a square in the count, in meters. */
const CELL = 10;
const ACRE = 4046.86;

const sideOf = (radius) => Math.ceil((2 * radius) / CELL);
/** Visit every square whose middle is in a trail, as one number each. */
function squares({ path, area, width_m = RUN_WIDTH }, radius, visit) {
  const side = sideOf(radius),
    cell = (v) => (v + radius) / CELL - 0.5,
    middle = (i) => (i + 0.5) * CELL - radius,
    reach = width_m / 2;
  function box(points, margin, test) {
    const xs = points.map((p) => p[0]),
      zs = points.map((p) => p[1]),
      from = (list) => Math.max(0, Math.ceil(cell(Math.min(...list) - margin))),
      to = (list) =>
        Math.min(side - 1, Math.floor(cell(Math.max(...list) + margin)));
    for (let j = from(zs); j <= to(zs); j++)
      for (let i = from(xs); i <= to(xs); i++)
        if (test(middle(i), middle(j))) visit(j * side + i);
  }
  if (area) return box(path, 0, (x, z) => contains([x, z], path));
  // Large maps have millions of squares near a run. Of each row, only the ones
  // around where the run crosses it can lie within its width.
  for (let k = 1; k < path.length; k++) {
    const [a, b] = path[k - 1],
      [c, d] = path[k],
      [u, v] = [c - a, d - b],
      long = u * u + v * v || 1,
      lean = v ? Math.hypot(u, v) * (reach / Math.abs(v)) + CELL : Infinity,
      west = Math.min(a, c) - reach,
      east = Math.max(a, c) + reach,
      last = Math.min(side - 1, Math.floor(cell(Math.max(b, d) + reach)));
    for (
      let j = Math.max(0, Math.ceil(cell(Math.min(b, d) - reach)));
      j <= last;
      j++
    ) {
      const z = middle(j) - b,
        cross = v ? a + (z * u) / v : 0,
        from = Math.max(0, Math.ceil(cell(Math.max(west, cross - lean)))),
        to = Math.min(side - 1, Math.floor(cell(Math.min(east, cross + lean))));
      for (let i = from; i <= to; i++) {
        const x = middle(i) - a,
          t = Math.max(0, Math.min(1, (x * u + z * v) / long));
        if ((x - u * t) ** 2 + (z - v * t) ** 2 <= reach * reach)
          visit(j * side + i);
      }
    }
  }
}

/**
 * The ground under the trails of a pack, in acres. `total` is all of it, and
 * `of` counts the trails that pass a test. Ground that trails share counts once.
 */
export function acreage({ trails, radius }) {
  function of(test) {
    const seen = new Uint8Array(sideOf(radius) ** 2);
    let count = 0;
    for (const trail of trails)
      if (test(trail))
        squares(trail, radius, (k) => {
          count += 1 - seen[k];
          seen[k] = 1;
        });
    return (count * CELL * CELL) / ACRE;
  }
  return { total: of((trail) => !trail.retired), of };
}

/**
 * The same ground in patches, as [acres, ids]: one for each set of trails that
 * share it. The patches under some of them add up to their ground, so a program
 * can count it without the shapes.
 */
export function patches({ trails, radius }) {
  const over = new Map();
  for (const trail of trails)
    if (!trail.retired) {
      const own = new Set();
      squares(trail, radius, (k) => own.add(k));
      for (const k of own) over.set(k, [...(over.get(k) ?? []), trail.id]);
    }
  const sizes = new Map();
  for (const ids of over.values()) {
    const key = JSON.stringify(ids);
    sizes.set(key, (sizes.get(key) ?? 0) + 1);
  }
  return [...sizes].map(([key, count]) => [
    +((count * CELL * CELL) / ACRE).toFixed(3),
    JSON.parse(key),
  ]);
}

/** Two digits are as exact as an estimate gets. */
export const rough = (acres) => acres && Number(acres.toPrecision(2));
