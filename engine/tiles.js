// Cuts the ground into triangles. Few large ones cover even ground, and small
// ones follow its ridges and gullies, so mountains keep their edges without more
// triangles than an even mesh would have.
//
// Every triangle has one square corner and comes from halving a larger one, from the
// middle of its longest side to the opposite corner. So each node of the grid is
// the middle of the longest sides of two triangles, one on either side. The two
// corners opposite that side are the `parents` of the node: both triangles are only
// there once the mesh has the parents. Where it has a node, it also has the
// parents, and that alone keeps it without gaps.

/** The mesh has this node. */
const NODE = 1;
/** The two triangles around this node fit better with their common side turned. */
const TURNED = 2;
/** The same for the smallest square whose north-west corner is this node. */
const TURNED_SQUARE = 4;
/** How finely `cut` tells errors apart while it looks for its limit. */
const BINS = 4096,
  PER_LEAST = 64;

/**
 * Choose the nodes of a mesh over a grid of `size` by `size` heights. It stays
 * within `least` of every height, or within as little as `most` nodes allow. The
 * largest triangles span `root` cells, a power of two, and no side crosses from one
 * tile into the next. `unit` is the size of a step of `heights`. `weigh(k, error)`
 * says how much an error at place `k` counts, and never more than in full. Only
 * where `strict` has a number, it counts that many times. Squares between such places keep
 * the side that larger triangles have there.
 */
export function cut({
  heights,
  size,
  unit,
  tile,
  root,
  most,
  least,
  weigh = (k, error) => error,
  strict = null,
}) {
  const last = size - 1,
    plan = new Uint8Array(size * size),
    // Every mesh that has to be closer than this needs the node.
    need = new Float32Array(size * size),
    // Smaller differences never matter. These are twice as large as an error.
    slight = (2 * least) / unit,
    half = unit / 2,
    counted = (k, off) =>
      strict && strict[k] ? strict[k] * off * half : weigh(k, off * half);
  const ask = (k, error) => {
    if (need[k] < error) need[k] = error;
  };
  // A ridge or gully goes on in a line, and the ground bends across it. Turn the
  // side that the smallest triangles share to follow it.
  for (let j = 1; j < last - 1; j++)
    for (let i = 1, k = j * size + 1; i < last - 1; i++, k++) {
      const a = heights[k],
        b = heights[k + 1],
        c = heights[k + size],
        d = heights[k + size + 1],
        off = Math.abs(a + d - b - c);
      if (off < slight / 2) continue;
      if (
        strict &&
        strict[k] &&
        strict[k + 1] &&
        strict[k + size] &&
        strict[k + size + 1]
      )
        continue;
      const falls = Math.abs(
          heights[k - size - 1] - a - d + heights[k + 2 * size + 2],
        ),
        climbs = Math.abs(
          heights[k - size + 2] - b - c + heights[k + 2 * size - 1],
        ),
        usual = !((i + j) & 1);
      if (usual ? falls <= climbs : climbs <= falls) continue;
      plan[k] |= TURNED_SQUARE;
      if (off < slight) continue;
      const error = counted(k, off);
      ask(usual ? k + 1 : k, error);
      ask(usual ? k + size : k + size + 1, error);
    }
  /** Whether nothing has to happen at a node, which is so for most. */
  const fine = (k, side) => {
    const off = 2 * heights[k] - heights[k - side] - heights[k + side];
    return (
      off < slight && off > -slight && need[k] < least && !(strict && strict[k])
    );
  };
  /**
   * Look at node `k`, in the middle of a side from `k - side` to `k + side`. Its
   * parents are `k - other` and `k + other`, if the map reaches that far.
   */
  const judge = (k, side, other, before, after, turns) => {
    const at = 2 * heights[k],
      across = Math.abs(at - heights[k - side] - heights[k + side]);
    let error = need[k];
    if (across >= slight || (strict && strict[k])) {
      const plain = counted(k, across);
      let own = plain;
      if (turns) {
        const turned = Math.abs(at - heights[k - other] - heights[k + other]);
        if (turned < across) {
          plan[k] |= TURNED;
          own = counted(k, turned);
        }
      }
      ask(k, own);
      if (error < plain) error = plain;
    }
    if (error < least) return;
    if (before) ask(k - other, error);
    if (after) ask(k + other, error);
  };
  /** Triangles that would reach beyond the map have to be halved. */
  const halve = (k, other, before, after) => {
    need[k] = Infinity;
    if (before) need[k - other] = Infinity;
    if (after) need[k + other] = Infinity;
  };
  for (let s = 1; 2 * s <= root; s *= 2) {
    const t = 2 * s,
      down = s * size;
    for (let j = 0; j <= last; j += t) {
      // No side is turned across the border between two tiles.
      const north = j >= s,
        south = j + s <= last,
        turns = j % tile > 0 && south;
      for (let i = s, k = j * size + s; i <= last; i += t, k += t)
        if (i + s > last) halve(k, down, north, south);
        else if (!fine(k, s)) judge(k, s, down, north, south, turns);
    }
    for (let j = s; j <= last; j += t)
      for (let i = 0, k = j * size; i <= last; i += t, k += t)
        if (j + s > last) halve(k, s, i >= s, i + s <= last);
        else if (!fine(k, down)) {
          const east = i + s <= last;
          judge(k, down, s, i >= s, east, i % tile > 0 && east);
        }
    for (let j = s; j <= last; j += t)
      for (let i = s, k = j * size + s; i <= last; i += t, k += t) {
        const even = !(((i - s) / t + (j - s) / t) & 1),
          side = even ? down + s : down - s,
          other = even ? down - s : down + s,
          east = i + s <= last,
          south = j + s <= last;
        if (east && south) {
          if (!fine(k, side)) judge(k, side, other, true, true, true);
        } else
          halve(k, other, even ? east : true, even ? south : east && south);
      }
  }
  // The corners of the largest triangles are always there.
  for (let j = 0; j <= last; j += root)
    for (let i = 0; i <= last; i += root) need[j * size + i] = Infinity;
  const step = least / PER_LEAST,
    bins = new Uint32Array(BINS),
    wanted = [];
  for (let k = 0; k < need.length; k++)
    if (need[k] >= least) {
      bins[Math.min(BINS - 1, need[k] / step) | 0]++;
      wanted.push(k);
    }
  let bin = BINS - 1;
  for (let sum = bins[bin]; bin > PER_LEAST; bin--) {
    sum += bins[bin - 1];
    if (sum > most) break;
  }
  const limit = bin * step;
  for (const k of wanted) if (need[k] >= limit) plan[k] |= NODE;
  return { plan, size, tile, root };
}
/**
 * Fill in four `fields`, which have a number for each node of the mesh, at every
 * other place of the grid. They get what the surface has there.
 */
export function spread({ plan, size, root }, [one, two, three, four]) {
  const last = size - 1;
  const fill = (k, side, other) => {
    const has = plan[k];
    if (has & NODE) return;
    const from =
      has & TURNED && plan[k - other] & plan[k + other] & NODE ? other : side;
    one[k] = (one[k - from] + one[k + from]) / 2;
    two[k] = (two[k - from] + two[k + from]) / 2;
    three[k] = (three[k - from] + three[k + from]) / 2;
    four[k] = (four[k - from] + four[k + from]) / 2;
  };
  for (let s = root / 2; s >= 1; s /= 2) {
    const t = 2 * s,
      down = s * size;
    for (let j = s; j <= last; j += t)
      for (let i = s, k = j * size + s; i <= last; i += t, k += t)
        if (((i - s) / t + (j - s) / t) & 1) fill(k, down - s, down + s);
        else fill(k, down + s, down - s);
    for (let j = 0; j <= last; j += t)
      for (let i = s, k = j * size + s; i <= last; i += t, k += t)
        fill(k, s, down);
    for (let j = s; j <= last; j += t)
      for (let i = 0, k = j * size; i <= last; i += t, k += t) fill(k, down, s);
  }
}

/**
 * The drawn height everywhere on the grid, for the shaders and for what stands on
 * the ground. `levels` counts steps in its upper 15 bits, and `rise` turns them
 * into display meters: the size of a step, and the height of step 0. The lowest
 * bit is 1 where the north-west and south-east corners of the square that starts
 * there share a side, and 0 where the other two do.
 */
export function drawnLevels({ plan, size }, heights, [unit, base]) {
  let low = Infinity,
    high = -Infinity;
  for (let k = 0; k < heights.length; k++) {
    if (heights[k] < low) low = heights[k];
    if (heights[k] > high) high = heights[k];
  }
  const step = (high - low) / 32767 || 1,
    per = 1 / step,
    levels = new Uint16Array(heights.length);
  for (let j = 0, k = 0; j < size; j++)
    for (let i = 0; i < size; i++, k++) {
      let falls = (i + j + 1) & 1;
      if (plan[k] & TURNED_SQUARE) {
        const [a, b] = falls ? [k + 1, k + size] : [k, k + size + 1];
        if (plan[a] & plan[b] & NODE) falls = 1 - falls;
      }
      levels[k] = (((heights[k] - low) * per + 0.5) << 1) | falls;
    }
  return { levels, rise: [step * unit, low * unit + base] };
}

/**
 * The triangles of a mesh as tiles, so the renderer can skip the ground behind the
 * camera. `shows(i, j)` is false for places where all ground is hidden.
 *
 * A vertex takes 8 bytes. `spot` holds its level, and its column plus 256 times
 * its row, which count from the `corner` of the tile. That counts from the middle
 * of the grid. `tilt` has the x and z of the normal as 16-bit fractions.
 */
export function tilesOf(
  { plan, size, tile, root },
  { levels, rise },
  { nx, nz },
  spacing,
  shows = () => true,
) {
  const last = size - 1,
    tiles = [],
    wide = tile + 1,
    numbers = new Uint16Array(wide * wide),
    order = new Uint32Array(wide * wide),
    index = new Uint16Array(6 * tile * tile);
  let left, top, count, length;
  const number = (i, j) => {
    const at = (j - top) * wide + i - left;
    if (!numbers[at]) {
      order[count] = j * size + i;
      numbers[at] = ++count;
    }
    return numbers[at] - 1;
  };
  const triangle = (ai, aj, bi, bj, ci, cj) => {
    if (!shows(ai, aj) && !shows(bi, bj) && !shows(ci, cj)) return;
    const up = (bi - ai) * (cj - aj) - (bj - aj) * (ci - ai) < 0;
    index[length++] = number(ai, aj);
    index[length++] = up ? number(bi, bj) : number(ci, cj);
    index[length++] = up ? number(ci, cj) : number(bi, bj);
  };
  /** The triangles around a node, of which a neighbor may have one. */
  const around = (i, j, di, dj, pi, pj, one, two) => {
    const k = j * size + i,
      has = plan[k];
    if (has & NODE) return;
    const other = pj * size + pi,
      first = one && plan[k - other] & NODE,
      second = two && plan[k + other] & NODE;
    if (has & TURNED && first && second) {
      triangle(i - pi, j - pj, i + pi, j + pj, i - di, j - dj);
      triangle(i - pi, j - pj, i + pi, j + pj, i + di, j + dj);
      return;
    }
    if (first) triangle(i - di, j - dj, i + di, j + dj, i - pi, j - pj);
    if (second) triangle(i - di, j - dj, i + di, j + dj, i + pi, j + pj);
  };
  /** The smallest triangles, two to a square where the mesh is that fine. */
  const square = (i, j) => {
    const k = j * size + i,
      falls = levels[k] & 1,
      usual = (i + j + 1) & 1;
    if (falls !== usual) {
      // Turned. All four corners are in the mesh.
      if (falls) {
        triangle(i, j, i + 1, j + 1, i + 1, j);
        triangle(i, j, i + 1, j + 1, i, j + 1);
      } else {
        triangle(i + 1, j, i, j + 1, i, j);
        triangle(i + 1, j, i, j + 1, i + 1, j + 1);
      }
    } else if (usual) {
      if (plan[k + 1] & NODE) triangle(i, j, i + 1, j + 1, i + 1, j);
      if (plan[k + size] & NODE) triangle(i, j, i + 1, j + 1, i, j + 1);
    } else {
      if (plan[k] & NODE) triangle(i + 1, j, i, j + 1, i, j);
      if (plan[k + size + 1] & NODE) triangle(i + 1, j, i, j + 1, i + 1, j + 1);
    }
  };
  for (top = 0; top < last; top += tile)
    for (left = 0; left < last; left += tile) {
      const right = Math.min(last, left + tile),
        bottom = Math.min(last, top + tile);
      numbers.fill(0);
      count = length = 0;
      // Small blocks one after the other, so that close triangles share corners
      // that the graphics card still remembers.
      for (let z = top; z < bottom; z += root)
        for (let x = left; x < right; x += root) {
          const south = z + root >= bottom ? bottom : z + root - 1,
            east = x + root >= right ? right : x + root - 1;
          for (let s = 1; 2 * s <= root; s *= 2) {
            const t = 2 * s;
            for (let j = z; j <= south; j += t)
              for (let i = x + s; i <= east; i += t)
                around(i, j, s, 0, 0, s, j > top, j < bottom);
            for (let j = z + s; j <= south; j += t)
              for (let i = x; i <= east; i += t)
                around(i, j, 0, s, s, 0, i > left, i < right);
            for (let j = z + s; j <= south; j += t)
              for (let i = x + s; i <= east; i += t) {
                const way = ((i - s) / t + (j - s) / t) & 1 ? -s : s;
                around(i, j, s, way, s, -way, true, true);
              }
          }
          for (let j = z; j < Math.min(bottom, z + root); j++)
            for (let i = x; i < Math.min(right, x + root); i++) square(i, j);
        }
      if (!length) continue;
      const spot = new Uint16Array(2 * count),
        tilt = new Int16Array(2 * count);
      let low = Infinity,
        high = -Infinity;
      for (let v = 0; v < count; v++) {
        const k = order[v],
          level = levels[k] >> 1,
          j = Math.floor(k / size),
          i = k - j * size;
        spot[2 * v] = level;
        spot[2 * v + 1] = i - left + 256 * (j - top);
        tilt[2 * v] = Math.round(nx[k] * 32767);
        tilt[2 * v + 1] = Math.round(nz[k] * 32767);
        if (level < low) low = level;
        if (level > high) high = level;
      }
      const corner = [left - last / 2, top - last / 2],
        tall = (high - low) * rise[0];
      tiles.push({
        spot,
        tilt,
        corner,
        index: index.slice(0, length),
        center: [
          (corner[0] + (right - left) / 2) * spacing,
          ((low + high) / 2) * rise[0] + rise[1],
          (corner[1] + (bottom - top) / 2) * spacing,
        ],
        radius:
          Math.hypot((right - left) * spacing, tall, (bottom - top) * spacing) /
          2,
      });
    }
  return tiles;
}
