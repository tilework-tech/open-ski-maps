// Points of a line in flat arrays. Thousands of them move across the screen in
// every frame of a drag, and an array of three mixed values per point would
// make the browser allocate each number again.

/**
 * A line from map points [x, y, z] for the renderers to project. They write
 * where each point is on the screen into `screen`, as x and y, and 1 into
 * `hidden` where it is not in view. The next frame uses the same arrays.
 *
 * With `covered`, ground in front of a point hides it. The renderer keeps its
 * last answers in the arrays there.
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
      from: new Float64Array(count),
      due: new Int32Array(count),
    },
  };
}
/** Round dots, for a line that nobody has a status of. Needs round caps. */
export const DOTS = [0.1, 7.5];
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
