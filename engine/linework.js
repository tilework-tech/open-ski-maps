// Where the trails and routes of a map lie on its ground, as numbers for the
// graphics card. It has no DOM and no WebGL, so a worker can do it while the page
// starts. snowlines.js paints them.
import { drape, drawnGround } from "./lines.js";

/** Points in a row of their texture. Each takes two texels. */
export const ROW = 512;
/** How far the path and the ground may lie from the line drawn, in meters. */
const WITHIN = 0.4;
/** Lines this close to a building never shine through anything, in meters. */
const GUARD = [110, 60];
/** How far the shade of an area may miss the ground, in display meters. */
const MISS = 2;
/** Meters between two places where a glade can have a tree, and its picture. */
export const STEP = 12;

/** The four quarters of a square. */
const HALVES = [
  [0, 0],
  [0.5, 0],
  [0, 0.5],
  [0.5, 0.5],
];
const smooth = (from, to, v) => {
  const t = Math.max(0, Math.min(1, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
/**
 * The inside of an area as triangles on the drawn ground. `outline` is a closed
 * ring of [x, z]. The triangles are halves of squares `step` wide that start at
 * `origin`, and of four smaller ones where those would miss `ground`. Returns
 * points as x, y and z, and an index.
 */
export function patch(outline, ground, step, origin) {
  const position = [],
    index = [],
    nodes = new Map(); // Corners of whole squares, by column and row.
  /** Whether the ground bends within the two halves of a square. */
  const bent = (i, j) => {
    const x = origin + i * step,
      z = origin + j * step,
      at = (a, b) => ground(x + (a * step) / 2, z + (b * step) / 2),
      [nw, ne, sw, se] = [at(0, 0), at(2, 0), at(0, 2), at(2, 2)];
    return [
      [at(1, 1), ne, sw],
      [at(1, 0), nw, ne],
      [at(0, 1), nw, sw],
      [at(2, 1), ne, se],
      [at(1, 2), sw, se],
    ].some(([y, a, b]) => Math.abs(y - (a + b) / 2) > MISS);
  };
  /** Whether the corners in the north-west and south-east share a side. */
  const falls = (i, j, n) => {
    if (n === 1) return false;
    const x = origin + i * step,
      z = origin + j * step,
      far = n * step,
      y = 2 * ground(x + far / 2, z + far / 2);
    return (
      Math.abs(y - ground(x, z) - ground(x + far, z + far)) <
      Math.abs(y - ground(x + far, z) - ground(x, z + far))
    );
  };
  const add = (x, z) => position.push(x, ground(x, z), z) / 3 - 1;
  const node = (i, j) => {
    const key = 2 * (i * 131072 + j);
    let at = nodes.get(key);
    if (at === undefined)
      nodes.set(key, (at = add(origin + i * step, origin + j * step)));
    return at;
  };
  const size = (ring) => {
    let sum = 0;
    for (let i = 0, k = ring.length - 1; i < ring.length; k = i++)
      sum += ring[k][0] * ring[i][1] - ring[i][0] * ring[k][1];
    return Math.abs(sum / 2);
  };
  /** The part of a ring on one side of a line, where `side` is not negative. */
  const cut = (ring, side) => {
    const out = [];
    for (let i = 0, k = ring.length - 1; i < ring.length; k = i++) {
      const [p, q] = [ring[k], ring[i]],
        [a, b] = [side(p), side(q)];
      if (a >= 0) out.push(p);
      if (a * b < 0) {
        const t = a / (a - b);
        out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    }
    return out;
  };
  /** Cut a ring at its corners into slices, whose sides are straight. */
  const flat = (ring) => {
    if (ring.length < 3 || size(ring) < 1e-3) return;
    const at = [...new Set(ring.map(([x]) => x))].sort((a, b) => a - b);
    for (let i = 1; i < at.length; i++) {
      const [west, east] = [at[i - 1], at[i]],
        sides = [];
      for (let k = 0, m = ring.length - 1; k < ring.length; m = k++) {
        const [p, q] =
          ring[m][0] < ring[k][0] ? [ring[m], ring[k]] : [ring[k], ring[m]];
        if (p[0] > west || q[0] < east || p[0] === q[0]) continue;
        const z = (x) => p[1] + ((q[1] - p[1]) * (x - p[0])) / (q[0] - p[0]);
        sides.push([z(west), z(east)]);
      }
      sides.sort((a, b) => a[0] + a[1] - b[0] - b[1]);
      for (let k = 1; k < sides.length; k += 2) {
        const [[a, b], [c, d]] = [sides[k - 1], sides[k]];
        if (c + d - a - b < 1e-6) continue;
        const from = add(west, a);
        add(east, b);
        add(west, c);
        add(east, d);
        index.push(from, from + 2, from + 1, from + 1, from + 2, from + 3);
      }
    }
  };
  /** Both halves of a square of `n` cells. */
  const whole = (i, j, n) => {
    const [nw, ne, sw, se] = [
      node(i, j),
      node(i + n, j),
      node(i, j + n),
      node(i + n, j + n),
    ];
    if (falls(i, j, n)) index.push(nw, sw, se, nw, se, ne);
    else index.push(nw, sw, ne, ne, sw, se);
  };
  /** Halve a square of `n` cells until the area fills it or it is one cell. */
  const split = (ring, i, j, n) => {
    const area = ring.length < 3 ? 0 : size(ring);
    if (area < 1e-3) return;
    if (area > (n * step) ** 2 - 1e-3) {
      const size = Math.min(1, n);
      for (let b = j; b < j + n; b += size)
        for (let a = i; a < i + n; a += size)
          if (size === 1 && bent(a, b))
            for (const [c, d] of HALVES) whole(a + c, b + d, 0.5);
          else whole(a, b, size);
      return;
    }
    const [x, z] = [origin + i * step, origin + j * step],
      half = n / 2;
    if (n < 1 || (n === 1 && !bent(i, j))) {
      const side = falls(i, j, n)
        ? ([u, v]) => u - x - (v - z)
        : ([u, v]) => n * step - (u - x) - (v - z);
      flat(cut(ring, side));
      flat(cut(ring, (p) => -side(p)));
      return;
    }
    const [east, south] = [x + half * step, z + half * step];
    for (const [near, a] of [
      [cut(ring, ([u]) => east - u), i],
      [cut(ring, ([u]) => u - east), i + half],
    ]) {
      split(
        cut(near, ([, v]) => south - v),
        a,
        j,
        half,
      );
      split(
        cut(near, ([, v]) => v - south),
        a,
        j + half,
        half,
      );
    }
  };
  const ring = outline.slice(0, -1),
    cells = (k) => {
      const all = ring.map((p) => (p[k] - origin) / step);
      return [Math.floor(Math.min(...all)), Math.ceil(Math.max(...all))];
    },
    [[west, east], [north, south]] = [cells(0), cells(1)],
    wide = Math.max(1, east - west, south - north);
  split(ring, west, north, 2 ** Math.ceil(Math.log2(wide)));
  return { position, index };
}

/**
 * Woods make way for distant lines, but buildings never do. The depth in the
 * picture does not tell one from the other, so lines near a building keep to
 * plain depth. Returns a function of a place: 0 near one, and 1 in the open.
 */
function clearings({ buildings, radius }) {
  const CELL = 25,
    side = Math.ceil((2 * radius) / CELL),
    near = new Float32Array(side * side).fill(GUARD[0]),
    cell = (v) => Math.floor((v + radius) / CELL);
  for (const { path } of buildings) {
    const range = (k) => {
        let low = Infinity,
          high = -Infinity;
        for (const p of path) {
          low = Math.min(low, p[k]);
          high = Math.max(high, p[k]);
        }
        return [low, high];
      },
      [west, east] = range(0),
      [north, south] = range(1);
    for (
      let j = Math.max(0, cell(north - GUARD[0]));
      j <= Math.min(side - 1, cell(south + GUARD[0]));
      j++
    )
      for (
        let i = Math.max(0, cell(west - GUARD[0]));
        i <= Math.min(side - 1, cell(east + GUARD[0]));
        i++
      ) {
        const x = (i + 0.5) * CELL - radius,
          z = (j + 0.5) * CELL - radius,
          k = j * side + i;
        near[k] = Math.min(
          near[k],
          Math.hypot(
            x - Math.max(west, Math.min(east, x)),
            z - Math.max(north, Math.min(south, z)),
          ),
        );
      }
  }
  return (x, z) => {
    const k = cell(z) * side + cell(x);
    return smooth(GUARD[1], GUARD[0], near[k] ?? GUARD[0]);
  };
}

/** All features that have such a line, always in the same order. */
export const lined = ({ trails, offmap, navigation }) => [
  ...trails,
  ...offmap,
  ...(navigation?.corridors ?? []),
  ...(navigation?.cutback ?? []),
];

/** Where the groomed part of a run begins and ends, if only a part is groomed. */
function groomedEnds(f, ops) {
  const part = ops.groomedPath(f);
  if (!part || part === f.path) return [];
  const from = f.path.indexOf(part[0]);
  return [from, from + part.length - 1];
}

/**
 * Lay out the lines of a pack. Returns their points for a texture, a record for
 * each feature of `lined`, and the triangles inside areas.
 */
export function layLines(pack) {
  const { spacing, radius, ops } = pack,
    ground = drawnGround(pack),
    woods = clearings(pack);
  // Two texels for a point: where it is, with its meters along the line, and then
  // the direction that the ground faces, 1 for a start plus 2 for an end, and how
  // far lines there shine through woods.
  let data = new Float32Array(8 * ROW * 32),
    count = 0;
  function lay(path, wooded, keep) {
    const { points, stops } = drape(path, ground, { within: WITHIN, keep }),
      last = points.length - 1,
      line = { first: count, count: last + 1, stops, wooded };
    while ((count + last + 1) * 8 > data.length) {
      const more = new Float32Array(2 * data.length);
      more.set(data);
      data = more;
    }
    let s = 0;
    for (let i = 0; i <= last; i++) {
      const [x, y, z] = points[i];
      if (i) s += Math.hypot(x - points[i - 1][0], z - points[i - 1][2]);
      const a = ground(x - spacing, z) - ground(x + spacing, z),
        b = ground(x, z - spacing) - ground(x, z + spacing),
        size = Math.sqrt(a * a + 4 * spacing * spacing + b * b);
      let k = count++ * 8;
      data[k++] = x;
      data[k++] = y;
      data[k++] = z;
      data[k++] = s;
      data[k++] = a / size;
      data[k++] = b / size;
      data[k++] = (i ? 0 : 1) + (i < last ? 0 : 2);
      data[k] = woods(x, z);
    }
    return line;
  }
  /**
   * Places for the trees along a glade. The first is in its middle, and others at regular
   * steps from there. Each has a rank, and the last ranks show only close up.
   */
  function signs({ first, count }) {
    const out = [],
      at = (i, k) => data[(first + i) * 8 + k],
      length = at(count - 1, 3),
      most = Math.floor(length / 2 / STEP);
    let i = 0;
    for (let n = -most; n <= most; n++) {
      const s = length / 2 + n * STEP;
      while (i < count - 2 && at(i + 1, 3) < s) i++;
      const wide = at(i + 1, 3) - at(i, 3) || 1,
        t = (s - at(i, 3)) / wide,
        rank = n ? 31 - Math.clz32(n & -n) : 31;
      out.push([
        ...[0, 1, 2].map((k) => at(i, k) + (at(i + 1, k) - at(i, k)) * t),
        rank,
        ...[0, 1, 2].map((k) => (at(i + 1, k) - at(i, k)) / wide),
        // Trees of one rank take turns on both sides.
        (n >> rank) & 2 ? 1 : -1,
      ]);
    }
    return out;
  }

  const position = [],
    index = [],
    rings = [], // How many corners each area has.
    lines = lined(pack).map((f) => {
      // Routes lead through woods, and so do glades.
      const line = lay(
        f.path,
        f.type !== "trail" || !!f.glade,
        groomedEnds(f, ops),
      );
      if (f.type === "trail" && f.glade) line.signs = signs(line);
      if (f.approach) line.approach = lay(f.approach, true);
      if (f.type === "trail" && f.area) {
        const base = position.length / 3,
          made = patch(f.path, ground, 2 * spacing, -radius);
        for (const v of made.position) position.push(v);
        for (const i of made.index) index.push(base + i);
        rings.push(made.position.length / 3);
      }
      return line;
    });
  const rows = Math.max(1, Math.ceil(count / ROW));
  return {
    lines,
    rows,
    points: data.slice(0, rows * ROW * 8),
    areas: {
      position: new Float32Array(position),
      index: new Uint32Array(index),
      rings,
    },
  };
}
