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
      top = new Uint16Array(across * across);
    for (let j = 0; j < across; j++)
      for (let i = 0; i < across; i++) {
        let high = 0;
        // Include the shared border, because elevations interpolate across it.
        for (let b = j * cells; b <= Math.min(last, (j + 1) * cells); b++)
          for (let a = i * cells; a <= Math.min(last, (i + 1) * cells); a++)
            high = Math.max(high, dem[b * n + a]);
        top[j * across + i] = high;
      }
    return { cells, across, top };
  };
  const coarse = level(64),
    fine = level(8),
    height = (value) => (value * demScale - datum) * EXAGGERATION,
    peak = height(coarse.top.reduce((a, b) => Math.max(a, b))),
    width = fine.across;

  // A ray can only meet peaks in the quadrant toward the eye. Sweep from
  // that corner, discounting peaks by the minimum climb per tile along
  // either axis. Round the climb down so the bound stays conservative in
  // the original 16-bit elevation units.
  function skylines(grade) {
    const climb = Math.floor(
      (grade * fine.cells * spacing) / (demScale * EXAGGERATION),
    );
    const quadrants = [];
    for (const dz of [1, -1])
      for (const dx of [1, -1]) {
        const top = fine.top.slice();
        for (let row = 0; row < width; row++) {
          const j = dz > 0 ? width - 1 - row : row;
          for (let col = 0; col < width; col++) {
            const i = dx > 0 ? width - 1 - col : col,
              k = j * width + i;
            if (col) top[k] = Math.max(top[k], top[k + dx] - climb);
            if (row) top[k] = Math.max(top[k], top[k + dz * width] - climb);
          }
        }
        quadrants.push(top);
      }
    // Points can start and finish at the inner edges of their tiles.
    return { grade, quadrants, margin: 2 * climb * demScale * EXAGGERATION };
  }
  const steep = skylines(0.2),
    gentle = skylines(0.125);

  // Steps the ray can take from (i, j) before it leaves a cleared tile.
  function leap({ cells, across, top }, i, j, y, di, dj, step) {
    const a = Math.min(across - 1, Math.floor(i / cells)),
      b = Math.min(across - 1, Math.floor(j / cells)),
      high = height(top[b * across + a]) - 8;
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
      across = Math.abs(dx) + Math.abs(dz),
      slope =
        dy >= steep.grade * across
          ? steep
          : dy >= gentle.grade * across
            ? gentle
            : null,
      skyline = slope && slope.quadrants[(dx < 0 ? 1 : 0) + (dz < 0 ? 2 : 0)],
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
      if (skyline) {
        const k =
          Math.floor(j / fine.cells) * width + Math.floor(i / fine.cells);
        if (y + 8 > height(skyline[k]) + slope.margin) return false;
        if (y + 8 > height(fine.top[k])) continue;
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
