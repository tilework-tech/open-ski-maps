import { EXAGGERATION } from "./pack.js";

/**
 * Tests whether terrain hides a map point from the eye. The rule is a march
 * toward the eye in steps of about 45 m. Two grids of local maximum height let
 * it leap over ground the ray clears, with the same answer at every step.
 */
export function occluder({ dem, demScale, size: n, spacing, datum }) {
  const last = n - 1,
    half = last / 2,
    edge = half * spacing;
  const level = (cells) => {
    const across = Math.ceil(last / cells),
      top = new Float64Array(across * across);
    for (let j = 0; j < across; j++)
      for (let i = 0; i < across; i++) {
        let high = 0;
        // Include the shared border, because elevations interpolate across it.
        for (let b = j * cells; b <= Math.min(last, (j + 1) * cells); b++)
          for (let a = i * cells; a <= Math.min(last, (i + 1) * cells); a++)
            high = Math.max(high, dem[b * n + a]);
        top[j * across + i] = (high * demScale - datum) * EXAGGERATION;
      }
    return { cells, across, top };
  };
  const coarse = level(64),
    fine = level(8),
    peak = coarse.top.reduce((a, b) => Math.max(a, b), -Infinity);

  // A ray rising at least this fast can stop once it clears the skyline.
  // For each tile, bound every other tile's height less the climb to get
  // there. Manhattan distance / sqrt(2) never exceeds Euclidean distance.
  const grade = 0.4,
    climb = (grade * fine.cells * spacing) / Math.SQRT2,
    skyline = fine.top.slice(),
    width = fine.across;
  for (const stride of [1, width])
    for (let i = 0; i < width; i++) {
      const start = stride === 1 ? i * width : i;
      for (let j = 1, k = start + stride; j < width; j++, k += stride)
        skyline[k] = Math.max(skyline[k], skyline[k - stride] - climb);
      for (let j = width - 2, k = start + j * stride; j >= 0; j--, k -= stride)
        skyline[k] = Math.max(skyline[k], skyline[k + stride] - climb);
    }

  // Steps the ray can take from (i, j) before it leaves a cleared tile.
  function leap({ cells, across, top }, i, j, y, di, dj, step) {
    const a = Math.min(across - 1, Math.floor(i / cells)),
      b = Math.min(across - 1, Math.floor(j / cells)),
      high = top[b * across + a] - 8;
    if (y < high) return 0;
    let steps = Infinity;
    if (di) steps = ((di > 0 ? a + 1 : a) * cells - i) / di;
    if (dj) steps = Math.min(steps, ((dj > 0 ? b + 1 : b) * cells - j) / dj);
    if (step < 0) steps = Math.min(steps, (high - y) / step);
    return Math.max(0, Math.floor(steps - 1e-6));
  }
  return (eye, point) => {
    const dx = eye.x - point.x,
      dz = eye.z - point.z,
      dy = eye.y - point.y,
      distance = Math.sqrt(dx * dx + dz * dz),
      uphill = dy >= grade * distance,
      steps = Math.ceil(distance / 45);
    const di = dx / steps / spacing,
      dj = dz / steps / spacing,
      rise = dy / steps;
    for (let s = 1; s < steps; s++) {
      const t = s / steps,
        y = point.y + dy * t;
      if (y > peak && dy > 0) return false;
      const x = point.x + t * dx,
        z = point.z + t * dz;
      if (x > edge || x < -edge || z > edge || z < -edge) return false;
      const i = Math.min(x / spacing + half, last - 0.001),
        j = Math.min(z / spacing + half, last - 0.001);
      if (uphill) {
        const k =
          Math.floor(j / fine.cells) * width + Math.floor(i / fine.cells);
        // Both endpoints may be on the inside edges of their tiles,
        // shortening the climb by up to one tile on each axis.
        if (y + 8 > skyline[k] + 2 * climb) return false;
        if (y + 8 > fine.top[k]) continue;
      } else {
        const skip =
          leap(coarse, i, j, y, di, dj, rise) ||
          leap(fine, i, j, y, di, dj, rise);
        if (skip) {
          s += skip;
          continue;
        }
      }
      const u = Math.floor(i),
        v = Math.floor(j),
        a = i - u,
        b = j - v,
        k = v * n + u;
      const ground =
        ((dem[k] * (1 - a) + dem[k + 1] * a) * (1 - b) +
          (dem[k + n] * (1 - a) + dem[k + n + 1] * a) * b) *
        demScale;
      if ((ground - datum) * EXAGGERATION > y + 8) return true;
    }
    return false;
  };
}
