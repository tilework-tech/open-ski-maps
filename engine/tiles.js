/**
 * The heights of a grid of n by n cells, and at each corner the sum of the
 * normals of the triangles there, by their area.
 */
export function surface({ n, spacing, elevation, solid }) {
  const side = n + 1,
    y = new Float32Array(side * side),
    nx = new Float32Array(side * side),
    ny = new Float32Array(side * side),
    nz = new Float32Array(side * side);
  for (let j = 0; j < side; j++)
    for (let i = 0; i < side; i++) y[j * side + i] = elevation(i, j);
  // Sum the area-weighted normals of the two triangles in each cell.
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      if (solid && !solid(i, j)) continue;
      const a = j * side + i,
        b = a + side,
        c = b + 1,
        d = a + 1;
      const x1 = y[a] - y[d],
        z1 = y[a] - y[b],
        x2 = y[b] - y[c],
        z2 = y[d] - y[c];
      nx[a] += x1;
      ny[a] += spacing;
      nz[a] += z1;
      nx[c] += x2;
      ny[c] += spacing;
      nz[c] += z2;
      nx[b] += x1 + x2;
      ny[b] += 2 * spacing;
      nz[b] += z1 + z2;
      nx[d] += x1 + x2;
      ny[d] += 2 * spacing;
      nz[d] += z1 + z2;
    }
  return { side, y, nx, ny, nz };
}

/**
 * Shape a height grid of n by n cells as rectangular tiles, so the renderer can
 * skip the ground behind the camera. The surface and its shading match one
 * single mesh. `tile` is [columns, rows]. `solid(i, j)` leaves out cells, for
 * example under more detailed terrain.
 *
 * A vertex takes 8 bytes: its height in `level`, and in `tilt` the x and z of
 * its normal as 16-bit fractions. `cell` counts columns and rows from the
 * tile's `corner`, which counts them from the middle of the grid. Tiles of the
 * same shape share `cell` and `index`.
 */
export function tileData({ n, spacing, elevation, tile, solid }) {
  const [wide, deep] = tile;
  const { side, y, nx, ny, nz } = surface({ n, spacing, elevation, solid });
  function cells(columns, rows, keep) {
    const index = [];
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < columns; i++) {
        if (keep && !keep(i, j)) continue;
        const a = j * (columns + 1) + i,
          b = a + columns + 1;
        index.push(a, b, a + 1, b, b + 1, a + 1);
      }
    return new Uint16Array(index);
  }
  const grids = new Map();
  function grid(columns, rows) {
    const key = columns + "x" + rows;
    if (!grids.has(key)) {
      const cell = new Uint16Array((columns + 1) * (rows + 1) * 2);
      for (let j = 0, at = 0; j <= rows; j++)
        for (let i = 0; i <= columns; i++) {
          cell[at++] = i;
          cell[at++] = j;
        }
      grids.set(key, cell);
    }
    return grids.get(key);
  }
  // Whole tiles share one index buffer per shape.
  const shared = new Map();
  function whole(columns, rows) {
    const key = columns + "x" + rows;
    if (!shared.has(key)) shared.set(key, cells(columns, rows));
    return shared.get(key);
  }
  const tiles = [];
  for (let top = 0; top < n; top += deep)
    for (let left = 0; left < n; left += wide) {
      const columns = Math.min(wide, n - left),
        rows = Math.min(deep, n - top),
        full = whole(columns, rows);
      let index = full;
      if (solid) {
        index = cells(columns, rows, (i, j) => solid(left + i, top + j));
        if (!index.length) continue;
        if (index.length === full.length) index = full;
      }
      const vertices = (columns + 1) * (rows + 1),
        level = new Float32Array(vertices),
        tilt = new Int16Array(vertices * 2);
      let low = Infinity,
        high = -Infinity;
      for (let j = 0, at = 0; j <= rows; j++)
        for (let i = 0; i <= columns; i++, at++) {
          const k = (top + j) * side + left + i,
            length =
              Math.sqrt(nx[k] * nx[k] + ny[k] * ny[k] + nz[k] * nz[k]) || 1;
          level[at] = y[k];
          tilt[at * 2] = Math.round((nx[k] / length) * 32767);
          tilt[at * 2 + 1] = Math.round((nz[k] / length) * 32767);
          low = Math.min(low, y[k]);
          high = Math.max(high, y[k]);
        }
      const corner = [left - n / 2, top - n / 2];
      tiles.push({
        level,
        tilt,
        cell: grid(columns, rows),
        corner,
        index,
        center: [
          (corner[0] + columns / 2) * spacing,
          (low + high) / 2,
          (corner[1] + rows / 2) * spacing,
        ],
        radius: Math.hypot(columns * spacing, high - low, rows * spacing) / 2,
      });
    }
  return tiles;
}
