// Where people get from the snow to the deck of a lift and back. Stations are
// drawn larger than they are, so many stand close to their neighbors. This picks
// a way that stays clear of other stations, buildings and water.

/** How far the cable turns from the middle of a station, in meters. */
export const LANE = 10.8;
/** Half the width of a ramp up to its banks, and with them. */
export const HALF = 6.6,
  BERM = 9.3;
/** Places across a ramp that have to be clear. */
const TRACK = [0, -3, 3, -6, 6, -9, 9];
/** How far the deck reaches from the end of the cable. */
const EDGE = 20;
/** Length of a ramp, if nothing is in its way. */
export const RAMP = 26;
/** Skiers wait in lanes this far apart, and this far behind each other. */
export const ACROSS = 4.4,
  APART = 5.7;
/** The first of them stands this far behind the foot of the ramp. */
export const GAP = 3;
/** A full line has this many lanes, and this many people in each. */
const LANES = 5,
  ROWS = 8;
/** Stations that overlap move apart, each at most this far along its line. */
const SLIDE = 44;
/** They also leave this much room before each other, if they can. */
const FRONT = 14;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smooth = (v, lo, hi) => {
  const t = clamp((v - lo) / (hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Whether a lift has stations. A carpet and a rope tow have none. */
export const housed = ({ archetype, surface }) =>
  archetype !== "carpet" && surface !== "rope";

/** A rectangle around a place, `out` along an axis, `back` against it. */
const rectangle = (x, z, ux, uz, out, back, half) => ({
  x,
  z,
  ux,
  uz,
  out,
  back,
  half,
});
const corners = ({ x, z, ux, uz, out, back, half }) =>
  [
    [out, half],
    [out, -half],
    [-back, -half],
    [-back, half],
  ].map(([a, b]) => [x + ux * a - uz * b, z + uz * a + ux * b]);
/** Whether two rectangles overlap. */
function meet(a, b) {
  const all = [corners(a), corners(b)];
  for (const { ux, uz } of [a, b])
    for (const [p, q] of [
      [ux, uz],
      [-uz, ux],
    ]) {
      const [[lo, hi], [from, to]] = all.map((list) => {
        const along = list.map(([x, z]) => x * p + z * q);
        return [Math.min(...along), Math.max(...along)];
      });
      if (hi <= from || to <= lo) return false;
    }
  return true;
}
/** The station at a place, with its roof and decks. The axis points off the line. */
const footprint = ({ archetype }, x, z, ux, uz) =>
  archetype === "single"
    ? rectangle(x, z, ux, uz, 23, 34.5, 20)
    : rectangle(x, z, ux, uz, 22, 40, 20.3);

/** The place `far` along a line from one end, and the way back to that end. */
function along(path, top, far) {
  const at = (i) => path[top ? path.length - 1 - i : i];
  let i = 1;
  for (; i < path.length; i++) {
    const [a, b] = [at(i - 1), at(i)],
      d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!d) continue;
    if (far < d || i === path.length - 1) {
      const t = far / d,
        ux = (a[0] - b[0]) / d,
        uz = (a[1] - b[1]) / d;
      return { x: a[0] - ux * t * d, z: a[1] - uz * t * d, ux, uz };
    }
    far -= d;
  }
  return null;
}
/**
 * How far to move each end of each line along it, as [base, top] in meters, so
 * that no two stations stand in each other. Some stand side by side, and nothing
 * helps there.
 */
export function spread(lifts, fixed = () => null) {
  const ends = [],
    shifts = new Map(lifts.map((lift) => [lift, [0, 0]]));
  for (const lift of lifts) {
    const { path } = lift;
    if (!housed(lift) || path.length < 2) continue;
    let length = 0;
    for (let i = 1; i < path.length; i++)
      length += Math.hypot(
        path[i][0] - path[i - 1][0],
        path[i][1] - path[i - 1][1],
      );
    for (const top of [false, true]) {
      const placed = fixed(lift, top);
      const end = {
        lift,
        top,
        most: placed ?? Math.min(SLIDE, 0.2 * length),
        shift: placed ?? 0,
        at(shift) {
          const p = along(path, top, shift);
          return p && footprint(lift, p.x, p.z, p.ux, p.uz);
        },
      };
      end.now = end.at(end.shift);
      if (end.now) ends.push(end);
    }
  }
  const near = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) < 105,
    close = (a, b) => near(a, b) && meet(a, b),
    front = (r) => ({ ...r, out: r.out + FRONT });
  /** Whether a station stands in another one, or right before its ramp. */
  const jammed = (a, b) =>
    near(a, b) && (meet(front(a), b) || meet(a, front(b)));
  for (const [clash, most] of [
    [jammed, 2],
    [close, 1],
  ])
    for (let round = 0; round < most; round++)
      for (let i = 0; i < ends.length; i++)
        for (let j = i + 1; j < ends.length; j++) {
          const a = ends[i],
            b = ends[j];
          if (a.lift === b.lift || !clash(a.now, b.now)) continue;
          const others = ends.filter(
              (e) =>
                e !== a &&
                e !== b &&
                (near(e.now, a.now) || near(e.now, b.now)),
            ),
            crowd = (r) => others.filter((e) => clash(r, e.now)).length,
            before = crowd(a.now) + crowd(b.now);
          let best = null;
          for (let p = a.shift; p <= a.most; p += 4)
            for (let q = b.shift; q <= b.most; q += 4) {
              const cost = p + q + 0.1 * Math.abs(p - q);
              if (best && cost >= best.cost) continue;
              const [u, v] = [a.at(p), b.at(q)];
              if (!clash(u, v) && crowd(u) + crowd(v) <= before)
                best = { cost, p, q, u, v };
            }
          if (!best) continue;
          [a.shift, a.now, b.shift, b.now] = [best.p, best.u, best.q, best.v];
        }
  for (const { lift, top, shift } of ends) shifts.get(lift)[+top] = shift;
  return shifts;
}

/**
 * A way off a station, as straight pieces and bends. `out` counts meters from the
 * end of the cable, and `side` those to the side of the lane.
 */
function route({ x, z, ux, uz, wx, wz }, legs) {
  const starts = [];
  let out = 0,
    a = 0,
    b = 0,
    angle = 0;
  for (const { length, turn } of legs) {
    starts.push({ out, a, b, angle, length, turn });
    const c = Math.cos(angle),
      s = Math.sin(angle),
      r = turn ? length / turn : 0,
      ahead = turn ? r * Math.sin(turn) : length,
      aside = turn ? r * (1 - Math.cos(turn)) : 0;
    a += c * ahead - s * aside;
    b += s * ahead + c * aside;
    angle += turn;
    out += length;
  }
  starts.push({ out, a, b, angle, length: 1, turn: 0 });
  /** Sets the `x` and `z` of a place, and its heading away from the lift. */
  return (far, side, target) => {
    let k = starts.length - 1;
    while (k && starts[k].out > far) k--;
    const leg = starts[k],
      d = far - leg.out,
      bend = (leg.turn * d) / leg.length,
      r = leg.turn ? leg.length / leg.turn : 0,
      ahead = r ? r * Math.sin(bend) : d,
      aside = r ? r * (1 - Math.cos(bend)) : 0,
      c = Math.cos(leg.angle),
      s = Math.sin(leg.angle),
      hc = Math.cos(leg.angle + bend),
      hs = Math.sin(leg.angle + bend),
      p = leg.a + c * ahead - s * aside - hs * side,
      q = leg.b + s * ahead + c * aside + hc * side;
    target.x = x + ux * p + wx * q;
    target.z = z + uz * p + wz * q;
    target.dx = ux * hc + wx * hs;
    target.dz = uz * hc + wz * hs;
    return target;
  };
}

/** From 0 at the deck to 1 at the foot of a ramp, level at both ends. */
function ease(t) {
  const k = 0.2;
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  if (t < k) return (t * t) / (2 * k * (1 - k));
  if (t > 1 - k) return 1 - ((1 - t) * (1 - t)) / (2 * k * (1 - k));
  return (t - k / 2) / (1 - k);
}

const degrees = Math.PI / 180,
  byCost = (a, b) => a.cost - b.cost;
/** How narrow a ramp can be, and what it costs, for where it has little room. */
const WIDTHS = [
  [1, 0],
  [0.68, 14],
  [0.5, 24],
];
/**
 * How people cross the deck: straight, closer to one of its sides, or around a
 * corner and off its long side. Each has its bends and what it costs.
 */
const DECKS = [
  { legs: [[20, 0]], cost: 0 },
  ...[-40, 40].map((v) => ({
    legs: [
      [5.3, 0],
      [8, v],
      [8, -v],
    ],
    cost: 9,
  })),
  ...[-50, 50].map((v) => ({
    legs: [
      [2.4, 0],
      [10, v],
      [10, -v],
    ],
    cost: 16,
  })),
  {
    legs: [
      [4, 0],
      [15, 90],
    ],
    cost: 24,
  },
].map(({ legs, cost }) => ({
  cost,
  // Snow fills the corner where people leave the deck beside its end.
  apron: legs.length > 1 ? 8 : 0,
  edge: legs.reduce((sum, [length]) => sum + length, 0),
  legs: legs.map(([length, turn]) => ({ length, turn: turn * degrees })),
}));
/**
 * Ramps to try, the best on open snow first. `turns` has the bends of both halves.
 */
function rampPlans(left) {
  const out = [],
    usual = left ? -50 : 0,
    single = [0, 25, 50, 75, 95, 120].flatMap((v) => [v, -v]).slice(1),
    double = [45, 70].flatMap((v) => [
      [v, -v],
      [-v, v],
    ]);
  for (const length of [RAMP, 20, 15])
    for (const deck of DECKS)
      for (const [slim, narrow] of WIDTHS)
        for (const turns of [...single.map((v) => [v / 2, v / 2]), ...double]) {
          const [a, b] = turns,
            tight = Math.max(Math.abs(a), Math.abs(b)) * 2 * degrees;
          // The inner bank needs some room in a bend.
          if (tight * (BERM * slim + 1.5) > length) continue;
          if (a !== b && deck !== DECKS[0]) continue;
          out.push({
            length,
            deck,
            slim,
            turns: turns.map((v) => v * degrees),
            cost:
              0.16 * Math.abs(a + b - usual) +
              (a === b ? 0 : 0.14 * (Math.abs(a) + Math.abs(b))) +
              deck.cost +
              1.4 * (RAMP - length) +
              narrow,
          });
        }
  return out.sort(byCost);
}
/** The bends of a plan, from the end of the cable to the foot of the ramp. */
const course = ({ deck, length, turns }) => [
  ...deck.legs,
  ...turns.map((turn) => ({ length: length / 2, turn })),
];
/**
 * Places spread over a ramp, along and beside the axis of its lift, and how many of
 * the numbers belong to the edge of its own station.
 */
function track(plan) {
  const { deck, length, slim } = plan,
    place = route({ x: 0, z: 0, ux: 1, uz: 0, wx: 0, wz: 1 }, course(plan)),
    tracks = [],
    spot = {};
  const rows = (from, to, step) => {
    for (let out = deck.edge + from; out <= deck.edge + to; out += step)
      for (const side of TRACK) {
        place(out, side * slim, spot);
        tracks.push(spot.x, spot.z);
      }
  };
  rows(1, 4, 1.5);
  const leaving = tracks.length;
  // Every sixth row comes first, which finds most obstacles soon.
  const far = length + 1;
  for (const from of [3, 0, 1, 2, 4, 5]) rows(5.5 + 1.5 * from, far, 9);
  return { tracks: Float32Array.from(tracks), leaving };
}
/** Lines to try behind a ramp, to a side and perhaps with a bend away from it. */
const linePlans = (left) => {
  const side = left ? -1 : 1;
  return [0, 40, 80]
    .flatMap((v) =>
      [side, -side].map((to) => ({
        side: to,
        turn: -to * v * degrees,
        cost: 0.12 * v + (to === side ? 0 : 9),
      })),
    )
    .sort(byCost);
};
const sides = [false, true],
  RAMPS = sides.map(rampPlans),
  LINES = sides.map(linePlans),
  // Without a deck, people wait somewhere around the end of the line.
  BARE = [0, 35, -35, 70, -70, 100, -100].map((v) => ({
    length: 0,
    slim: 1,
    turns: [v * degrees],
    cost: 0.16 * Math.abs(v),
  }));
/** The search ends once no ramp can be this much better. */
const ENOUGH = 8;
/** Side of a cell of the snow around a station that is looked at once, in meters. */
const CELL = 1;
/** Worse than any ramp in the open, and better than one through something. */
const NONE = 400;

/**
 * The way between each deck and the snow. An end has the `lift`, the `middle` of
 * its station, the end of the cable (`x`, `z`), the axis off the line (`ux`, `uz`)
 * and the side of its lane (`wx`, `wz`). `ramp` tells whether there is a deck,
 * `level` high, and `queue` whether people wait there, `ahead` meters off without
 * one. The second argument is what stands around: the `stations` and `towers`
 * of all lifts, buildings, water, roads and lodges. `woods` tells where trees are.
 */
export function approaches(
  ends,
  {
    stations: others = [],
    towers = [],
    buildings = [],
    water = [],
    roads = [],
    lodges = [],
    woods,
  },
  snow,
) {
  const walls = [];
  const outline = (path, margin, hard) => {
    let [west, east, north, south] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const [x, z] of path) {
      west = Math.min(west, x);
      east = Math.max(east, x);
      north = Math.min(north, z);
      south = Math.max(south, z);
    }
    walls.push({ path, margin, hard, west, east, north, south });
  };
  for (const { path } of buildings) outline(path, 0.5, true);
  // Keep the porch of a lodge free, and roads, where there is other snow.
  for (const { path, name } of buildings) {
    const middle = [0, 1].map(
      (k) => path.reduce((sum, p) => sum + p[k], 0) / path.length,
    );
    if (
      lodges.some(
        (l) =>
          (name && l.name === name) ||
          Math.hypot(l.x - middle[0], l.z - middle[1]) < 38,
      )
    )
      outline([...path, path[0]], 8, false);
  }
  for (const { path } of roads) outline(path, 6, false);
  for (const { path, lake, kind, underground } of water)
    if (!underground)
      if (lake) outline(path, 1, true);
      else outline(path, kind === "river" ? 12 : 7, false);
  const stations = others.map(({ lift, top, middle, ux, uz }) => ({
      lift,
      top,
      ...footprint(lift, middle.x, middle.z, ux, uz),
    })),
    taken = towers.map(({ x, z }) => rectangle(x, z, 1, 0, 3, 3, 3));

  const spot = {},
    // Where each plan goes, for as long as the search takes.
    spots = new Map(),
    remember = (plan) => spots.set(plan, track(plan)).get(plan);
  /**
   * What stands within `reach` of an end. Returns a function that gives 0 for open
   * snow, 1 for what people rather avoid, and 2 for a place in something.
   */
  function surroundings(end, reach) {
    const near = [...stations, ...taken].filter(
        (r) =>
          r.end !== end && Math.hypot(r.x - end.x, r.z - end.z) < reach + 45,
      ),
      outlines = walls.flatMap((w) =>
        end.x > w.west - reach &&
        end.x < w.east + reach &&
        end.z > w.north - reach &&
        end.z < w.south + reach
          ? within(w, end, reach + 20)
          : [],
      );
    const look = (x, z, margin, leaving) => {
      for (const r of near) {
        // A ramp starts at its own station.
        if (leaving && r.lift === end.lift && r.top === end.top) continue;
        const dx = x - r.x,
          dz = z - r.z,
          a = dx * r.ux + dz * r.uz,
          b = dz * r.ux - dx * r.uz;
        if (
          a < r.out + margin &&
          a > -r.back - margin &&
          Math.abs(b) < r.half + margin
        )
          return 2;
      }
      let worst = 0;
      for (const w of outlines) {
        const m = w.margin + margin;
        if (
          x < w.west - m ||
          x > w.east + m ||
          z < w.north - m ||
          z > w.south + m ||
          (worst && !w.hard) ||
          !touches(w, x, z, m)
        )
          continue;
        if (w.hard) return 2;
        worst = 1;
      }
      return worst;
    };
    // Most ways cross the same snow, so each place is only looked at once.
    const side = Math.ceil((2 * reach) / CELL),
      seen = new Map();
    const blocked = (x, z, margin = 0, leaving = false) => {
      const i = Math.floor((x - end.x + reach) / CELL),
        j = Math.floor((z - end.z + reach) / CELL);
      if (i < 0 || j < 0 || i >= side || j >= side)
        return look(x, z, margin, leaving);
      const key = leaving ? -1 : margin;
      let cells = seen.get(key);
      if (!cells) seen.set(key, (cells = new Uint8Array(side * side)));
      return (
        (cells[j * side + i] ||=
          1 +
          look(
            end.x - reach + (i + 0.5) * CELL,
            end.z - reach + (j + 0.5) * CELL,
            margin,
            leaving,
          )) - 1
      );
    };
    blocked.look = look;
    blocked.crowd = near.length + outlines.length;
    return blocked;
  }
  /** What is wrong with a ramp, or `NONE` if it runs into something. */
  function judge(end, blocked, { place, length, foot }, plan) {
    const { x, z, ux, uz, wx, wz } = end,
      { tracks, leaving } = spots.get(plan) ?? remember(plan);
    let cost = 0;
    for (let i = 0; i < tracks.length; i += 2) {
      const a = tracks[i],
        b = tracks[i + 1],
        hit = blocked(
          x + ux * a + wx * b,
          z + uz * a + wz * b,
          1.6,
          i < leaving,
        );
      if (hit > 1) return NONE;
      cost += 2 * hit;
    }
    // The snow beyond the foot should be open too.
    if (!end.queue)
      for (const out of [4, 8, 12])
        for (const side of [0, -6, 6]) {
          place(foot + out, side, spot);
          if (blocked(spot.x, spot.z) > 1) cost += 12;
        }
    place(foot, 0, spot);
    const drop = end.level - snow(spot.x, spot.z);
    return (
      cost +
      (drop < 0 ? -4 * drop : 90 * Math.max(0, drop / length - 0.55)) +
      (woods?.(spot.x, spot.z) ? 3 : 0)
    );
  }
  /** How many people fit in a line, and what is wrong with its place. */
  function room(blocked, place, begin, side) {
    let rows = ROWS,
      lanes = 0,
      cost = 0;
    const open = (row, lane) => {
      place(begin + GAP + row * APART, side * (1.2 + lane * ACROSS), spot);
      const hit = blocked(spot.x, spot.z, 2.6);
      cost += Math.min(hit, 1) + (woods?.(spot.x, spot.z) ? 0.7 : 0);
      return hit < 2;
    };
    while (lanes < LANES) {
      let row = 0;
      while (row < rows && open(row, lanes)) row++;
      if (row < rows) {
        if (lanes) break;
        // The first lane says how long all of them are.
        rows = row > 1 ? row : 0;
        if (!rows) break;
      }
      lanes++;
    }
    const people = rows * lanes;
    cost += people < 16 ? 6 * (16 - people) : 0.2 * (ROWS * LANES - people);
    place(begin, 0, spot);
    const from = snow(spot.x, spot.z);
    place(begin + 46, 0, spot);
    const grade = Math.abs(snow(spot.x, spot.z) - from) / 46;
    return { rows, lanes, cost: cost + 60 * Math.max(0, grade - 0.3) };
  }
  /** The best line behind the foot of a way that costs less than `most`. */
  function wait(end, blocked, { legs, foot }, most = Infinity) {
    let best = null;
    for (const { side, turn, cost: worse } of LINES[+!!end.left]) {
      if (worse >= (best?.cost ?? most)) break;
      const bend = turn ? 9 : 0,
        place = route(end, bend ? [...legs, { length: bend, turn }] : legs),
        begin = foot + bend,
        found = room(blocked, place, begin, side),
        cost = worse + found.cost;
      if (cost < (best?.cost ?? most))
        best = { ...found, place, begin, side, cost };
    }
    return best;
  }
  const nobody = { rows: 0, lanes: 0, side: 1, begin: 0 };
  /** The best ramp of an end, or just the way people take on a bare one. */
  function choose(end) {
    const blocked = surroundings(end, 105);
    let best = null;
    if (end.ramp) {
      const { legs, edge } = DECKS[0];
      best = {
        ramp: false,
        cost: NONE,
        legs,
        edge,
        foot: edge,
        slim: 1,
        ...nobody,
      };
      best.place = route(end, legs);
    }
    for (const plan of end.ramp ? RAMPS[+!!end.left] : BARE) {
      const worth = best?.cost ?? Infinity;
      // A little better is not worth the search.
      if (plan.cost + ENOUGH >= 0.45 * worth) break;
      const { length, deck, slim, turns } = plan,
        legs = deck ? course(plan) : [{ length: end.ahead, turn: turns[0] }],
        edge = deck ? deck.edge : end.ahead,
        foot = edge + length;
      const way = {
        ramp: !!length,
        legs,
        length,
        edge,
        foot,
        slim,
        apron: deck?.apron ?? 0,
        ...nobody,
      };
      way.place = route(end, legs);
      // The tightest bend to each side.
      if (length)
        way.bends = [-1, 1].map((sign) =>
          Math.max(0, ...turns.map((turn) => (sign * turn * 2) / length)),
        );
      way.cost = plan.cost + (length ? judge(end, blocked, way, plan) : 0);
      if (way.cost >= worth) continue;
      if (end.queue) {
        const line = wait(end, blocked, way, worth - way.cost);
        if (!line) continue;
        way.cost += line.cost;
      }
      best = way;
    }
    return best;
  }
  const ways = new Map();
  // Ramps come first, those with the least room before others.
  const crowds = new Map(ends.map((e) => [e, surroundings(e, 60).crowd]));
  for (const end of [...ends].sort((a, b) => crowds.get(b) - crowds.get(a))) {
    const way = choose(end);
    ways.set(end, way);
    if (!way.ramp) continue;
    for (let out = way.edge + 3; out <= way.foot; out += 7) {
      const { x, z, dx, dz } = way.place(out, 0, spot);
      taken.push({ end, ...rectangle(x, z, dx, dz, 4, 4, 10 * way.slim) });
    }
  }
  spots.clear();
  return ends.map((end) => {
    const way = ways.get(end),
      blocked = surroundings(end, 105);
    if (end.queue && (way.ramp || !end.ramp)) {
      const line = wait(end, blocked, way),
        { rows, lanes, side, begin, place } = line;
      Object.assign(way, { rows, lanes, side, begin, place });
      if (lanes) {
        const wide = (Math.min(2, lanes) * ACROSS) / 2,
          { x, z, dx, dz } = place(begin, side * (wide - 1), spot);
        taken.push({
          end,
          ...rectangle(x, z, dx, dz, GAP + rows * APART, 0, wide + 1),
        });
      }
    }
    return {
      ...end,
      ...way,
      /**
       * Returns whether a place is free for the banks, which may reach below their
       * own deck. Keeping all that stands around would take a lot of memory.
       */
      survey() {
        const { look } = surroundings(end, 105);
        return (x, z) => look(x, z, 1.6, true) < 2;
      },
      rise: way.ramp && riser(end, way, snow),
    };
  });
}

/** The parts of an outline that matter within `reach` of a place. */
function within(wall, { x, z }, reach) {
  const { path, hard } = wall,
    west = x - reach,
    east = x + reach,
    north = z - reach,
    south = z + reach;
  const near = ([a, b], [c, d]) =>
    Math.max(a, c) > west &&
    Math.min(a, c) < east &&
    Math.max(b, d) > north &&
    Math.min(b, d) < south;
  if (!hard) {
    const parts = [];
    for (let i = 1; i < path.length; i++)
      if (near(path[i - 1], path[i]))
        parts.push({ ...wall, path: [path[i - 1], path[i]] });
    return parts;
  }
  if (path.length < 24) return [wall];
  // Cut a large lake off at the sides of a square around the place.
  let cut = path;
  for (const [k, limit, sign] of [
    [0, west, 1],
    [0, east, -1],
    [1, north, 1],
    [1, south, -1],
  ]) {
    const out = [];
    for (let i = 0; i < cut.length; i++) {
      const a = cut[i],
        b = cut[(i + 1) % cut.length],
        from = sign * (a[k] - limit),
        to = sign * (b[k] - limit);
      if (from >= 0) out.push(a);
      if (from < 0 !== to < 0) {
        const t = from / (from - to);
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
    cut = out;
  }
  return cut.length > 2 ? [{ ...wall, path: cut }] : [];
}

/** Whether a place is in an outline or within `margin` of its edge. */
function touches({ path, hard }, x, z, margin) {
  let within = false;
  for (
    let i = hard ? 0 : 1, j = hard ? path.length - 1 : 0;
    i < path.length;
    j = i++
  ) {
    const [a, b] = path[i],
      [c, d] = path[j];
    if (hard && b > z !== d > z && x < ((c - a) * (z - b)) / (d - b) + a)
      within = !within;
    const ex = c - a,
      ez = d - b,
      t = clamp(((x - a) * ex + (z - b) * ez) / (ex * ex + ez * ez || 1), 0, 1);
    if (Math.hypot(a + ex * t - x, b + ez * t - z) < margin) return true;
  }
  return within;
}

/**
 * The height of a ramp at a place that is `out` along it. It is level at the
 * deck, never below the snow, and takes the shape of the snow toward its foot.
 */
function riser({ level }, { place, edge, foot }, snow) {
  const end = place(foot, 0, {}),
    low = snow(end.x, end.z) + 0.12;
  return (out, x, z) => {
    if (out <= edge) return level;
    const ground = snow(x, z) + 0.12;
    if (out >= foot) return ground;
    const t = (out - edge) / (foot - edge),
      deck = level + (low - level) * ease(t);
    return Math.max(ground, deck + (ground - deck) * smooth(t, 0.5, 1));
  };
}
