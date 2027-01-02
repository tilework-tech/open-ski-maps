// The runs that skiers may use now, and the ways down to them from a lift.
import * as T from "three";
import { random } from "./random.js";

const { clamp, lerp, smoothstep } = T.MathUtils;
// Meters between the points of a way down. After LONG, skiers stop at the
// bottom of the run that they are on, and in no case ski more than FARTHEST.
const STEP = 6,
  LONG = 2400,
  FARTHEST = 12000;
// How far from the ramp a run may start, and how far apart two runs may be for
// a skier to go on from one to the next.
const REACH = 140,
  HANDY = 65,
  HOP = 45,
  // The most runs that one lift feeds.
  MOST = 8;
// Points of one stretch of a way, which shows or hides as a whole.
const STRETCH = 16;
// Skiers leave the ramp straight for this many meters.
const STRAIGHT = STEP + 1;
// The tightest turn of a line, and the length of one step along it, in meters.
// STEP is a multiple of that.
const RADIUS = 9,
  STRIDE = 2;
// Half the width of a terminal with its landing, and some room beside it.
const TERMINAL = 23;
// The most that a skier coasts uphill, in exaggerated meters.
const COAST = 4,
  // The most that they skate up to reach one of several runs, or the only one.
  DETOUR = 12,
  SKATE = 20;
// The speed off the ramp, on gentle and steep snow, and at the bottom, in m/s.
export const GLIDE = 7.5;
const GENTLE = 5,
  STEEP = 9.5,
  HALT = 3;
// Comfortable changes of speed, in m/s².
const SPEED_UP = 0.7,
  SLOW_DOWN = 1;
// Without a run, skiers stand beside the top for a while. In seconds.
const REST = 26;

/** A run as its downhill line on the snow, or nothing if nobody skis it. */
function descent(trail, snow, rand) {
  if (
    trail.type !== "trail" ||
    trail.area ||
    trail.retired ||
    trail.outOfService ||
    trail.glade
  )
    return;
  const points = trail.path.map(([x, z]) => new T.Vector3(x, snow(x, z), z));
  const drop = points[0].y - points.at(-1).y;
  if (Math.abs(drop) < 5) return;
  if (drop < 0) points.reverse();
  const bounds = new T.Box3().setFromPoints(points).expandByScalar(12);
  // Distance along the centerline is independent of the spacing of map nodes.
  const distances = [0];
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    length += points[i].distanceTo(points[i - 1]);
    distances.push(length);
  }
  if (length < 60) return;
  const green = ["novice", "easy"].includes(trail.difficulty);
  const speed =
    (green ? 6 : trail.difficulty === "intermediate" ? 9 : 12) *
    (0.86 + 0.28 * rand());
  return {
    trail,
    points,
    bounds,
    distances,
    length,
    speed,
    width: Math.min(green ? 5 : 3.3, (trail.width_m ?? 16) * 0.32),
    frequency: (2 * Math.PI) / (green ? 70 : 42),
  };
}

/** The point of a run `at` meters from its top. */
export function sample({ points, distances }, at, target) {
  let lo = 0,
    hi = points.length - 1;
  while (hi - lo > 1) {
    const mid = (hi + lo) >> 1;
    if (distances[mid] <= at) lo = mid;
    else hi = mid;
  }
  return target.lerpVectors(
    points[lo],
    points[hi],
    (at - distances[lo]) / (distances[hi] - distances[lo]),
  );
}

/** How far a run is from a place on the map, and where along it that is. */
function nearest({ points, distances, bounds }, x, z, within) {
  let best = within,
    at;
  if (
    x < bounds.min.x - within ||
    x > bounds.max.x + within ||
    z < bounds.min.z - within ||
    z > bounds.max.z + within
  )
    return;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      dx = points[i].x - a.x,
      dz = points[i].z - a.z,
      squared = dx * dx + dz * dz;
    if (!squared) continue;
    const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / squared, 0, 1),
      distance = Math.hypot(a.x + dx * t - x, a.z + dz * t - z);
    if (distance >= best) continue;
    best = distance;
    at = lerp(distances[i - 1], distances[i], t);
  }
  if (at !== undefined) return { distance: best, at };
}

const point = new T.Vector3();
/** The points of a run from `at` until it ends or climbs for too long. */
function follow(run, at, snow) {
  const out = [];
  let low = Infinity;
  for (let d = at; d < Math.min(run.length, at + FARTHEST); d += STEP) {
    sample(run, d, point);
    const y = snow(point.x, point.z);
    low = Math.min(low, y);
    if (y > low + COAST) break;
    out.push({ x: point.x, z: point.z, width: run.width });
  }
  return out;
}

/** Points on a straight line from one place up to another. */
function link(from, to) {
  const n = Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / STEP);
  return Array.from({ length: n }, (_, i) => ({
    x: lerp(from.x, to.x, i / n),
    z: lerp(from.z, to.z, i / n),
    width: 0,
  }));
}

/**
 * Ski along a line from a place and heading, always toward a point a little
 * ahead. No turn is tighter than RADIUS, however sharp the corners of the line.
 */
function steer(from, line) {
  const out = [],
    near = (2 * RADIUS) ** 2,
    last = line.length - 1,
    cos = Math.cos(STRIDE / RADIUS),
    sin = Math.sin(STRIDE / RADIUS);
  let { x, z, dx, dz } = from,
    closest = Infinity;
  // Everything within a turn is skipped, so that nobody circles around a point.
  for (let i = 0, n = 1; n < line.length * 2 * (STEP / STRIDE); n++) {
    let toX = line[i].x - x,
      toZ = line[i].z - z,
      squared = toX * toX + toZ * toZ;
    while (i < last && squared < near) {
      i++;
      toX = line[i].x - x;
      toZ = line[i].z - z;
      squared = toX * toX + toZ * toZ;
    }
    // Go on to the end of the line, or as close to it as the last turn allows.
    if (i === last) {
      if (squared < STRIDE ** 2 || squared > closest) break;
      closest = squared;
    }
    const length = Math.sqrt(squared),
      ahead = dx * toX + dz * toZ,
      aside = dx * toZ - dz * toX;
    if (ahead > cos * length) {
      dx = toX / length;
      dz = toZ / length;
    } else {
      const turn = aside < 0 ? -sin : sin;
      [dx, dz] = [dx * cos - dz * turn, dx * turn + dz * cos];
    }
    x += dx * STRIDE;
    z += dz * STRIDE;
    if (n % (STEP / STRIDE) === 0)
      out.push({ x, z, width: line[i].width, dx, dz });
  }
  return out;
}

/** Bend the first stretch of a way down around the terminal at its start. */
function around(start, line) {
  const { x, z, back, aside, axis: { dx, dz } = start } = start;
  const near = line.slice(0, 80).map((p) => {
    const u = (p.x - x) * dx + (p.z - z) * dz + back,
      v = (p.z - z) * dx - (p.x - x) * dz + aside,
      room = TERMINAL * smoothstep(u, -70, -36) * (1 - smoothstep(u, 22, 42));
    return { p, v, room };
  });
  const inside = near.filter(({ v, room }) => Math.abs(v) < room);
  const side = inside.reduce((sum, { v }) => sum + v, 0) < 0 ? -1 : 1;
  for (const { p, v, room } of inside) {
    const shift = side * room - v;
    p.x -= dz * shift;
    p.z += dx * shift;
  }
}

/** Whether a way never climbs more than `most` above its lowest point so far. */
function downhill(line, snow, most) {
  let low = Infinity;
  return line.every(({ x, z }) => {
    const y = snow(x, z);
    low = Math.min(low, y);
    return y <= low + most;
  });
}

/**
 * Turns points into a way down with a place and a speed for every moment. The
 * speed follows the grade, and changes no faster than a skier would like.
 */
function way(line, snow) {
  const points = line.map(({ x, z }) => new T.Vector3(x, snow(x, z), z));
  const along = [0];
  for (let i = 1; i < points.length; i++)
    along.push(along[i - 1] + points[i].distanceTo(points[i - 1]));
  const n = Math.max(3, Math.round(along.at(-1) / STEP) + 1),
    step = along.at(-1) / (n - 1);
  const [x, y, z, width, speed, time] = Array.from(
    { length: 6 },
    () => new Float32Array(n),
  );
  for (let i = 0, j = 1; i < n; i++) {
    while (j < along.length - 1 && along[j] < i * step) j++;
    const t = clamp(
      (i * step - along[j - 1]) / (along[j] - along[j - 1] || 1),
      0,
      1,
    );
    x[i] = lerp(points[j - 1].x, points[j].x, t);
    z[i] = lerp(points[j - 1].z, points[j].z, t);
    width[i] = lerp(line[j - 1].width, line[j].width, t);
  }
  const bounds = new T.Box3();
  for (let i = 0; i < n; i++) {
    y[i] = snow(x[i], z[i]);
    bounds.expandByPoint(point.set(x[i], y[i], z[i]));
  }
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 2),
      b = Math.min(n - 1, i + 2),
      grade = (y[a] - y[b]) / ((b - a) * step);
    speed[i] = grade < -0.05 ? HALT : clamp(4.5 + 12 * grade, GENTLE, STEEP);
    // Slow down for a tight bend.
    const { x: ax, z: az } = point.set(x[i] - x[a], 0, z[i] - z[a]),
      { x: bx, z: bz } = point.set(x[b] - x[i], 0, z[b] - z[i]),
      bend = Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz));
    speed[i] = Math.min(
      speed[i],
      Math.max(HALT, Math.sqrt((4 * step * (b - a)) / (2 * bend + 1e-6))),
    );
  }
  // Turns begin gently, and reach no wider than the run allows.
  width[0] = width[n - 1] = 0;
  speed[0] = GLIDE;
  speed[n - 1] = HALT;
  for (let i = 1; i < n; i++) {
    width[i] = Math.min(width[i], width[i - 1] + 0.07 * step);
    speed[i] = Math.min(
      speed[i],
      Math.sqrt(speed[i - 1] ** 2 + 2 * SPEED_UP * step),
    );
  }
  for (let i = n - 2; i >= 0; i--) {
    width[i] = Math.min(width[i], width[i + 1] + 0.07 * step);
    // Off the ramp everyone has the same speed, also where the snow is flat.
    if (i)
      speed[i] = Math.min(
        speed[i],
        Math.sqrt(speed[i + 1] ** 2 + 2 * SLOW_DOWN * step),
      );
  }
  for (let i = 1; i < n; i++) {
    speed[i] = Math.max(
      speed[i],
      Math.sqrt(Math.max(0, speed[i - 1] ** 2 - 2 * SLOW_DOWN * step)),
    );
    time[i] = time[i - 1] + (2 * step) / (speed[i] + speed[i - 1]);
  }
  /** Meters after `seconds`, by the same even change of speed. */
  function reach(seconds) {
    let lo = 0,
      hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (time[mid] <= seconds) lo = mid;
      else hi = mid;
    }
    const t = clamp(seconds - time[lo], 0, time[hi] - time[lo]),
      gain = (speed[hi] - speed[lo]) / (time[hi] - time[lo]);
    return lo * step + speed[lo] * t + 0.5 * gain * t * t;
  }
  /**
   * The place `at` meters down, on a curve that the points pull on, so that a
   * heading never jumps. `heading` gets its direction, of any length.
   */
  function place(at, target, heading) {
    const i = clamp(Math.round(at / step), 0, n - 1),
      t = clamp(at / step - i, -0.5, 0.5),
      a = (0.5 - t) ** 2 / 2,
      b = 0.75 - t * t,
      c = (0.5 + t) ** 2 / 2;
    const nowX = x[i],
      nowZ = z[i],
      fromX = i ? x[i - 1] : 2 * nowX - x[1],
      fromZ = i ? z[i - 1] : 2 * nowZ - z[1],
      toX = i < n - 1 ? x[i + 1] : 2 * nowX - x[i - 1],
      toZ = i < n - 1 ? z[i + 1] : 2 * nowZ - z[i - 1];
    target.x = a * fromX + b * nowX + c * toX;
    target.y = y[i];
    target.z = a * fromZ + b * nowZ + c * toZ;
    if (heading) {
      heading.x = (t - 0.5) * fromX - 2 * t * nowX + (t + 0.5) * toX;
      heading.z = (t - 0.5) * fromZ - 2 * t * nowZ + (t + 0.5) * toZ;
    }
    return target;
  }
  function swing(at) {
    const i = clamp(Math.floor(at / step), 0, n - 2);
    return lerp(width[i], width[i + 1], clamp(at / step - i, 0, 1));
  }
  // Short stretches with the seconds at their ends, to tell which ones show.
  const stretches = [];
  for (let i = 0; i < n - 1; i += STRETCH) {
    const end = Math.min(n - 1, i + STRETCH),
      box = new T.Box3();
    for (let k = i; k <= end; k++)
      box.expandByPoint(point.set(x[k], y[k], z[k]));
    const sphere = box.getBoundingSphere(new T.Sphere());
    sphere.radius += 12;
    stretches.push({ sphere, from: time[i], to: time[end] });
  }
  return {
    seconds: time[n - 1],
    reach,
    place,
    swing,
    bounds: bounds.expandByScalar(12),
    stretches,
    shown: [],
  };
}

/** Nowhere to ski: glide clear of the ramp, stop beside the others and rest. */
function rest(start, snow) {
  const { x, z, dx, dz } = start;
  const bounds = new T.Box3();
  for (const d of [0, 20, 40])
    bounds.expandByPoint(
      point.set(x + dx * d, snow(x + dx * d, z + dz * d), z + dz * d),
    );
  return {
    resting: true,
    start,
    seconds: REST,
    reach(seconds, whim) {
      const stop = 10 + 26 * whim;
      return stop * (1 - Math.exp((-GLIDE * seconds) / stop));
    },
    place(at, target, heading) {
      target.x = x + dx * at;
      target.y = start.y;
      target.z = z + dz * at;
      if (heading) Object.assign(heading, { x: dx, z: dz });
      return target;
    },
    swing: (at) => 11 * smoothstep(at, 0, 20),
    bounds: bounds.expandByScalar(16),
    stretches: [
      { sphere: bounds.getBoundingSphere(new T.Sphere()), from: 0, to: REST },
    ],
    shown: [],
  };
}

export function descents({ trails, ops }, snow, state) {
  let all,
    key,
    available,
    known = new Map();
  function runs() {
    if (all) return all;
    const rand = random();
    all = trails.map((f) => descent(f, snow, rand)).filter(Boolean);
    return all;
  }
  /** Whether people ski a run at the selected time. */
  function usable({ trail }) {
    const { previous, style } = state,
      reported = ops.live || ops.known(previous);
    return (
      (style !== 3 || trail.lit) &&
      ops.running(trail, previous) &&
      (!reported || ops.reported(trail, previous))
    );
  }
  /** The way down from a place by `first`, and on by the runs it leads to. */
  function build(start, first, available, climb) {
    const taken = new Set(),
      line = [];
    for (let d = 0; d < STRAIGHT; d += STEP / 2)
      line.push({
        x: start.x + start.dx * d,
        z: start.z + start.dz * d,
        width: 0,
      });
    const ramp = line.length;
    let from = { ...start, ...line.at(-1) },
      next = first,
      length = 0,
      until;
    while (next) {
      const { run, at } = next;
      const leg = follow(run, at, snow);
      if (leg.length < 9) break;
      const plan = [...link(from, leg[0]), ...leg];
      if (!taken.size) around(start, plan);
      const stretch = steer(from, plan),
        merging = stretch.findIndex((p) => p.width > 0);
      if (
        merging < 0 ||
        !downhill(
          stretch.slice(0, merging + 1),
          snow,
          taken.size ? COAST : climb,
        )
      )
        break;
      taken.add(run);
      until ??= at + leg.length * STEP;
      line.push(...stretch);
      from = stretch.at(-1);
      length += stretch.length * STEP;
      if (length > LONG) break;
      next = candidates(from, available, HOP).find((c) => !taken.has(c.run));
    }
    return line.length > ramp
      ? { ...way(line, snow), start, run: first.run, at: first.at, until }
      : null;
  }
  /** Where to join each run close to a place, the closest first. */
  function candidates({ x, z }, available, within) {
    const out = [];
    for (const run of available) {
      const found = nearest(run, x, z, within);
      if (!found) continue;
      // Join ahead, so that skiers bend onto the run and not across it.
      const at = found.at + Math.max(32, 1.3 * found.distance);
      if (at < run.length - 50) out.push({ run, at, distance: found.distance });
    }
    return out.sort((a, b) => a.distance - b.distance);
  }
  /**
   * The `ways` down from the foot of a ramp: on all open runs nearby, or to one
   * place to rest if there are none. `dx` and `dz` are the heading there. The
   * terminal is `back` meters behind the foot and `aside` of its middle, along the
   * `axis` of the lift.
   */
  function exits(foot) {
    const now = ops.version * 4 + 2 * !!state.previous + (state.style === 3);
    if (key !== now) {
      key = now;
      // A new report often changes no run, and then every way stays.
      const next = runs().filter(usable);
      if (
        next.length !== available?.length ||
        next.some((run, i) => run !== available[i])
      ) {
        available = next;
        known = new Map();
      }
    }
    const spot = foot.x + "," + foot.z;
    if (known.has(spot)) return known.get(spot);
    const near = candidates(foot, available, REACH),
      ways = [],
      fed = new Set();
    for (const climb of [COAST, DETOUR, SKATE])
      for (const candidate of near) {
        const { run, distance } = candidate;
        // Cross the woods, or skate far, only if there is no other run.
        if (
          fed.has(run) ||
          ways.length >= MOST ||
          (ways.length && (distance > HANDY || climb === SKATE))
        )
          continue;
        const made = build(foot, candidate, available, climb);
        if (!made) continue;
        ways.push(made);
        fed.add(run);
      }
    const found = {
      ways: ways.length ? ways : [rest(foot, snow)],
      // Runs that start here and that nobody can get to from the ramp.
      missed: available.filter(
        (run) =>
          !fed.has(run) &&
          Math.hypot(run.points[0].x - foot.x, run.points[0].z - foot.z) <
            HANDY,
      ),
    };
    known.set(spot, found);
    return found;
  }
  return { runs, usable, exits };
}
