import { EXAGGERATION } from "./pack.js";

// Points of a line in flat arrays. Thousands of them move across the screen in
// every frame of a drag, and an array of three mixed values per point would
// make the browser allocate each number again.

/**
 * The height of the ground as its triangles draw it, which lie between every
 * second node of the elevation grid. Uses the same diagonal as the tiles, even
 * across steep contours.
 */
export function drawnGround(pack) {
  const { spacing, radius, size, datum, demScale } = pack,
    step = spacing * 2,
    // The last place that still lies in a cell.
    end = (size - 1) / 2 - 1e-9,
    within = (v) => Math.max(0, Math.min(end, (v + radius) / step));
  return (x, z) => {
    const { dem } = pack,
      u = within(x),
      v = within(z),
      i = u - Math.floor(u),
      j = v - Math.floor(v),
      k = 2 * (Math.floor(v) * size + Math.floor(u)),
      level =
        dem[k + 2] * Math.min(i, 1 - j) +
        dem[k + 2 * size] * Math.min(j, 1 - i) +
        (i + j < 1
          ? dem[k] * (1 - i - j)
          : dem[k + 2 * size + 2] * (i + j - 1));
    return (level * demScale - datum) * EXAGGERATION;
  };
}

/**
 * Lay a path over `ground`, which gives the height at (x, z). Returns the points
 * [x, y, z] of a line, and in `stops` where those of the path are among them.
 *
 * `apart` is the most meters between two looks at the ground. With `within`, only
 * the points stay that a straight line would miss by more than so many meters,
 * and a stop that went is the one before it. The points of the path that `keep`
 * counts always stay.
 */
export function drape(path, ground, { apart = 10, within, keep = [] } = {}) {
  const looks = [],
    ends = [];
  const add = (x, z) => looks.push(x, ground(x, z), z);
  path.forEach(([x, z], i) => {
    if (i) {
      const [a, b] = path[i - 1],
        n = Math.ceil(Math.hypot(x - a, z - b) / apart);
      for (let j = 1; j < n; j++)
        add(a + ((x - a) * j) / n, b + ((z - b) * j) / n);
    }
    add(x, z);
    ends.push(looks.length / 3 - 1);
  });
  const kept =
      within === undefined
        ? null
        : bends(
            looks,
            within,
            keep.map((i) => ends[i]),
          ),
    points = [],
    stops = [];
  for (let i = 0, next = 0; i < looks.length / 3; i++) {
    if (!kept || kept[i])
      points.push([looks[i * 3], looks[i * 3 + 1], looks[i * 3 + 2]]);
    for (; ends[next] === i; next++) stops.push(points.length - 1);
  }
  return { points, stops };
}
/**
 * Which points a line needs, so that none is farther from it than `within`. Those
 * in `fixed`, from first to last, are among them.
 */
export function bends(at, within, fixed) {
  const last = at.length / 3 - 1,
    kept = new Uint8Array(last + 1),
    open = [];
  [0, ...fixed, last].forEach((i, k, all) => {
    kept[i] = 1;
    if (k) open.push(all[k - 1], i);
  });
  while (open.length) {
    const to = open.pop(),
      from = open.pop(),
      x = at[from * 3],
      y = at[from * 3 + 1],
      z = at[from * 3 + 2],
      u = at[to * 3] - x,
      v = at[to * 3 + 1] - y,
      w = at[to * 3 + 2] - z,
      size = u * u + v * v + w * w || 1;
    let most = within * within,
      worst = 0;
    for (let i = from + 1; i < to; i++) {
      const a = at[i * 3] - x,
        b = at[i * 3 + 1] - y,
        c = at[i * 3 + 2] - z,
        t = Math.max(0, Math.min(1, (a * u + b * v + c * w) / size)),
        p = a - u * t,
        q = b - v * t,
        r = c - w * t,
        off = p * p + q * q + r * r;
      if (off > most) {
        most = off;
        worst = i;
      }
    }
    if (!worst) continue;
    kept[worst] = 1;
    open.push(from, worst, worst, to);
  }
  return kept;
}
/**
 * A line from map points [x, y, z] for the renderers to project. They write
 * where each point is on the screen into `screen`, as x and y, and 1 into
 * `hidden` where it is not in view. The next frame uses the same arrays.
 *
 * With `covered`, ground in front of a point hides it. The renderer keeps its
 * last answers in the arrays there, and for which place of the eye they hold.
 * A line that `lies` on the ground follows the finer ground close up.
 */
export function mapLine(points, { covered = false, lies = false } = {}) {
  const count = points.length;
  return {
    count,
    lies,
    place: Float64Array.from(points.flat()),
    screen: new Float64Array(count * 2),
    hidden: new Uint8Array(count),
    ground: covered && {
      covers: new Uint8Array(count),
      eye: new Int32Array(count).fill(-1),
    },
  };
}
/**
 * Trace the parts of a line in view. Returns how many edges there are. `view`
 * is the size of the picture in the units of `screen`. A canvas for a sharp
 * screen has more pixels than that, so its own size only serves without scale.
 */
export function traceLine(ctx, { count, screen, hidden }, view = ctx.canvas) {
  ctx.beginPath();
  let edges = 0,
    draw = false;
  // Near the camera even short trails can project hundreds of screens away.
  // Skip offscreen edges before Canvas expands their dash patterns.
  const w = view.width + 12,
    h = view.height + 12;
  for (let i = 1; i < count; i++) {
    const a = screen[i * 2 - 2],
      b = screen[i * 2 - 1],
      x = screen[i * 2],
      y = screen[i * 2 + 1];
    if (
      hidden[i] ||
      hidden[i - 1] ||
      (x < -12 && a < -12) ||
      (x > w && a > w) ||
      (y < -12 && b < -12) ||
      (y > h && b > h)
    ) {
      draw = false;
      continue;
    }
    if (!draw) ctx.moveTo(a, b);
    ctx.lineTo(x, y);
    draw = true;
    edges++;
  }
  return edges;
}
