// Where the forest of a mountain ends, measured from its elevation and tree
// cover. No DOM or WebGL.
//
// Tree cover is counted in bands of height, on ground that nobody cleared. The
// treeline is where it falls below 10%, which is the least that the United
// Nations (FAO) call a forest. The canopy grid counts trees from 4.5 m on, so
// dwarfed trees above the line do not move it.

const FOOT = 0.3048;
/** Meters between two samples of the ground, about. */
const STEP = 25;
/** Meters of height that count together. */
const BAND = 25;
/** Enough for the highest ground that the elevation grid can hold. */
const BANDS = 0x10000 / BAND;
/** How far from the runs and lifts the ground counts, in meters. */
const AROUND = 2000;
const FOREST = 0.1;
/** Below this share at its best, trees are too rare to end anywhere. */
const WOODED = 0.3;
/**
 * Open ground must rise this far above the forest, in meters, and cover this
 * much, in square meters. Otherwise a clearing or a viewpoint would pass for it.
 */
const RISE = 50,
  OPEN = 50000;
/** Ground around a run, lift, road or building where trees may be cut. */
const CLEARED = { trails: 40, lifts: 30, roads: 20, buildings: 30 };

/** A square grid of flags over the map that lines and outlines can mark. */
function grid(radius, step) {
  const n = Math.floor((2 * radius) / step) + 1,
    cells = new Uint8Array(n * n),
    index = (v) => Math.round((v + radius) / step),
    inside = (v) => Math.max(0, Math.min(n - 1, v));
  /** Marks the cells within `reach` of a place, and the one that holds it. */
  function stamp(x, z, reach) {
    const bottom = inside(index(z + reach));
    for (let j = inside(index(z - reach)); j <= bottom; j++) {
      const away = Math.max(0, Math.abs(j * step - radius - z) - step / 2),
        half = Math.sqrt(Math.max(0, reach * reach - away * away)),
        right = inside(index(x + half));
      for (let i = inside(index(x - half)); i <= right; i++)
        cells[j * n + i] = 1;
    }
  }
  return {
    n,
    cells,
    line(path, reach) {
      if (!path.length) return;
      // Paths have far more points than a wide mark needs.
      let [a, b] = path[0];
      stamp(a, b, reach);
      const enough = Math.max(reach / 4, step / 2) ** 2,
        end = path.length - 1;
      for (let i = 1; i <= end; i++) {
        const [x, z] = path[i],
          far = (x - a) ** 2 + (z - b) ** 2;
        if (far < enough && i < end) continue;
        const parts = Math.ceil(Math.sqrt(far) / Math.max(step, reach)) || 1;
        for (let k = 1; k <= parts; k++)
          stamp(a + ((x - a) * k) / parts, b + ((z - b) * k) / parts, reach);
        a = x;
        b = z;
      }
    },
    outline(path) {
      // Where each side of the outline crosses each row.
      const rows = new Map();
      path.forEach(([x, z], i) => {
        const [a, b] = path[(i || path.length) - 1],
          [low, high] = z < b ? [z, b] : [b, z],
          last = Math.min(n - 1, Math.ceil((high + radius) / step) - 1);
        for (
          let j = Math.max(0, Math.ceil((low + radius) / step));
          j <= last;
          j++
        ) {
          const across = x + ((j * step - radius - z) * (a - x)) / (b - z);
          if (!rows.has(j)) rows.set(j, []);
          rows.get(j).push(across);
        }
      });
      for (const [j, edges] of rows) {
        edges.sort((a, b) => a - b);
        for (let i = 1; i < edges.length; i += 2)
          cells.fill(
            1,
            j * n + inside(index(edges[i - 1])),
            j * n + inside(index(edges[i])) + 1,
          );
      }
    },
  };
}

/** The ground that somebody cleared, or where water keeps trees away. */
function clearings(pack, step) {
  const map = grid(pack.radius, step);
  for (const { path, area, glade } of pack.trails) {
    if (glade) continue;
    if (area) map.outline(path);
    map.line(path, CLEARED.trails);
  }
  for (const { path } of pack.lifts) map.line(path, CLEARED.lifts);
  for (const { path } of pack.buildings) map.line(path, CLEARED.buildings);
  for (const { path } of [
    ...pack.roads,
    ...pack.offmap.filter((f) => ["cut", "track"].includes(f.kind)),
  ])
    map.line(path, CLEARED.roads);
  for (const { path, lake } of pack.water) if (lake) map.outline(path);
  return map;
}

/** Samples and wooded samples in each band of height. */
function count(pack) {
  const { radius, size, spacing, dem, demScale, canopy } = pack,
    stride = Math.max(1, Math.round(STEP / spacing)),
    step = stride * spacing,
    { n, cells: cleared } = clearings(pack, step),
    coarse = 250,
    near = grid(radius, coarse),
    woods = pack.mountain.terrain.canopy.size,
    perMeter = woods / (2 * radius),
    ground = new Uint32Array(BANDS),
    wooded = new Uint32Array(BANDS);
  for (const { path } of [...pack.trails, ...pack.lifts])
    near.line(path, AROUND);
  for (let j = 0; j < n; j++) {
    const row = near.n * Math.round((j * step) / coarse),
      shade = woods * Math.min(woods - 1, Math.floor(j * step * perMeter));
    for (let i = 0; i < n; i++) {
      if (cleared[j * n + i]) continue;
      if (!near.cells[row + Math.round((i * step) / coarse)]) continue;
      const height = dem[(j * size + i) * stride] * demScale,
        band = Math.floor(height / BAND),
        tree =
          canopy[shade + Math.min(woods - 1, Math.floor(i * step * perMeter))];
      ground[band]++;
      if (tree) wooded[band]++;
    }
  }
  return { ground, wooded, patch: step * step };
}

/**
 * `{ found, elevation_m }` for a pack with its grids and summit:
 *
 * - "line": the forest ends at `elevation_m`, a round number of feet.
 * - "none": trees reach the summit, or close to it.
 * - "unclear": there are too few trees, or no canopy, to judge by.
 */
export function treeline(pack) {
  if (!pack.canopy?.length || !pack.dem) return { found: "unclear" };
  const { ground, wooded, patch } = count(pack),
    share = (band) => wooded[band] / ground[band],
    // A few samples say nothing about a band.
    bands = [...ground.keys()].filter((b) => ground[b]),
    broad = bands.filter((b) => ground[b] * patch >= OPEN),
    thickest = broad.reduce((a, b) => (share(b) > share(a) ? b : a), broad[0]);
  if (!broad.length || share(thickest) < WOODED) return { found: "unclear" };
  // Look down from the top, and keep the lowest band with open ground from there
  // on up.
  let line = null,
    open = 0,
    trees = 0;
  for (const band of bands.reverse()) {
    if (band <= thickest) break;
    open += ground[band];
    trees += wooded[band];
    if (share(band) >= FOREST || trees / open >= FOREST) continue;
    line = { band, open };
  }
  if (!line) return { found: "none" };
  const { band } = line,
    under = bands.find((b) => b < band),
    // Between the middles of two bands, to where the cover crosses the limit.
    drop = share(under) - share(band),
    part = drop > 0 ? Math.min(1, (share(under) - FOREST) / drop) : 1,
    height = (under + 0.5 + part * (band - under)) * BAND;
  if (pack.summit.elevation_m - height < RISE || line.open * patch < OPEN)
    return { found: "none" };
  // Nature draws no line, so a hundred feet are as exact as this can be.
  const elevation_m = Math.round(height / FOOT / 100) * 100 * FOOT;
  return { found: "line", elevation_m };
}
