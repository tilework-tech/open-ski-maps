export { contains } from "../../engine/geometry.js";

export const distance = ([a, b], [c, d]) => Math.hypot(a - c, b - d);
export const same = (a, b) => a[0] === b[0] && a[1] === b[1];
export const ring = (path) => path.length > 3 && same(path[0], path.at(-1));

export function nearestOnPath([x, z], path) {
  let best = Infinity;
  for (let i = 0; i < path.length; i++) {
    const [a, b] = path[Math.max(0, i - 1)],
      [c, d] = path[i];
    const dx = c - a,
      dz = d - b,
      t = Math.max(
        0,
        Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1)),
      );
    best = Math.min(best, Math.hypot(x - a - dx * t, z - b - dz * t));
  }
  return best;
}
export const centroid = (path) => {
  const points = ring(path) ? path.slice(0, -1) : path;
  return [0, 1].map((i) =>
    Math.round(points.reduce((sum, p) => sum + p[i], 0) / points.length),
  );
};
/** Drop vertices that move a line by less than `tolerance` meters. */
export function simplify(path, tolerance) {
  if (path.length < 3) return path;
  const keep = new Set([0, path.length - 1]),
    stack = [[0, path.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let far = tolerance,
      at = -1;
    for (let i = a + 1; i < b; i++) {
      const d = nearestOnPath(path[i], [path[a], path[b]]);
      if (d > far) [far, at] = [d, i];
    }
    if (at < 0) continue;
    keep.add(at);
    stack.push([a, at], [at, b]);
  }
  return path.filter((_, i) => keep.has(i));
}
/**
 * Clip to the square of half-side `r`. Every edge is clipped on its own, so a
 * line that leaves and returns never gains a connector outside the map.
 */
export function clip(points, r) {
  const paths = [];
  let last = null;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    let start = 0,
      end = a && b ? 1 : -1;
    if (end > 0)
      for (const axis of [0, 1]) {
        const delta = b[axis] - a[axis];
        if (!delta) {
          if (Math.abs(a[axis]) > r) end = -1;
          continue;
        }
        const u = (-r - a[axis]) / delta,
          v = (r - a[axis]) / delta;
        start = Math.max(start, Math.min(u, v));
        end = Math.min(end, Math.max(u, v));
      }
    if (start >= end) {
      last = null;
      continue;
    }
    const point = (t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
    const u = point(start),
      v = point(end);
    if (same(u, v)) continue;
    if (!last || !same(last.at(-1), u)) paths.push((last = [u]));
    last.push(v);
  }
  return paths;
}
/** Join multipolygon member ways into closed rings. Open leftovers are dropped. */
export function rings(parts) {
  const open = parts.filter((p) => p.length > 1).map((p) => [...p]),
    out = [];
  while (open.length) {
    const path = open.pop();
    while (!ring(path)) {
      const i = open.findIndex(
        (q) => same(q[0], path.at(-1)) || same(q.at(-1), path.at(-1)),
      );
      if (i < 0) break;
      const [q] = open.splice(i, 1);
      if (!same(q[0], path.at(-1))) q.reverse();
      path.push(...q.slice(1));
    }
    if (ring(path)) out.push(path);
  }
  return out;
}
