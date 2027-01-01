// Streams and ponds as small pieces that the GPU lays on the ground. See water.js.
// No DOM or WebGL here, because a worker does this while the files load.
import earcut from "three/src/extras/lib/earcut.js";
import { contains } from "./geometry.js";

/** What a piece is, as the shader reads it. Spare places hold nothing. */
export const PIECE = {
  nothing: 0,
  stream: 1,
  intoA: 2,
  intoB: 3,
  shore: 4,
  lake: 5,
};
/**
 * The GPU draws this many pieces as one, like the trees of a cluster. Drawing tiny
 * things one at a time costs much more.
 */
export const BUNDLE = 32;
/** Pieces in a row of their texture, each in two texels of four numbers. */
export const ROW = 512;
/** How far a shore covers the lake beside it, in meters. */
export const SHALLOWS = 10;
/** Side of a cell in the list of places that have water, in meters. */
export const CELL = 64;
/** The longest piece in meters. The ground can bend beneath a longer one. */
const LONG = 30,
  // Lakes are level, so their shores need fewer.
  LONG_SHORE = 80,
  /** How far a piece may cut a corner of its line, in meters. */
  CUT = 0.8,
  /** How far a stream reaches past its ends, in meters. */
  OVERLAP = 2,
  /** A stream fades out over this much of the lake that it enters. */
  MOUTH = 4,
  /** Pieces in one block, at about this many, can be left out of a view together. */
  SHARE = 2500;

/** The path in the direction that its water flows. */
export function downhill(path, height) {
  return height(...path[0]) < height(...path.at(-1)) ? path.toReversed() : path;
}
/** Twice the area inside a ring, positive with the inside on the left. */
function turning(ring) {
  let sum = 0,
    [x, z] = ring.at(-1);
  for (const [u, v] of ring) {
    sum += x * v - z * u;
    [x, z] = [u, v];
  }
  return sum;
}
/** Move the ends of a line out, to overlap one that starts or ends there. */
function extend(points) {
  for (const [end, next] of [
    [0, 1],
    [-1, -2],
  ]) {
    const [x, z] = points.at(end),
      [u, v] = points.at(next),
      d = Math.hypot(x - u, z - v);
    points.splice(end, 1, [
      x + ((x - u) / d) * OVERLAP,
      z + ((z - v) / d) * OVERLAP,
    ]);
  }
  return points;
}
const same = (a, b) => a[0] === b[0] && a[1] === b[1];

/** The path with points at most `long` apart, and without those it can spare. */
function simplify(path, long) {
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
/**
 * The direction across the line at each point, as an angle. Two pieces that meet
 * there share it, so that no gap opens between them.
 */
function across(points, closed) {
  const n = points.length,
    heading = points.map(([x, z], i) => {
      const [u, v] = points[(i + 1) % n],
        d = Math.hypot(u - x, v - z) || 1;
      return [(u - x) / d, (v - z) / d];
    });
  return points.map((_, i) => {
    const after = closed || i < n - 1 ? heading[i] : heading[i - 1],
      before = closed || i ? heading[(i + n - 1) % n] : after;
    let x = after[0] + before[0],
      z = after[1] + before[1];
    // A line that turns right back has no direction across.
    if (Math.hypot(x, z) < 0.1) [x, z] = after;
    return Math.atan2(x, -z);
  });
}
const inside = ([x, z], { ring, west, east, north, south }) =>
  x >= west && x <= east && z >= north && z <= south && contains([x, z], ring);

/**
 * Answers how far the shore from `a` to `b` may reach over its water, in meters,
 * before it would come to the other side of a narrow lake.
 */
function rooms(ring) {
  const side = 32,
    cells = new Map(),
    edges = ring.map((a, i) => [a, ring[(i + 1) % ring.length]]),
    each = ([[x, z], [u, v]], visit) => {
      for (
        let j = Math.floor(Math.min(z, v) / side);
        j <= Math.floor(Math.max(z, v) / side);
        j++
      )
        for (
          let i = Math.floor(Math.min(x, u) / side);
          i <= Math.floor(Math.max(x, u) / side);
          i++
        )
          visit(j * 65536 + i);
    };
  for (const edge of edges)
    each(edge, (key) => {
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(edge);
    });
  return ([a, b], [c, d]) => {
    const long = Math.hypot(c - a, d - b),
      [x, z] = [(a + c) / 2, (b + d) / 2],
      [u, v] = [(b - d) / long, (c - a) / long];
    let reach = SHALLOWS;
    each(
      [
        [x, z],
        [x + u * reach, z + v * reach],
      ],
      (key) => {
        for (const [[p, q], [r, s]] of cells.get(key) ?? []) {
          // Where the way in crosses this other shore, if it does.
          const across = u * (s - q) - v * (r - p);
          if (!across) continue;
          const way = ((p - x) * (s - q) - (q - z) * (r - p)) / across,
            part = ((p - x) * v - (q - z) * u) / across;
          if (way > 0.5 && part >= 0 && part <= 1)
            reach = Math.min(reach, Math.max(2, Math.floor(way)));
        }
      },
    );
    return reach;
  };
}
/** Where a line between a dry and a wet point comes to the shore. */
function landing(dry, wet, ponds) {
  let [near, far] = [0, 1];
  const at = (t) => [
    dry[0] + (wet[0] - dry[0]) * t,
    dry[1] + (wet[1] - dry[1]) * t,
  ];
  for (let i = 0; i < 7; i++) {
    const t = (near + far) / 2;
    if (ponds.some((lake) => inside(at(t), lake))) far = t;
    else near = t;
  }
  const mouth = MOUTH / Math.hypot(wet[0] - dry[0], wet[1] - dry[1]);
  return [at(far), at(far + mouth)];
}

/**
 * All pieces of a pack's water, for a texture. A piece has 8 whole numbers of 16
 * bits. Places count half meters. A stretch of a line has its two ends, two angles,
 * its kind and how far it covers a lake, and a triangle of a lake has three corners and its kind.
 *
 * `sets` lists the ponds, their shores and the streams in the order in which they
 * cover each other. Each is in square blocks that can be left out of a view, and
 * a block says where its pieces are. `wet` marks the cells of the map with water.
 */
export function shapeWater({ water, height, radius }) {
  const ponds = [],
    // In the order in which they cover each other.
    sets = { ponds: [], shores: [], streams: [] };
  const angle = (a) => Math.round((a / Math.PI) * 32767);
  for (const { lake, path } of water) {
    if (!lake || path.length < 3) continue;
    const ring = simplify([...path, path[0]], LONG_SHORE).slice(0, -1);
    if (ring.length < 3) continue;
    const area = turning(ring);
    if (!area) continue;
    if (area < 0) ring.reverse();
    const xs = ring.map(([x]) => x),
      zs = ring.map(([, z]) => z);
    ponds.push({
      ring,
      west: Math.min(...xs),
      east: Math.max(...xs),
      north: Math.min(...zs),
      south: Math.max(...zs),
    });
  }
  for (const { ring } of ponds) {
    const corners = earcut(ring.flat());
    for (let k = 0; k < corners.length; k += 3) {
      const [a, b, c] = [0, 1, 2].map((i) => ring[corners[k + i]]);
      sets.ponds.push([...a, ...b, ...c, PIECE.lake, 0]);
    }
  }
  const stretch = (set, a, b, turnA, turnB, kind, reach = 0) => {
    const ends = [...a, ...b].map((v) => Math.round(v * 2) / 2);
    // A stretch without a length has no direction.
    if (ends[0] === ends[2] && ends[1] === ends[3]) return;
    set.push([...ends, angle(turnA) / 2, angle(turnB) / 2, kind, reach]);
  };
  for (const { ring } of ponds) {
    const turns = across(ring, true),
      room = rooms(ring);
    for (let i = 0; i < ring.length; i++) {
      const j = (i + 1) % ring.length,
        reach = room(ring[i], ring[j]);
      stretch(
        sets.shores,
        ...[ring[i], ring[j], turns[i], turns[j], PIECE.shore, reach],
      );
    }
  }
  for (const { lake, path } of water) {
    if (lake || path.length < 2) continue;
    const line = simplify(downhill(path, height), LONG);
    if (line.length < 2) continue;
    const points = extend(line),
      turns = across(points, false),
      wet = points.map((p) => ponds.some((lake) => inside(p, lake)));
    // A stream ends where it enters a lake. Maps draw it on to the far side.
    for (let i = 0; i < points.length - 1; i++) {
      const [a, b] = [points[i], points[i + 1]],
        square = Math.atan2(b[0] - a[0], a[1] - b[1]);
      if (wet[i] && wet[i + 1]) continue;
      if (wet[i + 1]) {
        const [shore, mouth] = landing(a, b, ponds);
        stretch(sets.streams, a, shore, turns[i], square, PIECE.stream);
        stretch(sets.streams, shore, mouth, square, square, PIECE.intoB);
      } else if (wet[i]) {
        const [shore, mouth] = landing(b, a, ponds);
        stretch(sets.streams, mouth, shore, square, square, PIECE.intoA);
        stretch(sets.streams, shore, b, square, turns[i + 1], PIECE.stream);
      } else stretch(sets.streams, a, b, turns[i], turns[i + 1], PIECE.stream);
    }
  }
  const made = {},
    wide = Math.ceil((2 * radius) / CELL),
    wet = new Uint8Array(wide * wide),
    cell = (v) =>
      Math.max(0, Math.min(wide - 1, Math.floor((v + radius) / CELL)));
  const all = Object.entries(sets).map(([name, pieces]) => {
    const side = Math.min(4, Math.ceil(Math.sqrt(pieces.length / SHARE))),
      blocks = Array.from({ length: side * side }, () => []),
      at = (v) =>
        Math.max(
          0,
          Math.min(side - 1, Math.floor(((v + radius) / (2 * radius)) * side)),
        );
    for (const p of pieces)
      blocks[at((p[1] + p[3]) / 2) * side + at((p[0] + p[2]) / 2)].push(p);
    return [name, blocks.filter((block) => block.length)];
  });
  let bundles = 0;
  for (const [, blocks] of all)
    for (const block of blocks) bundles += Math.ceil(block.length / BUNDLE);
  const pieces = new Int16Array(
    Math.max(1, Math.ceil((bundles * BUNDLE) / ROW)) * ROW * 8,
  );
  let first = 0;
  for (const [name, blocks] of all)
    made[name] = blocks.map((block) => {
      const low = [Infinity, Infinity],
        high = [-Infinity, -Infinity],
        start = first;
      block.forEach((p, k) => {
        const from = (start * BUNDLE + k) * 8,
          places = p[6] === PIECE.lake ? 6 : 4,
          least = [Infinity, Infinity],
          most = [-Infinity, -Infinity];
        for (let i = 0; i < 6; i++) pieces[from + i] = Math.round(p[i] * 2);
        pieces[from + 6] = p[6];
        pieces[from + 7] = p[7];
        for (let i = 0; i < places; i++) {
          least[i % 2] = Math.min(least[i % 2], p[i]);
          most[i % 2] = Math.max(most[i % 2], p[i]);
        }
        for (const i of [0, 1]) {
          low[i] = Math.min(low[i], least[i]);
          high[i] = Math.max(high[i], most[i]);
        }
        for (let j = cell(least[1]); j <= cell(most[1]); j++)
          wet.fill(1, j * wide + cell(least[0]), j * wide + cell(most[0]) + 1);
      });
      first += Math.ceil(block.length / BUNDLE);
      return { first: start, bundles: first - start, low, high };
    });
  return { pieces, sets: made, wet };
}
