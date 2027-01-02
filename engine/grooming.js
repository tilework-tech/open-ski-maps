import * as T from "three";
import { contains } from "./geometry.js";
import { CLOSES, LATE, OPENS, SHUTS, isLit } from "./hours.js";
import { SHORTEST } from "./snowcats.js";

// Signed distance across the nearest groomed run. A moving window keeps the
// cost independent of resort size. Cells stand still on the ground and the
// texture repeats, so a pan only paints those that it uncovers.
const side = 768,
  step = 3,
  half = (side * step) / 2;
const wrap = (cell) => ((cell % side) + side) % side;
/** Machines groom this far to each side of the line of a run, in meters. */
const REACH = 28,
  // An ungroomed line keeps at least this much for itself, outside of a lane.
  CORE = 8;
// Corduroy fades out over this distance beside ungroomed snow.
const MARGIN = 6;
// A machine crosses whatever meets its run. This far to each side of the line,
// corduroy stays whole.
const LANE = 12;
// Machines stay at least this far from lift stations and from people who ski at
// night, in meters.
const APART = 45;
// Each cell holds whole 1/32 m of distance, and in its five low bits how much
// corduroy there is.
const METER = 32,
  FULL = 31,
  NOWHERE = (REACH + step) * METER * (FULL + 1);
const metersAt = (v) => (v >> 5) / METER;

/** The points of a line that move it by more than `slack` meters. */
function simplify(path, slack) {
  const keep = new Set([0, path.length - 1]),
    todo = [[0, path.length - 1]];
  for (let part; (part = todo.pop());) {
    const [from, to] = part,
      [a, b] = path[from],
      u = path[to][0] - a,
      v = path[to][1] - b,
      long = u * u + v * v || 1;
    let most = slack * slack,
      far = 0;
    for (let k = from + 1; k < to; k++) {
      const x = path[k][0] - a,
        z = path[k][1] - b,
        t = Math.max(0, Math.min(1, (x * u + z * v) / long)),
        d = (x - t * u) ** 2 + (z - t * v) ** 2;
      if (d > most) [most, far] = [d, k];
    }
    if (far) {
      keep.add(far);
      todo.push([from, far], [far, to]);
    }
  }
  return path.filter((_, k) => keep.has(k));
}
/** Visits places along a line, at most `step` meters apart. */
function stroll(path, step, visit) {
  path.forEach(([x, z], k) => {
    const [a, b] = path[k - 1] ?? [x, z],
      steps = Math.ceil(Math.hypot(x - a, z - b) / step) || 1;
    for (let s = k ? 1 : steps; s <= steps; s++)
      visit(a + ((x - a) * s) / steps, b + ((z - b) * s) / steps);
  });
}
/**
 * The longest part of each run that is at least `APART` meters away from all
 * `places`, which are lines or single points. Runs without room for a machine are
 * left out.
 */
function clearOf(places, runs) {
  const near = new Map(),
    cell = (v) => Math.floor(v / APART),
    // One number for each square of ground.
    at = (i, j) => i * 65536 + j;
  for (const path of places)
    stroll(path, APART / 3, (x, z) => {
      const key = at(cell(x), cell(z));
      if (!near.has(key)) near.set(key, []);
      near.get(key).push([x, z]);
    });
  const taken = (x, z) => {
    for (let i = cell(x) - 1; i <= cell(x) + 1; i++)
      for (let j = cell(z) - 1; j <= cell(z) + 1; j++)
        for (const [a, b] of near.get(at(i, j)) ?? [])
          if ((x - a) ** 2 + (z - b) ** 2 < APART ** 2) return true;
    return false;
  };
  return runs.flatMap((run) => {
    let best = { path: [], length: SHORTEST },
      part;
    stroll(run.path, APART / 3, (x, z) => {
      if (taken(x, z)) return (part = undefined);
      const [a, b] = part?.path.at(-1) ?? [x, z];
      part ??= { path: [], length: 0 };
      part.length += Math.hypot(x - a, z - b);
      part.path.push([x, z]);
      if (part.length > best.length) best = part;
    });
    return best.path.length ? [{ path: simplify(best.path, 0.5) }] : [];
  });
}
/** Rounds the bends of a mapped line, like a machine that turns on snow. */
function rounded(path) {
  const out = [path[0]];
  for (let k = 1; k < path.length - 1; k++) {
    const corner = path[k],
      ends = [path[k - 1], path[k + 1]].map(([x, z]) => {
        const dx = x - corner[0],
          dz = z - corner[1],
          len = Math.hypot(dx, dz),
          cut = len && Math.min(0.5, 25 / len);
        return [corner[0] + dx * cut, corner[1] + dz * cut];
      }),
      [a, b] = ends;
    const pieces = Math.min(5, Math.ceil(Math.abs(bend(a, corner, b)) / 0.2));
    if (pieces < 2) {
      out.push(corner);
      continue;
    }
    for (let i = 0; i <= pieces; i++) {
      const t = i / pieces,
        [p, q, r] = [(1 - t) ** 2, 2 * t * (1 - t), t * t];
      out.push([0, 1].map((n) => p * a[n] + q * corner[n] + r * b[n]));
    }
  }
  out.push(path.at(-1));
  return out;
}
/** How far a line turns at its middle point, in radians. */
function bend([a, b], [c, d], [e, f]) {
  const u = c - a,
    v = d - b,
    x = e - c,
    z = f - d;
  return Math.atan2(u * z - v * x, u * x + v * z);
}
/**
 * The parts of a line. `before` and `after` say how much of a circle of radius
 * 1 around each end the next part leaves open.
 */
function parts(path, ends) {
  const points = path.filter(
      ([x, z], k) => !k || x !== path[k - 1][0] || z !== path[k - 1][1],
    ),
    gap = (k) => {
      if (k === 0 || k === points.length - 1) return ends ? 1 : 0;
      const turn = Math.abs(bend(points[k - 1], points[k], points[k + 1]));
      return turn > Math.PI / 2 ? 1 : Math.sin(turn);
    };
  return points.slice(1).map((to, k) => ({
    from: points[k],
    to,
    before: gap(k),
    after: gap(k + 1),
  }));
}
// Reports change which runs are groomed, but not where the lines are.
const smooth = new WeakMap(),
  plain = new WeakMap();
const cached = (cache, path, make) => {
  if (!cache.has(path)) cache.set(path, make(path));
  return cache.get(path);
};
const groomedParts = (path) =>
    cached(smooth, path, () => parts(rounded(simplify(path, 0.5)), false)),
  bareParts = (path) =>
    cached(plain, path, () => parts(simplify(path, 0.5), true));

/**
 * Takes out the stretches of ungroomed lines that cross a groomed run, or lie on
 * one. Machines drive through there, so the run keeps its width. Lines beside a
 * run stay, and so do areas.
 */
function beside(exclusions, runs) {
  // The groomed parts near each square of ground.
  const square = 2 * REACH,
    near = new Map(),
    key = (x, z) => Math.floor(x / square) + "," + Math.floor(z / square);
  for (const { path } of runs.filter((run) => run.path.length > 1))
    for (const { from, to } of groomedParts(path)) {
      const [a, b] = from,
        [u, v] = [to[0] - a, to[1] - b],
        part = { a, b, u, v, long: u * u + v * v },
        steps = Math.ceil(Math.sqrt(part.long) / square),
        seen = new Set();
      for (let s = 0; s <= steps; s++)
        for (let dx = -square; dx <= square; dx += square)
          for (let dz = -square; dz <= square; dz += square)
            seen.add(key(a + (u * s) / steps + dx, b + (v * s) / steps + dz));
      for (const at of seen) {
        if (!near.has(at)) near.set(at, []);
        near.get(at).push(part);
      }
    }
  /** Whether a groomed run takes a place on a line with direction u, v. */
  const taken = (x, z, u, v) => {
    let least = square * square,
      turn = 0;
    for (const p of near.get(key(x, z)) ?? []) {
      const t = ((x - p.a) * p.u + (z - p.b) * p.v) / p.long,
        on = Math.max(0, Math.min(1, t)),
        d = (x - p.a - on * p.u) ** 2 + (z - p.b - on * p.v) ** 2;
      if (d >= least) continue;
      least = d;
      // The sine of the angle between the two lines.
      turn = Math.abs(p.u * v - p.v * u) / Math.sqrt(p.long * (u * u + v * v));
    }
    return least < CORE ** 2 || (least < square ** 2 && turn > 0.5);
  };
  return exclusions.flatMap((f) => {
    if (!f.path || f.area) return [f];
    const pieces = [];
    let piece = [];
    const end = () => {
      if (piece.length > 1) pieces.push({ ...f, path: piece });
      piece = [];
    };
    for (let k = 1; k < f.path.length; k++) {
      const [a, b] = f.path[k - 1],
        [u, v] = [f.path[k][0] - a, f.path[k][1] - b],
        steps = Math.ceil(Math.hypot(u, v) / 8);
      for (let s = 0; s < steps; s++) {
        const [t0, t1] = [s / steps, (s + 1) / steps],
          mid = (t0 + t1) / 2;
        if (taken(a + u * mid, b + v * mid, u, v)) {
          end();
          continue;
        }
        if (!piece.length) piece.push([a + u * t0, b + v * t0]);
        // Whole stretches stay one part.
        else if (s) piece.pop();
        piece.push([a + u * t1, b + v * t1]);
      }
    }
    end();
    return pieces;
  });
}

/** Whether a line comes within `width` of some cells. */
const reaches = (path, [i0, j0, i1, j1], width) => {
  let [west, north, east, south] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, z] of path) {
    west = Math.min(west, x);
    east = Math.max(east, x);
    north = Math.min(north, z);
    south = Math.max(south, z);
  }
  return (
    east + width >= i0 * step &&
    west - width <= i1 * step &&
    south + width >= j0 * step &&
    north - width <= j1 * step
  );
};

/** Paints the cells from i0, j0 up to and including i1, j1. */
function paint(data, runs, exclusions, cells) {
  const [i0, j0, i1, j1] = cells;
  const from = wrap(i0),
    to = from + i1 - i0 + 1;
  for (let j = j0; j <= j1; j++) {
    const row = wrap(j) * side;
    data.fill(NOWHERE, row + from, row + Math.min(side, to));
    if (to > side) data.fill(NOWHERE, row, row + to - side);
  }
  /** Visits the cells near some parts of a line with the distance to each. */
  function sweep(parts, width, visit) {
    for (const { from, to, before, after } of parts) {
      if (!reaches([from, to], cells, width)) continue;
      const [a, b] = from,
        [u, v] = to,
        len = Math.hypot(u - a, v - b),
        ux = (u - a) / len,
        uz = (v - b) / len,
        first = -before * width,
        last = len + after * width,
        top = Math.max(j0, Math.ceil((Math.min(b, v) - width) / step)),
        bottom = Math.min(j1, (Math.max(b, v) + width) / step);
      for (let j = top; j <= bottom; j++) {
        const z = j * step - b;
        // Where the row is close enough to the line, and beside this part.
        let x0 = Math.min(a, u) - width - a,
          x1 = Math.max(a, u) + width - a;
        if (uz) {
          const p = (z * ux - width) / uz,
            q = (z * ux + width) / uz;
          x0 = Math.max(x0, Math.min(p, q));
          x1 = Math.min(x1, Math.max(p, q));
        }
        if (ux) {
          const p = (first - z * uz) / ux,
            q = (last - z * uz) / ux;
          x0 = Math.max(x0, Math.min(p, q));
          x1 = Math.min(x1, Math.max(p, q));
        } else if (z * uz < first || z * uz > last) continue;
        const row = wrap(j) * side,
          start = Math.max(i0, Math.ceil((x0 + a) / step - 1e-6)),
          end = Math.min(i1, (x1 + a) / step + 1e-6);
        for (let i = start, k = wrap(start); i <= end; i++, k++) {
          if (k === side) k = 0;
          const x = i * step - a,
            along = x * ux + z * uz,
            d = x * uz - z * ux,
            beyond = along < 0 ? along : along > len ? along - len : 0;
          if (!beyond) visit(row + k, d);
          else {
            const far = Math.sqrt(d * d + beyond * beyond);
            if (far <= width) visit(row + k, d < 0 ? -far : far);
          }
        }
      }
    }
  }
  /** Leaves corduroy in a cell for as much as `spare` meters or the lane allow. */
  const limit = (at, spare) => {
    const lane = LANE + MARGIN - Math.abs(metersAt(data[at])),
      level =
        Math.max(0, Math.min(FULL, (Math.max(spare, lane) / MARGIN) * FULL)) |
        0;
    if (level < (data[at] & FULL)) data[at] = (data[at] & ~FULL) | level;
  };
  // Beyond the reach there are distances for the cells that an edge crosses.
  for (const { path } of runs)
    if (reaches(path, cells, REACH + step))
      sweep(groomedParts(path), REACH + step, (at, d) => {
        if (Math.abs(d) < Math.abs(metersAt(data[at])))
          data[at] = (Math.round(d * METER) << 5) | FULL;
      });
  for (const { type, path, area, glade, width_m = 68 } of exclusions) {
    const apart = area || type === "offmap",
      width = apart ? CORE : glade ? width_m / 2 : REACH;
    if (!path || !reaches(path, cells, width + MARGIN)) continue;
    sweep(bareParts(path), width + MARGIN, (at, d) => {
      if (!(data[at] & FULL)) return;
      const far = Math.abs(d);
      if (apart) return limit(at, far - CORE);
      // Beside a run that is not groomed, corduroy stops halfway.
      const halfway = far - Math.abs(metersAt(data[at]));
      limit(at, Math.max(far - width, Math.min(far - CORE, halfway)));
    });
    if (!area) continue;
    const xs = path.map((p) => p[0]),
      zs = path.map((p) => p[1]),
      right = Math.min(i1, Math.max(...xs) / step),
      bottom = Math.min(j1, Math.max(...zs) / step);
    for (
      let j = Math.max(j0, Math.ceil(Math.min(...zs) / step));
      j <= bottom;
      j++
    )
      for (
        let i = Math.max(i0, Math.ceil(Math.min(...xs) / step));
        i <= right;
        i++
      ) {
        const at = wrap(j) * side + wrap(i);
        if (data[at] & FULL && contains([i * step, j * step], path))
          limit(at, 0);
      }
  }
}

/**
 * Corduroy around a point. Returns a function that gives the signed distance
 * across the run at x and z, or null where the snow is bare.
 */
export function groomingField(runs, exclusions, cx, cz) {
  const data = new Int16Array(side * side),
    i0 = Math.round(cx / step) - side / 2,
    j0 = Math.round(cz / step) - side / 2;
  paint(data, runs, beside(exclusions, runs), [
    i0,
    j0,
    i0 + side - 1,
    j0 + side - 1,
  ]);
  return (x, z) => {
    const i = Math.round(x / step),
      j = Math.round(z / step);
    if (i < i0 || i >= i0 + side || j < j0 || j >= j0 + side) return null;
    const v = data[wrap(j) * side + wrap(i)],
      d = metersAt(v);
    return v & FULL && Math.abs(d) <= REACH ? d : null;
  };
}

// Machines need this long for a mountain, in hours.
const SHIFT = 3;
/**
 * How far skiers have worn corduroy down, from 0 for fresh to 1. It is a look for
 * the time of day and not a measurement, so no panel and no card may repeat it.
 * `lit` tells whether people ski here at night, so that machines start later.
 */
export function skiedOut(hour, lit) {
  const day = Math.max(0, (hour - OPENS) / (SHUTS - OPENS)),
    since = hour - (lit ? LATE : CLOSES);
  // The first skiers hardly leave a mark.
  return Math.max(0, Math.min(day ** 1.5, 1, 1 - since / SHIFT));
}
// The hour that each kind of light stands for, when a page picks one. At night
// machines have been there.
const HOURS = {
  Morning: OPENS,
  Midday: 12.5,
  "Golden Hour": 15.5,
  Alpenglow: 16.5,
  Night: 24,
};

// Corduroy is drawn up to this far from the eye, in meters.
const SEEN = 1450;
// How far the eye or the view may move before the window follows, and how far
// ahead of the eye its middle is. Together they keep its edge beyond the fade.
const SLACK = 300,
  AHEAD = 600;
const field = (size) =>
  new T.DataTexture(
    new Int16Array(size * size),
    size,
    size,
    T.RedIntegerFormat,
    T.ShortType,
  );
export function corduroy(pack) {
  // The GPU draws no ground at all while a sampler of whole numbers has a
  // texture of another kind, so a single texel waits for the first close view.
  const ribs = { value: field(1) },
    center = new T.Vector2(),
    // Work roads lie on the ski runs that machines groom in winter.
    outside = pack.offmap.filter((f) => f.kind !== "track"),
    skied = { value: 0 },
    tint = { value: new T.Vector3() },
    lights = pack.trails.filter((t) => t.lit).map(({ path }) => path),
    lit = isLit(pack.mountain, pack.trails),
    stations = pack.lifts.flatMap(({ path }) => [[path[0]], [path.at(-1)]]),
    nobody = [];
  ribs.value.needsUpdate = true;
  let day,
    report,
    runs = [],
    open, // Those with room for machines, and of these
    early, // the parts away from people who ski at night.
    excluded = [],
    ready = false;
  const enabled = { value: false };
  return {
    uniforms: {
      ribs,
      ribCenter: { value: center },
      ribbed: enabled,
      skied,
      ribTint: tint,
    },
    covers(x, z) {
      if (!enabled.value) return false;
      const v =
        ribs.value.image.data[
          wrap(Math.round(z / step)) * side + wrap(Math.round(x / step))
        ];
      return (v & FULL) > FULL / 2 && Math.abs(metersAt(v)) < REACH;
    },
    /** Wears corduroy down for the time that the map shows. */
    wear({ auto, sky }) {
      skied.value = skiedOut(auto ? sky.localHour : HOURS[sky.time], lit);
    },
    /** How much ridges change each color of the snow, in that light. */
    tone({ snow, shade }, night) {
      const much = night ? 0.72 : 1;
      tint.value.fromArray(
        snow.map((v, i) => much * (1.38 - (1.1 * shade[i]) / v)),
      );
    },
    /**
     * The runs that machines may be on then. While people ski under lights, they
     * keep to the dark ones. Where nobody knows which runs have lights, they wait.
     */
    working({ auto, sky }) {
      if (!sky.grooming) return nobody;
      if (!open) {
        open = clearOf(stations, runs);
        // A hill may be too small to keep away from its lifts.
        if (!open.length) open = runs;
      }
      if (!(lit && auto && sky.localHour > 12 && sky.localHour < LATE))
        return open;
      if (!lights.length) return nobody;
      // Whatever a report says by day, lights may be on at any of them.
      early ??= clearOf(lights, open);
      return early;
    },
    update(previous) {
      const list = pack.ops.groomingList(previous);
      if (day === previous && report === list) return runs;
      day = previous;
      report = list;
      runs = [];
      open = early = undefined;
      excluded = [...outside];
      for (const t of pack.trails) {
        const path = pack.ops.groomedPath(t, previous);
        if (path) runs.push({ path });
        else excluded.push(t);
      }
      ready = false;
      return runs;
    },
    /** Keeps the window on the ground between the eye and what it looks at. */
    focus({ x, y, z }, target) {
      enabled.value = runs.length > 0 && y < pack.height(x, z) + SEEN;
      if (!enabled.value) return;
      const dx = target.x - x,
        dz = target.z - z,
        ahead = Math.min(4, AHEAD / (Math.hypot(dx, dz) || 1)),
        cx = x + dx * ahead,
        cz = z + dz * ahead;
      if (
        ready &&
        Math.max(Math.abs(center.x - cx), Math.abs(center.y - cz)) < SLACK
      )
        return;
      if (!ready) excluded = beside(excluded, runs);
      const i = Math.round(cx / step),
        j = Math.round(cz / step),
        right = i - center.x / step,
        down = j - center.y / step;
      center.set(i * step, j * step);
      // Overview maps never sample corduroy. Allocate both the field and its
      // GPU texture on the first close view of a groomed mountain.
      if (ribs.value.image.width < side) {
        ribs.value.dispose();
        ribs.value = field(side);
      }
      const { data } = ribs.value.image,
        [i0, j0] = [i - side / 2, j - side / 2],
        [i1, j1] = [i0 + side - 1, j0 + side - 1];
      // What a move uncovers are full columns on one side and rows on another.
      const uncovered =
        ready && Math.max(Math.abs(right), Math.abs(down)) < side
          ? [
              right > 0 && [i1 - right + 1, j0, i1, j1],
              right < 0 && [i0, j0, i0 - right - 1, j1],
              down > 0 && [i0, j1 - down + 1, i1, j1],
              down < 0 && [i0, j0, i1, j0 - down - 1],
            ].filter(Boolean)
          : [[i0, j0, i1, j1]];
      for (const cells of uncovered) paint(data, runs, excluded, cells);
      ribs.value.needsUpdate = ready = true;
    },
    dispose() {
      ribs.value.dispose();
    },
  };
}

// `ridges` gives the lit and shaded sides of four kinds of ridges at once, which
// are `size` m apart. `turned` is the angle of the sun, up from the snow, as seen
// along the run. The contrast goes before a pixel holds half a ridge.
export const ribsParsGLSL = `
 uniform highp isampler2D ribs; uniform vec2 ribCenter; uniform bool ribbed; uniform float skied; uniform vec3 ribTint;
 // The rest of a negative whole number is undefined, so move them all above 0.
 int ribAt(ivec2 cell){return texelFetch(ribs,(cell+${side * 64})%${side},0).r;}
 vec4 ridges(vec4 across,vec4 size,float turned,vec4 footprint){
  vec4 fine=footprint/size,side=cos(across*6.2832/size-turned);
  vec4 crisp=.3+.9*smoothstep(.02,.16,fine);
  crisp*=crisp;
  return side*sqrt((1.+crisp)/(side*side+crisp))*(1.-smoothstep(.22,.46,fine));
 }
`;
// How much of the snow at a place machines hold, and the `pattern` they leave. It comes before the small shapes
// of snow, which machines flatten. `timber` keeps corduroy off trees and `mask`
// off water. Snow that machines hold covers `rock`.
export const groomedGLSL = `
 float groomed=0.,pattern=0.;
 vec2 perX=dFdx(loc.xz),perY=dFdy(loc.xz);
 if(ribbed && dist<${SEEN}.){
  vec2 spot=loc.xz/${step}.,part=fract(spot);
  ivec2 cell=ivec2(floor(spot));
  ivec4 raw=ivec4(ribAt(cell),ribAt(cell+ivec2(1,0)),ribAt(cell+ivec2(0,1)),ribAt(cell+1));
  vec4 meters=vec4(raw>>5)/${METER}.;
  // Between two runs the side can change at once. Both are equally far there,
  // and ridges look the same on both sides, so forget the side.
  vec2 range=vec2(min(min(meters.x,meters.y),min(meters.z,meters.w)),max(max(meters.x,meters.y),max(meters.z,meters.w)));
  if(range.y-range.x>${(2.9 * step).toFixed(1)})meters=abs(meters);
  vec4 share=vec4((1.-part.x)*(1.-part.y),part.x*(1.-part.y),(1.-part.x)*part.y,part.x*part.y);
  float across=dot(meters,share);
  vec2 slope=vec2(mix(meters.y-meters.x,meters.w-meters.z,part.y),mix(meters.z-meters.x,meters.w-meters.y,part.x))/${step}.;
  float footprint=length(vec2(dot(slope,perX),dot(slope,perY)));
  vec2 inside=smoothstep(vec2(0.),vec2(80.),${half}.-abs(loc.xz-ribCenter));
  // The cover clears 8 m on each side of a run. Beyond that the woods end it,
  // seen over some meters, so one tree alone does not. Rock stays off the lane.
  float aside=smoothstep(7.,13.,abs(across));
  groomed=smoothstep(0.,1.,dot(vec4(raw&${FULL}),share)/${FULL}.)*(1.-smoothstep(${REACH - 4}.,${REACH}.,abs(across)))
   *(1.-timber)*(1.-mask.b)*(1.-aside*smoothstep(.35,.7,woodsNear(16.)))*(1.-rock.a*smoothstep(${LANE}.,${LANE + MARGIN}.,abs(across)))
   *inside.x*inside.y*(1.-smoothstep(${SEEN - 500}.,${SEEN}.,dist));
  rock.a*=1.-groomed;
  if(groomed>0.){
   // Close to the arctangent of light / .45.
   float light=dot(slope,toSun.xz);
   light*=2.04/(.775+abs(light));
   // Ridges join into wider ones, and those into the lanes of the machines, as
   // they grow small. Close up there are the fine grooves of the tiller. They take
   // the place of the lanes, which are faint by then and go first.
   bool fine=footprint<.23;
   float near=1.-smoothstep(.2,.42,footprint/2.),middle=1.-smoothstep(.2,.42,footprint/4.);
   // Most people ski down the middle, so corduroy lasts along the edges. It goes
   // in patches, and what is left are tracks that weave down the run.
   float gone=clamp(skied*(1.5-.85*smoothstep(5.,22.,abs(across))+.9*(scrap-.5)),0.,1.);
   vec4 much=vec4(vec3(.24,mix(.32,.07,near),fine?.2:mix(.44,.12,middle)*smoothstep(.23,.5,footprint))*(1.-.94*gone),.42*gone*smoothstep(.3,.7,scrap));
   pattern=dot(much,ridges(vec4(vec3(across),across+6.*weave),vec4(2.,4.,fine?.5:12.,3.4),light,footprint*vec4(1.,1.,1.,1.5)));
   groomed*=1.-.76*gone;
  }
 }
`;
// Runs before the haze, which covers corduroy like the snow around it.
export const ribsGLSL = `
  if(groomed>0.){
   // Sunlit snow is almost white, so there the shaded sides carry the relief.
   pattern-=.12+.2*smoothstep(.95,1.2,tone.g);
   tone*=1.+groomed*pattern*(1.-.15*sun)*ribTint;
  }
`;
