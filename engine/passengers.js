import * as T from "three";
import { figures } from "./astra/riders.js";
import { GLIDE } from "./descents.js";

const smooth = T.MathUtils.smoothstep,
  { lerp } = T.MathUtils;
const coats = [0xff4529, 0xffad16, 0x0dbcb2, 0x245bee, 0xf72b67, 0x9ecb22].map(
  (c) => new T.Color(c),
);
/** The size of every skier near a lift or on a run. */
export const PERSON = 3.24;
/** Passengers shrink away between these distances from the eye, in meters. */
export const PEOPLE = [250, 340];
// People have slowed down this far from the end of the cable, or at the foot of a
// short ramp.
const CALM = 34;
// Where people wait for a chair and for a cabin, in meters from the load line.
const STRIPE = 5,
  DOOR = 1;
// How far to the side people step out of a cabin, in meters.
const ASIDE = 5.9;
// People leave the line this far behind the foot of the ramp, in meters.
const LINE = 18;

// The carrier origin is on the cable. Pad heights put the hip on the cushion
// and the foot of a walking passenger on the cabin sill.
const drop = (cabin) => (cabin ? 12.93 : 11.82);
const point = new T.Vector3(),
  spot = {};
/**
 * Both ends of a line, for `approaches` in approach.js. `cos` and `sin` give the
 * direction of the carriers there, which is uphill.
 */
export function platforms(line) {
  const { segments, path } = line,
    end = path.points.length - 1;
  line.summit = segments[end].start;
  line.pads = [0, end].map((i, index) => {
    const top = !!index,
      { cos, sin } = segments[top ? end - 1 : 0],
      p = segments[i].a;
    return {
      p,
      cos,
      sin,
      top,
      level: p.y - drop(path.lift.archetype === "gondola"),
    };
  });
}
/** Give both pads their way to the snow, and say where skiers start down. */
export function connect(line, ways, snow) {
  const { pads, path } = line;
  for (const [i, pad] of pads.entries()) {
    const way = (pad.way = ways[i]),
      { x, z } = way.place(way.foot, 0, spot);
    pad.foot = new T.Vector3(x, snow(x, z) + 0.12, z);
  }
  // People leave a cabin by its side, and glide off in that lane.
  const { way, foot, cos, sin } = pads[1],
    lane = path.lift.archetype === "gondola" ? ASIDE : 0,
    middle = path.points.at(-1),
    { x, z, dx, dz } = way.place(way.foot, lane, spot);
  line.start = {
    x,
    y: foot.y,
    z,
    dx,
    dz,
    lane,
    axis: { dx: cos, dz: -sin },
    // Where that is from the middle of the terminal.
    back: (x - middle.x) * cos - (z - middle.z) * sin,
    aside: (x - middle.x) * sin + (z - middle.z) * cos,
  };
}

/**
 * A number from 0 to 1 that stays with one passenger of one carrier. Neighbors
 * never have similar ones, so friends soon take different lines.
 */
function whim(i, j) {
  let n = Math.imul(i + 1, 0x9e3779b1);
  n = Math.imul(n ^ (n >>> 15), 0x85ebca6b);
  return (((n ^ (n >>> 13)) >>> 0) / 2 ** 32 + j * 0.38) % 1;
}
/** Everyone unloads alike, then settles into a pace of their own. */
const pace = (seconds, whim) =>
  seconds + ((whim - 0.5) * 0.24 * seconds * seconds) / (seconds + 8);
/** How people slow down from the speed of the cable to that of a glide. */
function unloading(speed, foot) {
  const calm = Math.min(speed, GLIDE),
    slow = Math.min(CALM, foot),
    brake = (speed * speed - calm * calm) / (2 * slow),
    until = (2 * slow) / (speed + calm);
  return {
    seconds: until + (foot - slow) / calm,
    reach: (t) =>
      t < until ? speed * t - (brake * t * t) / 2 : slow + calm * (t - until),
  };
}
/** Meters from the waiting spot, `seconds` before the carrier comes. */
const queued = (seconds, walk) =>
  walk * (seconds < 1 ? (seconds * seconds) / 2 : seconds - 0.5);

/**
 * `near` gives the size of a passenger at a place, from 0 to 1, and `shade` puts a
 * patch of shade under one.
 */
export function passengers(group, near, shade) {
  const people = figures(group, "Passenger", 112);
  const frame = new T.Matrix4(),
    size = new T.Vector3(),
    turn = new T.Matrix4();
  const load = (line, i) =>
    line.cabin(i)
      ? 2
      : Math.min(
          Math.max(1, Math.min(8, line.path.lift.seats ?? 2)),
          2 + (i % 3),
        );
  const seat = (n, j) => (j - (n - 1) * 0.5) * 1.95;
  const onBoard = (i, j) => (i + j) % 3 === 0;
  const coat = (i, j) => coats[(i * 3 + j * 5) % coats.length];
  /** How far to the side of the lane someone stands on the pad. */
  const across = (cabin, slot) => (cabin ? ASIDE + slot * 0.72 : slot);
  function draw(i, j, yaw, pitch, scale, sit, kit) {
    scale *= near(point);
    if (scale <= 0) return;
    frame.makeRotationY(yaw);
    if (pitch) frame.multiply(turn.makeRotationZ(pitch));
    frame.scale(size.setScalar(scale)).setPosition(point);
    people.draw(frame, onBoard(i, j), coat(i, j), 0, sit, kit);
  }
  /** The people in one carrier, from the moment they sit down or step in. */
  function ride(line, i, s, carrier, cos, sin) {
    const { summit, at } = line,
      cabin = line.cabin(i);
    // The cabin opens its doors before the load line.
    const d = s > at.cycle - 20 ? s - at.cycle : s;
    if (d > summit) return;
    const offset = d > summit / 2 ? 1 : -1,
      approach = offset > 0 ? d - summit : -d;
    const n = load(line, i);
    for (let j = 0; j < n; j++) {
      const slot = seat(n, j);
      let yaw = Math.atan2(sin, cos);
      if (!cabin) {
        if (approach > (offset > 0 ? 0 : -10)) return;
        point.set(
          carrier.x + sin * slot,
          carrier.y - drop(false),
          carrier.z + cos * slot,
        );
        draw(i, j, yaw, 0, PERSON, 1 - smooth(approach, -11, -6), 1);
        continue;
      }
      // Walk through the outside door, one passenger after another.
      const phase = approach + j * 4;
      if (phase > -4) continue;
      const side = j ? 1 : -1,
        cross = smooth(phase, -14, -4),
        seated = 1 - smooth(phase, -20, -14);
      const x = side * 2.4 * seated,
        z = slot * 0.72 + cross * ASIDE;
      point.set(
        carrier.x + cos * x + sin * z,
        carrier.y - drop(true) - 0.2 * seated,
        carrier.z - sin * x + cos * z,
      );
      yaw += lerp(
        side > 0 ? -offset * Math.PI : 0,
        (-offset * Math.PI) / 2,
        1 - seated,
      );
      // The cushion of a cabin is a little lower than that of a chair.
      draw(i, j, yaw, 0, lerp(PERSON, 3.05, seated), seated, 0);
    }
  }
  function elevation(way, out, side) {
    const { x, z } = way.place(out, side, spot);
    return way.rise(out, x, z);
  }
  /**
   * Someone on a pad or its ramp, `out` meters from the end of the cable along the
   * way to the snow, and facing the way they go.
   */
  function stand(pad, i, j, out, side, phase, cabin, scale = 1) {
    const { way, top } = pad,
      { edge, foot, rise } = way,
      heading = top ? 1 : -1;
    // Without a ramp there is nowhere to go from the deck.
    if (!rise && out > edge) return;
    // People close up where the ramp is narrow.
    side *= lerp(
      1,
      way.slim,
      smooth(out, edge - 6, edge) * (1 - smooth(out, foot - 7, foot)),
    );
    // How the snow falls or climbs over the length of the skis.
    const climb =
      out > edge
        ? (elevation(way, out + 1.6, side) - elevation(way, out - 1.6, side)) /
          3.2
        : 0;
    const { x, z, dx, dz } = way.place(out, side, spot);
    point.set(x, rise ? rise(out, x, z) : pad.level, z);
    let yaw = Math.atan2(-heading * dz, heading * dx);
    if (cabin) yaw -= ((heading * Math.PI) / 2) * (1 - smooth(phase, -4, 2));
    if (shade && scale > 0.3) shade(point, dx, dz, climb, scale);
    draw(
      i,
      j,
      yaw,
      Math.atan(heading * climb),
      PERSON * scale,
      cabin ? 0 : 1 - smooth(phase, -11, -6),
      cabin ? smooth(out, 10, 20) : 1,
    );
  }
  /** Everyone who walks up to a carrier at the base, in order of the line. */
  function arrive(line) {
    const { at, offset, speed, n: carriers } = line,
      pad = line.pads[0],
      { foot, side: lane } = pad.way,
      end = foot + (pad.way.rise ? LINE : 0);
    // A short line turns its chairs around before the slowest walk is over.
    const longest = Math.min(18, (at.cycle - 12) / speed);
    for (let i = 0; i < carriers; i++) {
      const s = at(offset, i),
        cabin = line.cabin(i),
        d = s > 10 ? s - at.cycle : s;
      if (d < -longest * speed) continue;
      const n = load(line, i);
      for (let j = 0; j < n; j++) {
        const phase = (cabin ? j * 4 : 0) - d;
        if (phase <= (cabin ? -4 : -10)) continue;
        // Friends leave the line one after the other and wait together.
        const walk = 4.2 + 1.3 * whim(i, j),
          wait = Math.max(0, (phase - (cabin ? 6 : 0)) / speed - 0.35 * j),
          caught = cabin ? smooth(-phase, -6, 4) : smooth(-phase, 2.5, 10),
          x = lerp(cabin ? DOOR : STRIPE, d, caught) - queued(wait, walk),
          out = -x;
        if (out >= end) continue;
        stand(
          pad,
          i,
          j,
          out,
          // They file out between the fences of the line, then spread out.
          across(cabin, seat(n, j) * (1 - 0.7 * smooth(out, foot - 12, foot))) +
            lane * 6 * smooth(out, foot, end),
          phase,
          cabin,
          (1 - smooth(out, end - 12, end)) *
            smooth(longest + d / speed, 0, 2.5),
        );
      }
    }
  }
  /** Everyone between the end of the cable and the foot of the ramp. */
  function leave(line) {
    const { at, offset, speed, summit, n: carriers } = line,
      { seconds, reach } = (line.unloading ??= unloading(
        speed,
        line.pads[1].way.foot,
      ));
    for (let i = 0; i < carriers; i++) {
      const d = at(offset, i) - summit,
        cabin = line.cabin(i);
      // The pace changes the time on the ramp by less than a tenth.
      if (d < -10 || d > 1.2 * seconds * speed) continue;
      const n = load(line, i);
      for (let j = 0; j < n; j++) {
        const phase = d + (cabin ? j * 4 : 0);
        if (phase <= (cabin ? -4 : 0)) continue;
        const t = d > 0 ? pace(d / speed, whim(i, j)) : 0;
        if (t >= seconds) continue;
        stand(
          line.pads[1],
          i,
          j,
          d > 0 ? reach(t) : d,
          across(cabin, seat(n, j)),
          phase,
          cabin,
        );
      }
    }
  }
  /** Everyone who rides a line, by carrier, with what never changes of them. */
  function crowd(line) {
    return Array.from({ length: line.n }, (_, i) => {
      const n = load(line, i);
      return Array.from({ length: n }, (_, j) => ({
        whim: whim(i, j),
        side: across(line.cabin(i), seat(n, j)) - line.start.lane,
        board: onBoard(i, j),
        color: coat(i, j),
      }));
    });
  }
  /**
   * Calls `visit(way, seconds, person)` for everyone who left the ramp, `seconds`
   * after that, on the parts of their way down that show. `way.shown` has the
   * seconds at the start and end of each such part, all between `from` and `until`.
   * `ahead` is how long ago the line was last moved.
   */
  function departed(line, ways, ahead, from, until, visit) {
    const { at, offset, speed, summit } = line,
      { seconds } = (line.unloading ??= unloading(
        speed,
        line.pads[1].way.foot,
      )),
      riders = (line.crowd ??= crowd(line)),
      { cycle } = at,
      now = (offset + ahead * speed) % cycle,
      // Nobody's pace is more than an eighth off.
      nearest = ((seconds + from) / 1.14) * speed,
      farthest = 1.14 * (seconds + until) * speed;
    for (let i = 0; i < riders.length; i++)
      // Whoever rode this carrier on its earlier trips is farther down.
      for (
        let d = (at(now, i) - summit + cycle) % cycle;
        d < farthest;
        d += cycle
      )
        if (d >= nearest)
          for (const person of riders[i]) {
            const since = pace(d / speed, person.whim) - seconds;
            if (since < 0) continue;
            const way = ways[Math.floor(person.whim * 997) % ways.length],
              { shown } = way;
            for (let k = 0; k < shown.length; k += 2)
              if (since >= shown[k] && since < shown[k + 1]) {
                visit(way, since, person);
                break;
              }
          }
  }
  return { ...people, ride, arrive, leave, departed };
}
