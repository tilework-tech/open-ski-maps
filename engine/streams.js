// What the water of a pack is like: how wide each stream runs, how deep it lies
// between its banks, where ice covers it and how high each lake stands. No DOM or
// WebGL. Only packs whose water has a `kind` get this. See channels.js.
import { contains } from "./geometry.js";
import { drawnGround } from "./lines.js";
import { EXAGGERATION } from "./pack.js";

/** Whether the pack tells what its water is. */
export const told = (water) => water.some((w) => w.kind);

/** The longest piece in meters. The ground can bend beneath a longer one. */
export const LONG = 30;
/** How far a piece may cut a corner of its line, in meters. */
const CUT = 0.8;
/** Machines groom this far to each side of a run, over any stream, in meters. */
export const GROOMED = 10;
/** Lines this close to each other meet, in meters. */
const JOIN = 8,
  /** A stream opens up over this distance beside such a crossing, in meters. */
  THAW = 9,
  /** Land that drains into a stream, in square km for each km of stream. */
  DRAINED = 0.7,
  /** Streams that enter the map have already come this far, in meters. */
  BEYOND = { river: 30000 },
  /** The most that a channel widens or narrows per meter of its course. */
  TAPER = 0.018,
  /** The widest channel that fits the format of a piece, in meters. */
  WIDEST = 50,
  /** How far a river's own line counts for its outline, in meters. */
  NEAR = 80,
  /** Ground beside a lake comes up to it by this many meters at most. */
  SHORE = 6,
  /** It comes down to it, and may rise this much with each meter from the water. */
  BANK = 0.2,
  /** The bed of a river is this far below its water, in meters. */
  BOTTOM = 2.5;

const clamp = (v, low, high) => Math.max(low, Math.min(high, v));
const smooth = (low, high, v) => {
  const t = clamp((v - low) / (high - low), 0, 1);
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
// Opening a map does this very often, and `Math.hypot` is several times slower.
const norm = (x, z) => Math.sqrt(x * x + z * z);
const apart = (a, b) => norm(a[0] - b[0], a[1] - b[1]);

const same = (a, b) => a[0] === b[0] && a[1] === b[1];

/** The path with points at most `long` apart, and without those it can spare. */
export function simplify(path, long) {
  const points = [];
  for (const [x, z] of path) {
    const point = [Math.round(x * 2) / 2, Math.round(z * 2) / 2];
    if (!points.length || !same(points.at(-1), point)) points.push(point);
  }
  const out = [points[0]];
  for (let from = 0; from < points.length - 1;) {
    const [x, z] = points[from];
    let to = from + 1;
    for (let next = to + 1; next < points.length; next++) {
      const dx = points[next][0] - x,
        dz = points[next][1] - z,
        d = Math.hypot(dx, dz);
      if (!d || d > long) break;
      let clear = true;
      for (let k = from + 1; clear && k < next; k++) {
        const u = points[k][0] - x,
          v = points[k][1] - z,
          along = (u * dx + v * dz) / d;
        clear =
          Math.abs(u * dz - v * dx) <= CUT * d && along >= 0 && along <= d;
      }
      if (!clear) break;
      to = next;
    }
    const [u, v] = points[to],
      n = Math.ceil(Math.hypot(u - x, v - z) / long);
    for (let k = 1; k < n; k++)
      out.push([
        Math.round((x + ((u - x) * k) / n) * 2) / 2,
        Math.round((z + ((v - z) * k) / n) * 2) / 2,
      ]);
    out.push(points[to]);
    from = to;
  }
  return out;
}
/** The least and the most of x and z on a path. */
export function box(path) {
  const low = [Infinity, Infinity],
    high = [-Infinity, -Infinity];
  for (const point of path)
    for (const c of [0, 1]) {
      low[c] = Math.min(low[c], point[c]);
      high[c] = Math.max(high[c], point[c]);
    }
  return { low, high };
}
const within = ([x, z], { low, high }) =>
  x >= low[0] && x <= high[0] && z >= low[1] && z <= high[1];
/** How far along its path each point is, in meters. */
function measure(path) {
  const along = [0];
  for (let i = 1; i < path.length; i++)
    along.push(along[i - 1] + apart(path[i - 1], path[i]));
  return along;
}
/**
 * Finds the paths near a place. Returns for each of their segments within `reach`
 * which path it is of, how far away it is and how far along the path. With `where`
 * it only knows those close to a point of another path.
 */
function finder(paths, where) {
  // Plain loops, because this runs cold while a map opens.
  const side = 64,
    cells = new Map(),
    wanted = where && new Set();
  for (const path of where ?? [])
    for (let i = 0; i < path.length; i++) {
      // Points are at most LONG apart, which is less than a cell.
      const a = Math.floor(path[i][0] / side),
        b = Math.floor(path[i][1] / side);
      for (let k = 0; k < 9; k++)
        wanted.add((b + Math.floor(k / 3) - 1) * 65536 + a + (k % 3) - 1);
    }
  for (let line = 0; line < paths.length; line++) {
    const path = paths[line];
    let from = 0;
    for (let i = 1; i < path.length; i++) {
      const [ax, az] = path[i - 1],
        [bx, bz] = path[i],
        size = norm(bx - ax, bz - az),
        part = { line, ax, az, u: bx - ax, v: bz - az, from, size },
        east = Math.floor((ax > bx ? ax : bx) / side),
        south = Math.floor((az > bz ? az : bz) / side);
      for (let b = Math.floor((az < bz ? az : bz) / side); b <= south; b++)
        for (let a = Math.floor((ax < bx ? ax : bx) / side); a <= east; a++) {
          const key = b * 65536 + a;
          if (wanted && !wanted.has(key)) continue;
          const cell = cells.get(key);
          if (cell) cell.push(part);
          else cells.set(key, [part]);
        }
      from += size;
    }
  }
  return ([x, z], reach) => {
    const hits = [],
      east = Math.floor((x + reach) / side),
      south = Math.floor((z + reach) / side);
    for (let b = Math.floor((z - reach) / side); b <= south; b++)
      for (let a = Math.floor((x - reach) / side); a <= east; a++) {
        const cell = cells.get(b * 65536 + a);
        if (!cell) continue;
        for (const { line, ax, az, u, v, from, size } of cell) {
          const t = clamp(
              ((x - ax) * u + (z - az) * v) / (size * size || 1),
              0,
              1,
            ),
            dx = x - ax - u * t,
            dz = z - az - v * t,
            away = dx * dx + dz * dz;
          if (away <= reach * reach)
            hits.push({ line, away: Math.sqrt(away), along: from + size * t });
        }
      }
    return hits;
  };
}
const nearest = (hits) =>
  hits.reduce((best, hit) => (hit.away < (best?.away ?? Infinity) ? hit : best), null); // prettier-ignore

/** The runs that cross small streams on packed snow. Nobody grooms a glade. */
export const bridging = ({ trails }) =>
  trails.filter((t) => !t.glade && !t.area);
/** Where nothing shows of a stream: underground, or below a groomed run. */
function bridges(pack, lines) {
  const runs = finder(
    bridging(pack).map((t) => t.path),
    lines.filter((l) => l.kind !== "river").map((l) => l.path),
  );
  return ({ path, kind, underground }) => {
    const along = measure(path),
      long = along.at(-1);
    if (underground) return [[0, long]];
    // Runs cross rivers on real bridges.
    if (kind === "river") return [];
    const out = [];
    for (let i = 1; i < path.length; i++) {
      const size = along[i] - along[i - 1],
        middle = [0, 1].map((c) => (path[i - 1][c] + path[i][c]) / 2);
      // Most streams are far from every run.
      if (!runs(middle, GROOMED + size / 2).length) continue;
      const n = Math.ceil(size / 4);
      for (let k = 0; k <= n; k++) {
        const at = [0, 1].map((c) => mix(path[i - 1][c], path[i][c], k / n));
        if (!runs(at, GROOMED).length) continue;
        const s = mix(along[i - 1], along[i], k / n);
        // A gap of a few meters between two bridges is no stream.
        if (out.length && s - out.at(-1)[1] < 2 * THAW) out.at(-1)[1] = s;
        else out.push([s, s]);
      }
    }
    return out.map(([from, to]) => [
      from < THAW ? 0 : from,
      to > long - THAW ? long : to,
    ]);
  };
}
/**
 * A path without bends that are too sharp for a channel so wide. Its banks would
 * fold over each other there.
 */
function bend(path, half) {
  // Points closer together than the channel is wide only make it jagged.
  const points = [path[0]];
  for (const point of path.slice(1, -1))
    if (
      apart(point, points.at(-1)) > 1.2 * half &&
      apart(point, path.at(-1)) > 1.2 * half
    )
      points.push(point);
  points.push(path.at(-1));
  return points.flatMap((point, i) => {
    const before = points[i - 1],
      after = points[i + 1];
    if (!before || !after) return [point];
    const [p, q] = [apart(before, point), apart(point, after)],
      turn =
        ((point[0] - before[0]) * (after[0] - point[0]) +
          (point[1] - before[1]) * (after[1] - point[1])) /
        (p * q);
    // Under about 20 degrees.
    if (turn > 0.94) return [point];
    const toward = (to, long) => {
      const t = Math.min(0.35, (2.2 * half) / long);
      return [0, 1].map((c) => mix(point[c], to[c], t));
    };
    return [toward(before, p), toward(after, q)];
  });
}
/** A path with more points, at the given distances along it. */
function pierce(path, stops) {
  const along = measure(path),
    out = [];
  let next = 0;
  stops = [...new Set(stops)]
    .filter((s) => s > 0.5 && s < along.at(-1) - 0.5)
    .sort((a, b) => a - b);
  path.forEach((point, i) => {
    for (; i && next < stops.length && stops[next] <= along[i]; next++) {
      const t = (stops[next] - along[i - 1]) / (along[i] - along[i - 1]);
      if (t > 0 && t < 1)
        out.push([0, 1].map((c) => mix(path[i - 1][c], point[c], t)));
    }
    out.push(point);
  });
  return out;
}
/**
 * How much stream feeds each place of each line, in meters. Lines meet where one
 * ends on another. A lake passes on what it gets to the streams that leave it.
 */
function network(lines, basins, radius) {
  const paths = lines.map((l) => l.path),
    longs = paths.map((path) => measure(path).at(-1)),
    find = finder(paths),
    gains = lines.map(() => []),
    pools = basins.map(() => ({ from: [], outlets: 0 })),
    boxes = basins.map(({ path }) => box(path)),
    poolAt = (point) =>
      basins.findIndex(
        ({ path }, k) => within(point, boxes[k]) && contains(point, path),
      );
  lines.forEach(({ path }, line) => {
    const into = find(path.at(-1), JOIN)
      // Two that end at one place do not feed each other.
      .filter((hit) => hit.line !== line && hit.along < longs[hit.line] - 1)
      .sort((a, b) => a.away - b.away || longs[b.line] - longs[a.line])[0];
    if (into) gains[into.line].push({ from: line, at: into.along });
    else pools[poolAt(path.at(-1))]?.from.push(line);
  });
  const sources = paths.map((path, line) => {
    const pool = gains[line].some((g) => g.at < 1) ? null : pools[poolAt(path[0])]; // prettier-ignore
    if (pool) pool.outlets++;
    return pool;
  });
  const totals = [],
    heads = [];
  function total(line) {
    // Lines that lead round in a circle add nothing the second time.
    if (totals[line] !== undefined) return totals[line];
    totals[line] = 0;
    const edge = paths[line][0].some((v) => Math.abs(v) > radius - 30),
      pool = sources[line];
    heads[line] =
      (edge ? (BEYOND[lines[line].kind] ?? 3000) : 0) +
      (pool ? pool.from.reduce((sum, l) => sum + total(l), 0) / pool.outlets : 0); // prettier-ignore
    for (const gain of gains[line]) gain.amount = total(gain.from);
    return (totals[line] =
      heads[line] +
      longs[line] +
      gains[line].reduce((sum, g) => sum + g.amount, 0));
  }
  lines.forEach((_, line) => total(line));
  return {
    gains,
    /** Meters of stream above a place on a line. */
    above: (line, s) =>
      gains[line].reduce(
        (sum, g) => (g.at <= s + 1 ? sum + (g.amount ?? 0) : sum),
        heads[line] + s,
      ),
  };
}

/**
 * From bank to bank in meters. Channels widen with the land that they drain, by a
 * power near 0.42 in surveys of western mountains (Bieger and others, 2015). Here
 * the length of the streams above stands in for the land, which is an estimate.
 */
function breadth({ kind, width_m, intermittent }, above, slope) {
  if (width_m) return Math.min(WIDEST, width_m);
  if (kind === "ditch") return 1.5;
  const bank =
    2.2 *
    ((above / 1000) * DRAINED) ** 0.42 *
    clamp((Math.max(slope, 0.001) / 0.08) ** -0.12, 0.75, 1.35) *
    (intermittent ? 0.8 : 1);
  if (kind === "canal") return clamp(bank, 3, 8);
  return clamp(bank, kind === "river" ? 7 : 1, WIDEST);
}

/**
 * The streams of a pack, each in the direction of its flow. For every point of a
 * `path` there is `half` the width in meters, the `level` of the water and its
 * `depth` under the ground there, both as the map draws heights, and how much
 * `ice` covers it, from 0 to 1. `hidden` says for each point whether the stretch
 * that starts there is bridged.
 */
export function courses(pack) {
  const { water, radius, base, vertical } = pack,
    surface = drawnGround(pack),
    lines = water
      .filter((w) => !w.lake && w.path.length > 1)
      // Maps draw water the way it flows. Only a clear climb says otherwise.
      .map((w) => {
        const path = simplify(w.path, LONG),
          climb = surface(...path.at(-1)) - surface(...path[0]);
        return { ...w, path: climb > 4 ? path.toReversed() : path };
      })
      .filter((w) => w.path.length > 1),
    basins = water.filter((w) => w.lake && w.kind !== "river"),
    { above, gains } = network(lines, basins, radius),
    hidden = bridges(pack, lines),
    done = [];
  const buried = finder(lines.filter((l) => l.underground).map((l) => l.path));
  /** The ends of an open stream that come out of a culvert or go into one. */
  const mouths = (line) => {
    const { path, underground } = lines[line],
      long = measure(path).at(-1);
    if (underground) return [];
    return [
      [path[0], 0],
      [path.at(-1), long],
    ].flatMap(([p, s]) => (buried(p, 2).length ? [[s, s]] : []));
  };
  function course(line) {
    if (line in done) return done[line];
    done[line] = null;
    const source = lines[line],
      long = measure(source.path).at(-1),
      typical = breadth(source, above(line, long / 2), 0.05) / 2,
      smoothed = bend(source.path, typical),
      // Places along the smoothed path, which is a little shorter.
      scale = measure(smoothed).at(-1) / long,
      gaps = [...hidden(source), ...mouths(line)].map((gap) =>
        gap.map((s) => s * scale),
      ),
      stops = gaps.flatMap(([from, to]) => [from - THAW, from, to, to + THAW]),
      path = pierce(smoothed, stops),
      along = measure(path),
      n = path.length,
      ground = path.map((p) => surface(...p));
    const slope = path.map((_, i) => {
      const [a, b] = [Math.max(0, i - 2), Math.min(n - 1, i + 2)];
      return Math.abs(ground[a] - ground[b]) / EXAGGERATION / (along[b] - along[a]); // prettier-ignore
    });
    const width = path.map((_, i) => breadth(source, above(line, along[i] / scale), slope[i])); // prettier-ignore
    // It goes on from the widest stream that ends where it starts.
    const before = gains[line]
      .filter((g) => g.at < 1)
      .map((g) => course(g.from))
      .filter(Boolean)
      .sort((a, b) => b.half.at(-1) - a.half.at(-1))[0];
    if (!source.width_m) {
      if (before) width[0] = 2 * before.half.at(-1);
      for (let i = 1; i < n; i++)
        width[i] = Math.min(
          width[i],
          width[i - 1] + TAPER * (along[i] - along[i - 1]),
        );
      for (let i = n - 2; i > 0; i--)
        width[i] = Math.min(
          width[i],
          width[i + 1] + TAPER * (along[i + 1] - along[i]),
        );
    }
    const half = width.map((w) => w / 2),
      level = [];
    path.forEach(([x, z], i) => {
      const [a, b] = [path[Math.max(0, i - 1)], path[Math.min(n - 1, i + 1)]],
        long = apart(a, b) || 1,
        [u, v] = [(a[1] - b[1]) / long, (b[0] - a[0]) / long];
      let low = ground[i];
      for (const side of [-1, -0.5, 0.5, 1])
        low = Math.min(
          low,
          surface(x + u * side * half[i], z + v * side * half[i]),
        );
      low -= 0.5 + 0.22 * Math.min(5, half[i]);
      // Small bumps of the ground do not lift the water. Large ones are
      // mistakes of the map, and it does not dig canyons through them.
      level.push(
        Math.max(
          Math.min(low, level[i - 1] ?? before?.level.at(-1) ?? low),
          ground[i] - 6,
        ),
      );
    });
    const ice = path.map(([x, z], i) => {
      const s = along[i];
      if (gaps.some(([from, to]) => s > from - 0.6 && s < to + 0.6)) return 1;
      const rise = (ground[i] / EXAGGERATION + pack.datum - base) / vertical;
      // Some windows stay open, so that the course still shows.
      return (
        0.72 *
        clamp(
          0.16 +
            0.6 * smooth(0.12, 0.8, rise) +
            0.3 * smooth(0.06, 0.4, slope[i]) +
            (source.intermittent ? 0.12 : 0) -
            0.5 * smooth(1.5, 5, half[i]),
          0,
          0.95,
        )
      );
    });
    return (done[line] = {
      kind: source.kind,
      path,
      half,
      level,
      depth: ground.map((y, i) => y - level[i]),
      ice,
      hidden: path.map((_, i) => {
        const s = (along[i] + (along[i + 1] ?? along[i])) / 2;
        return gaps.some(([from, to]) => s > from && s < to);
      }),
    });
  }
  return lines.map((_, line) => course(line)).filter(Boolean);
}

/** Calls `visit` with each node, `step` meters apart, that lies inside a ring. */
function fill(ring, step, radius, visit) {
  const zs = ring.map(([, z]) => z),
    last = Math.min((2 * radius) / step, (Math.max(...zs) + radius) / step);
  for (
    let j = Math.max(0, Math.ceil((Math.min(...zs) + radius) / step));
    j <= last;
    j++
  ) {
    const z = j * step - radius,
      cuts = [];
    ring.forEach(([a, b], i) => {
      const [c, d] = ring[(i + 1) % ring.length];
      if (b > z !== d > z) cuts.push(a + ((c - a) * (z - b)) / (d - b));
    });
    cuts.sort((a, b) => a - b);
    for (let k = 0; k + 1 < cuts.length; k += 2)
      for (
        let i = Math.max(0, Math.ceil((cuts[k] + radius) / step));
        i <= Math.min((2 * radius) / step, (cuts[k + 1] + radius) / step);
        i++
      )
        visit(i, j);
  }
}
/**
 * How high the water of an outline stands at a place, as the map draws heights.
 * A lake has one level, low in the ground that it covers. A river falls with its
 * own line, or with the ground where it has none.
 */
export function levels(pack, flows) {
  const { radius, spacing } = pack,
    surface = drawnGround(pack),
    find = finder(flows.map((c) => c.path)),
    lines = flows.map((c) => measure(c.path));
  const river = (x, z) => {
    const hits = find([x, z], NEAR),
      // A stream that falls in over the bank says nothing about the river.
      own = hits.filter((h) => flows[h.line].kind === "river"),
      hit = nearest(own.length ? own : hits);
    if (!hit) return surface(x, z);
    const along = lines[hit.line],
      i = Math.max(1, along.findIndex((s) => s >= hit.along)), // prettier-ignore
      t = (hit.along - along[i - 1]) / (along[i] - along[i - 1] || 1),
      { level } = flows[hit.line];
    return mix(level[i - 1], level[i], t);
  };
  return (lake) => {
    if (lake.kind === "river") return river;
    const heights = lake.path.map(([x, z]) => pack.height(x, z));
    fill(lake.path, spacing, radius, (i, j) =>
      heights.push(pack.height(i * spacing - radius, j * spacing - radius)),
    );
    heights.sort((a, b) => a - b);
    const level = heights[Math.floor(heights.length / 5)];
    return () => level;
  };
}
/**
 * Fit the heights of a pack to its standing water and wide rivers. Elevation data is often
 * coarser than a shore, and would tilt the water or bury its edge. Heights next
 * to the water follow it, and cliffs begin behind them. Returns
 * the `courses`, or null for a pack that does not tell what its water is.
 */
export function seat(pack) {
  const { water, dem, radius, size, spacing, demScale, datum } = pack;
  if (!told(water)) return null;
  const flows = courses(pack),
    at = levels(pack, flows),
    // Work out all levels before the ground changes.
    basins = water.filter((w) => w.lake).map((lake) => [lake, at(lake)]),
    cell = 2 * spacing,
    cells = (size - 1) / 2;
  for (const [lake, level] of basins) {
    const bed = lake.kind === "river" ? BOTTOM : 0,
      // Heights in the steps of the grid.
      bottom = (x, z) => (level(x, z) / EXAGGERATION + datum - bed) / demScale;
    // All corners of the triangles that the shore crosses.
    const crossed = new Set();
    lake.path.forEach((a, i) => {
      const b = lake.path[(i + 1) % lake.path.length],
        n = Math.ceil(apart(a, b) / 4) || 1;
      for (let k = 0; k <= n; k++) {
        const u = Math.floor((mix(a[0], b[0], k / n) + radius) / cell),
          v = Math.floor((mix(a[1], b[1], k / n) + radius) / cell);
        if (u >= 0 && v >= 0 && u < cells && v < cells)
          crossed.add(v * cells + u);
      }
    });
    const shore = finder([[...lake.path, lake.path[0]]]);
    for (const key of crossed) {
      const u = 2 * (key % cells),
        v = 2 * Math.floor(key / cells);
      for (let n = 0; n < 9; n++) {
        const i = u + (n % 3),
          j = v + Math.floor(n / 3),
          k = j * size + i,
          x = i * spacing - radius,
          z = j * spacing - radius,
          low = bottom(x, z),
          away = nearest(shore([x, z], 2 * cell))?.away ?? 2 * cell;
        if (low - dem[k] <= SHORE / demScale)
          dem[k] = Math.max(
            0,
            Math.round(clamp(dem[k], low, low + (BANK * away) / demScale)),
          );
      }
    }
    // Nothing may stand in the water. Under a river, its bed may be lower.
    fill(lake.path, spacing, radius, (i, j) => {
      const k = j * size + i,
        low = bottom(i * spacing - radius, j * spacing - radius);
      if (!bed || dem[k] > low) dem[k] = Math.max(0, Math.round(low));
    });
  }
  return flows;
}
/** How much of a lake is under ice and snow, from 0 to 1. */
export const frozen = ({ base, vertical, datum }, level) =>
  clamp(
    0.92 * smooth(0.1, 0.5, (level / EXAGGERATION + datum - base) / vertical),
    0,
    1,
  );
