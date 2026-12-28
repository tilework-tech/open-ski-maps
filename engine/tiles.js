/**
 * Shape a height grid of n by n cells as rectangular tiles, so the renderer can
 * skip the ground behind the camera. Positions and normals match one single
 * mesh. `tile` is [columns, rows], and whole tiles share one index array.
 * `solid(i, j)` leaves out cells, for example under more detailed terrain.
 */
export function tileData({ n, spacing, elevation, tile, solid }) {
  const [wide, deep] = tile;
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
        position = new Float32Array(vertices * 3),
        normal = new Float32Array(vertices * 3);
      for (let j = 0, at = 0; j <= rows; j++)
        for (let i = 0; i <= columns; i++, at += 3) {
          const k = (top + j) * side + left + i,
            length =
              Math.sqrt(nx[k] * nx[k] + ny[k] * ny[k] + nz[k] * nz[k]) || 1;
          position[at] = (left + i - n / 2) * spacing;
          position[at + 1] = y[k];
          position[at + 2] = (top + j - n / 2) * spacing;
          normal[at] = nx[k] / length;
          normal[at + 1] = ny[k] / length;
          normal[at + 2] = nz[k] / length;
        }
      tiles.push({ position, normal, index });
    }
  return tiles;
}
