// Cross the same reaches that the water pass draws. A raw line can continue
// underground, under a groomed run or across a lake.
import { BED, BUNDLE, PIECE } from "./channels.js";
import { contains } from "./geometry.js";

/** Index short reaches, including both banks of rivers drawn as outlines. */
function waterways(pack, { pieces, sets, texels }) {
  const grid = new Map(),
    cell = (v) => Math.floor(v / 96),
    key = (x, z) => x + 65536 * z;
  function insert(x, z, u, v, a, b, ring) {
    const edge = { x, z, dx: u - x, dz: v - z, a, b, ring };
    for (let i = cell(Math.min(x, u)); i <= cell(Math.max(x, u)); i++)
      for (let j = cell(Math.min(z, v)); j <= cell(Math.max(z, v)); j++) {
        const k = key(i, j);
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(edge);
      }
  }
  for (const { first, bundles } of sets.streams)
    for (let n = first * BUNDLE; n < (first + bundles) * BUNDLE; n++) {
      const k = n * texels * 4;
      if (pieces[k + 6] !== PIECE.stream) continue;
      insert(
        pieces[k] / 2,
        pieces[k + 1] / 2,
        pieces[k + 2] / 2,
        pieces[k + 3] / 2,
        texels === 3 ? pieces[k + 8] / BED.width : 3.05,
        texels === 3 ? pieces[k + 9] / BED.width : 3.05,
      );
    }
  for (const { lake, kind, path, underground } of pack.water)
    if (lake && kind === "river" && !underground)
      path.forEach(([x, z], i) => insert(x, z, ...path.at(i - 1), 0, 0, path));
  return (x, z, u, v, visit) => {
    for (let i = cell(Math.min(x, u)); i <= cell(Math.max(x, u)); i++)
      for (let j = cell(Math.min(z, v)); j <= cell(Math.max(z, v)); j++) {
        const list = grid.get(key(i, j));
        if (list) for (const edge of list) visit(edge);
      }
  };
}

/** A span is centered at (x,z), with a unit vector along the road or run. */
export function crossings(pack, water) {
  const near = waterways(pack, water),
    out = [];
  function add(span) {
    // Branches of a stream can cross the same route only meters apart.
    // Combine their intervals before comparing neighboring routes.
    for (let i = out.length - 1; i >= 0; i--) {
      const b = out[i];
      if (
        b.path !== span.path ||
        Math.abs(b.at - span.at) > (b.length + span.length) / 2
      )
        continue;
      const lo = Math.min(b.at - b.length / 2, span.at - span.length / 2);
      const hi = Math.max(b.at + b.length / 2, span.at + span.length / 2);
      const shift = (lo + hi) / 2 - span.at;
      span.x += shift * span.dx;
      span.z += shift * span.dz;
      span.at += shift;
      span.length = hi - lo;
      out.splice(i, 1);
    }
    // Two pieces often end on the same bank. Keep the wider crossing.
    const old = out.find(
      (b) =>
        Math.abs(b.x - span.x) < 10 &&
        Math.abs(b.z - span.z) < 10 &&
        Math.hypot(b.x - span.x, b.z - span.z) < (span.ski ? 9 : 7) &&
        Math.abs(b.dx * span.dx + b.dz * span.dz) > 0.7,
    );
    if (!old) out.push(span);
    else if (old.ski === span.ski && old.length < span.length)
      Object.assign(old, span);
  }
  function along({ path, area }, ski) {
    if (area) return;
    const banks = new Map();
    let start = 0;
    for (let i = 1; i < path.length; i++) {
      const [x, z] = path[i - 1],
        [u, v] = path[i],
        d = Math.hypot(u - x, v - z);
      if (!d) continue;
      const dx = (u - x) / d,
        dz = (v - z) / d;
      near(x, z, u, v, (edge) => {
        const cross = dx * edge.dz - dz * edge.dx;
        if (!cross) return;
        const at = ((edge.x - x) * edge.dz - (edge.z - z) * edge.dx) / cross;
        if (at < -1e-6 || at > d + 1e-6) return;
        const t = ((edge.x - x) * dz - (edge.z - z) * dx) / cross;
        if (t < 0 || t > 1) return;
        const point = { path, x: x + dx * at, z: z + dz * at, at: start + at };
        if (edge.ring) {
          if (!banks.has(edge.ring)) banks.set(edge.ring, []);
          banks.get(edge.ring).push(point);
          return;
        }
        const sine = Math.abs(cross) / Math.hypot(edge.dx, edge.dz);
        const half = edge.a + (edge.b - edge.a) * t;
        add({
          ...point,
          dx,
          dz,
          length: Math.max(12, (2 * half) / Math.max(0.3, sine) + 7),
          ski,
        });
      });
      start += d;
    }
    // Pair banks along the route, even if a bend falls between them.
    for (const [ring, hits] of banks) {
      hits.sort((a, b) => a.at - b.at);
      for (let i = 1; i < hits.length; i++) {
        const a = hits[i - 1],
          b = hits[i],
          d = Math.hypot(a.x - b.x, a.z - b.z);
        if (d < 1 || d > 80) continue;
        const x = (a.x + b.x) / 2,
          z = (a.z + b.z) / 2;
        if (contains([x, z], ring))
          add({
            x,
            z,
            path,
            dx: (b.x - a.x) / d,
            dz: (b.z - a.z) / d,
            length: d + 6,
            at: (a.at + b.at) / 2,
            ski,
          });
      }
    }
  }
  for (const road of pack.roads) along(road, false);
  for (const trail of pack.trails) along(trail, true);
  return out;
}

// A deck follows the grade between the two banks, never the dip of the
// stream bed. The same heights serve the model, skiers and their trail ink.
export function deckSurface(spans, ground, points) {
  const cells = new Map(),
    cell = (x) => Math.floor(x / 48),
    key = (x, z) => x + 65536 * z;
  for (const b of spans) {
    const { x, z, dx, dz, length } = b,
      h = length / 2;
    // Four bays clear convex ground as well as a hollow channel. Share
    // one cross slope so the rail on the uphill side stays above the bank.
    const at = (along, side = 0) =>
      ground(x + dx * along - dz * side, z + dz * along + dx * side);
    b.tilt = (at(-h, 5) - at(-h, -5) + at(h, 5) - at(h, -5)) / 20;
    const low = at(-h),
      high = at(h);
    b.grade = Array.from({ length: 5 }, (_, i) =>
      Math.max(at(((i - 2) * h) / 2), low + ((high - low) * i) / 4),
    );
    for (let i = 0; i < 4; i++) {
      for (let j = 1; j < 5; j++) {
        const t = j / 5,
          level = b.grade[i] * (1 - t) + b.grade[i + 1] * t;
        const lift = at(((i + t - 2) * h) / 2) - level;
        if (lift > 0) {
          if (i === 0) b.grade[1] += lift / t;
          else if (i === 3) b.grade[3] += lift / (1 - t);
          else {
            b.grade[i] += lift;
            b.grade[i + 1] += lift;
          }
        }
      }
    }
    if (!b.ski) continue;
    for (let i = cell(x - h - 6); i <= cell(x + h + 6); i++)
      for (let j = cell(z - h - 6); j <= cell(z + h + 6); j++) {
        const k = key(i, j);
        if (!cells.has(k)) cells.set(k, []);
        cells.get(k).push(b);
      }
  }
  if (!cells.size) return ground;
  function deck(x, z, y) {
    const here = cells.get(key(cell(x), cell(z)));
    if (here)
      for (const b of here) {
        const u = x - b.x,
          v = z - b.z,
          t = 0.5 + (u * b.dx + v * b.dz) / b.length;
        const side = v * b.dx - u * b.dz;
        if (t >= 0 && t <= 1 && Math.abs(side) < 5.6) {
          const i = Math.min(3, Math.floor(t * 4)),
            f = t * 4 - i;
          return Math.max(
            y,
            b.grade[i] * (1 - f) + b.grade[i + 1] * f + side * b.tilt + 0.21,
          );
        }
      }
    return y;
  }
  for (let k = 0; k < points.length; k += 8)
    points[k + 1] = deck(points[k], points[k + 2], points[k + 1]);
  return (x, z) => deck(x, z, ground(x, z));
}

// Span length runs from 0 to 1. Heights and widths are in meters.
// The dark stringers sit just below the plowed or snow-packed deck.
export function spanModel(ski, box) {
  const half = ski ? 5.6 : 4.55,
    bays = 4;
  const wood = 0x995537,
    dark = 0x502e32,
    stone = 0x746979,
    cap = 0xffffff;
  for (let i = 0; i < bays; i++) {
    const middle = (i + 0.5) / bays;
    box(middle, -0.24, 0, 1 / bays, 0.65, 2 * half, dark);
    box(middle, 0.14, 0, 1 / bays, 0.14, 2 * half, ski ? 0xfeffff : 0);
    for (const sign of [-1, 1]) {
      const side = sign * half;
      box(middle, -0.31, side, 1 / bays, 0.48, 0.48, wood);
      box(middle, -0.63, side, 1 / bays, 0.17, 0.54, dark);
      box(middle, 0.28, side, 1 / bays, 0.36, 0.47, ski ? wood : stone);
      box(middle, 0.74, side, 1 / bays, 0.16, 0.19, dark);
      box(middle, 1.2, side, 1 / bays, 0.23, 0.32, wood);
      box(middle, 1.37, side, 1 / bays, 0.14, 0.4, cap);
    }
  }
  for (const sign of [-1, 1]) {
    const side = sign * half;
    for (let i = 0; i <= bays; i++) {
      const t = i / bays;
      box(t, 0.49, side, 0.018, 1.93, 0.58, wood);
      box(t, 1.44, side, 0.024, 0.16, 0.62, dark);
      box(t, 1.57, side, 0.028, 0.15, 0.67, cap);
      if (ski && i < bays)
        box(
          (i + 0.5) / bays,
          0.86,
          side,
          1 / bays,
          0.12,
          0.16,
          wood,
          0.54 * (i % 2 ? 1 : -1),
        );
    }
    const end = sign < 0 ? 0.035 : 0.965;
    box(end, -1.7, 0, 0.105, 3.2, 2 * half + 0.8, stone);
    for (const s of [-1, 1]) {
      const z = s * half;
      box(end, 0.07, z, 0.084, 1.67, 0.92, stone);
      box(end, 0.88, z, 0.09, 0.15, 1.06, dark);
      box(end, 1.01, z, 0.094, 0.16, 1.13, cap);
      box(end - sign * 0.088, -1.06, z, 0.15, 0.29, 0.34, wood, -sign * 1.33);
    }
  }
}
