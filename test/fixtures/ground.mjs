// Reads the drawn ground back from its tiles, the way the graphics card does.
import { groundTiles } from "../../engine/ground.js";

/**
 * The triangles of one kind of ground. Each has three corners [x, y, z], and after
 * those x and z of the normal there.
 */
export function* corners({ tiles, spacing, rise }) {
  for (const { index, attributes } of groundTiles(tiles)) {
    const { spot, corner, tilt } = attributes,
      place = (at) => {
        const packed = spot.getY(at);
        return [
          (corner.getX(0) + (packed % 256)) * spacing,
          spot.getX(at) * rise[0] + rise[1],
          (corner.getY(0) + Math.floor(packed / 256)) * spacing,
          tilt.getX(at),
          tilt.getY(at),
        ];
      };
    for (let t = 0; t < index.count; t += 3)
      yield [0, 1, 2].map((k) => place(index.getX(t + k)));
  }
}
/** Finds the triangle over a place, and blends its corners there. */
function finder(ground, cell = 100) {
  const cells = new Map(),
    row = (v) => Math.floor(v / cell),
    key = (i, j) => i * 1e5 + j;
  for (const triangle of corners(ground)) {
    const [xs, zs] = [0, 2].map((k) => triangle.map((p) => p[k]));
    for (let i = row(Math.min(...xs)); i <= row(Math.max(...xs)); i++)
      for (let j = row(Math.min(...zs)); j <= row(Math.max(...zs)); j++) {
        if (!cells.has(key(i, j))) cells.set(key(i, j), []);
        cells.get(key(i, j)).push(triangle);
      }
  }
  return (x, z) => {
    for (const [a, b, c] of cells.get(key(row(x), row(z))) ?? []) {
      const all = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]),
        v = ((x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (z - a[2])) / all,
        w = ((b[0] - a[0]) * (z - a[2]) - (x - a[0]) * (b[2] - a[2])) / all;
      if (v > -1e-9 && w > -1e-9 && v + w < 1 + 1e-9)
        return a.map((value, k) => value + (b[k] - value) * v + (c[k] - value) * w); // prettier-ignore
    }
    return null;
  };
}
/** The height of the drawn ground at a place, or -Infinity where there is none. */
export function surfaceOf(ground) {
  const find = finder(ground);
  return (x, z) => find(x, z)?.[1] ?? -Infinity;
}
/** The x and z of the normal there. */
export function leaning(ground) {
  const find = finder(ground);
  return (x, z) => find(x, z).slice(3);
}
