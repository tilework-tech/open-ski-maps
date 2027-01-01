// Points of a line in flat arrays. Thousands of them move across the screen in
// every frame of a drag, and an array of three mixed values per point would
// make the browser allocate each number again.

/**
 * Lay a path over `ground`, which gives the height at (x, z). Returns the points
 * [x, y, z] of a line, and in `stops` where those of the path are among them.
 *
 * `apart` is the most meters between two looks at the ground. With `within`, only
 * the points stay that a straight line would miss by more than so many meters,
 * and a stop that went is the one before it.
 */
export function drape(path, ground, { apart = 5, within } = {}) {
  const points = [],
    stops = [],
    add = (x, z) => points.push([x, ground(x, z), z]);
  path.forEach(([x, z], i) => {
    if (i) {
      const [a, b] = path[i - 1],
        n = Math.ceil(Math.hypot(x - a, z - b) / apart);
      for (let j = 1; j < n; j++)
        add(a + ((x - a) * j) / n, b + ((z - b) * j) / n);
    }
    add(x, z);
    stops.push(points.length - 1);
  });
  if (within === undefined) return { points, stops };
  const kept = bends(points, within),
    before = []; // How many points stay up to each one.
  let n = -1;
  for (let i = 0; i < points.length; i++) before.push((n += kept[i]));
  return {
    points: points.filter((_, i) => kept[i]),
    stops: stops.map((i) => before[i]),
  };
}
/** Which points a line needs, so that none is farther from it than `within`. */
function bends(points, within) {
  const kept = new Uint8Array(points.length),
    open = [[0, points.length - 1]];
  kept[0] = kept[points.length - 1] = 1;
  while (open.length) {
    const [from, to] = open.pop(),
      [x, y, z] = points[from],
      [u, v, w] = points[to].map((value, k) => value - points[from][k]),
      size = u * u + v * v + w * w;
    let most = within * within,
      worst = 0;
    for (let i = from + 1; i < to; i++) {
      const a = points[i][0] - x,
        b = points[i][1] - y,
        c = points[i][2] - z,
        t = size ? Math.max(0, Math.min(1, (a * u + b * v + c * w) / size)) : 0,
        off = (a - u * t) ** 2 + (b - v * t) ** 2 + (c - w * t) ** 2;
      if (off > most) {
        most = off;
        worst = i;
      }
    }
    if (!worst) continue;
    kept[worst] = 1;
    open.push([from, worst], [worst, to]);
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
 */
export function mapLine(points, { offset = 0, covered = false } = {}) {
  const count = points.length;
  return {
    count,
    offset, // How far above its points the line is drawn.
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
