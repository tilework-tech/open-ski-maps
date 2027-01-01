import * as T from "three";
import { figures } from "./astra/riders.js";

const smooth = T.MathUtils.smoothstep;
const coats = [0xff4529, 0xffad16, 0x0dbcb2, 0x245bee, 0xf72b67, 0x9ecb22].map(
  (c) => new T.Color(c),
);

// The carrier origin is on the cable. Pad heights put the hip on the cushion
// and the foot of a walking passenger on the cabin sill.
const drop = (cabin) => (cabin ? 12.93 : 11.82);
const point = new T.Vector3();
function local(out, { p, cos, sin }, x, y, z) {
  return out.set(p.x + x * cos + z * sin, p.y + y, p.z - x * sin + z * cos);
}
export function platforms(line, snow) {
  const { segments, path } = line,
    end = path.points.length - 1;
  line.summit = segments[end].start;
  line.pads = [0, end].map((i, index) => {
    const top = !!index,
      segment = segments[top ? end - 1 : 0],
      { cos, sin } = segment;
    const p = segments[i].a;
    const pad = { p, cos, sin, top };
    const direction = top ? 1 : -1;
    // The uphill lane is on the right even when the queue approaches from the left.
    pad.shift = !top && path.lift.queue === "left" ? -22.8 : 0;
    const foot = local(new T.Vector3(), pad, direction * 46, 0, pad.shift);
    foot.y = snow(foot.x, foot.z) + 0.12;
    pad.foot = foot;
    pad.level = p.y - drop(path.lift.archetype === "gondola");
    return pad;
  });
}

// Ramp and passenger sample the same plane. Each end is level through the
// safety stripe, then joins the snow outside the terminal railing.
export function rampPose(pad, matrix) {
  const dh = pad.foot.y - pad.level;
  const { cos, sin, top, shift } = pad;
  const center = local(point, pad, top ? 33 : -33, 0, shift / 2);
  center.y = (pad.level + pad.foot.y) / 2;
  // Shear the ramp across a left entrance so the upper edge stays flush.
  matrix.set(
    26 * cos - shift * sin,
    0,
    15 * sin,
    center.x,
    top ? dh : -dh,
    1,
    0,
    center.y,
    -26 * sin - shift * cos,
    0,
    15 * cos,
    center.z,
    0,
    0,
    0,
    1,
  );
}

export function passengers(group, snow, findExit) {
  const people = figures(group, "Passenger", 112);
  const frame = new T.Matrix4(),
    size = new T.Vector3(),
    turn = new T.Matrix4();
  /** `shown` shrinks the figures, so that they come and go without a jump. */
  function ride(line, i, s, carrier, cos, sin, cabin, shown = 1) {
    const { path, summit, pads, at } = line;
    if (!pads || !path.open || path.closed || path.stopped) return;
    // Extend the uphill coordinate backwards around the loading turn. A skier
    // can walk onto the pad while the empty seat is still behind the wheel.
    const d = s > at.cycle - 49 ? s - at.cycle : s;
    if (d > summit + 80) return;
    const top = d > summit / 2,
      pad = pads[+top],
      along = top ? d - summit : d;
    const seats = Math.max(1, Math.min(8, path.lift.seats ?? 2));
    const n = cabin ? 2 : Math.min(seats, 2 + (i % 3));
    const offset = top ? 1 : -1;
    if (top && along > 44 && pad.exit === undefined)
      pad.exit = findExit?.(pad.foot) ?? null;
    for (let j = 0; j < n; j++) {
      const slot = (j - (n - 1) * 0.5) * 1.95;
      const board = (i + j) % 3 === 0;
      const side = cabin ? (j ? 1 : -1) : 0;
      // Walk in through the outside door, one passenger after another.
      const approach = along * offset;
      const phase = approach + (cabin ? j * 4 : 0);
      const sit = 1 - smooth(phase, cabin ? -20 : -11, cabin ? -13 : -6);
      let yaw = Math.atan2(sin, cos),
        pitch = 0;
      let scale = 3.24;
      if (cabin) scale = 3.05;
      scale *= shown;
      if (cabin && phase <= -4) {
        const cross = smooth(phase, -14, -4);
        const seat = 1 - smooth(phase, -20, -14);
        const x = side * 2.4 * seat;
        const z = slot * 0.72 + cross * 5.9;
        point.set(
          carrier.x + cos * x + sin * z,
          carrier.y - drop(true) - 0.2 * seat,
          carrier.z - sin * x + cos * z,
        );
        yaw += T.MathUtils.lerp(
          side > 0 ? -offset * Math.PI : 0,
          (-offset * Math.PI) / 2,
          1 - seat,
        );
      } else if (!cabin && approach <= -10) {
        point.set(
          carrier.x + sin * slot,
          carrier.y - drop(false),
          carrier.z + cos * slot,
        );
      } else {
        // Wait on the stripe as the seat catches up. At the summit the
        // same curve in reverse leaves the seat behind on its return arc.
        const lead = cabin
          ? 0
          : 6 * smooth(approach, -10, 0) * (1 - smooth(approach, 0, 20));
        const x = along - offset * lead;
        const over = Math.max(0, x * offset - 20);
        const ramp = Math.min(over / 26, 1);
        const across = (cabin ? 5.9 + slot * 0.72 : slot) + pad.shift * ramp;
        local(point, pad, x, 0, across);
        point.y = T.MathUtils.lerp(pad.level, pad.foot.y, ramp);
        yaw = Math.atan2(pad.sin, pad.cos);
        if (cabin) yaw -= ((offset * Math.PI) / 2) * (1 - smooth(phase, -4, 2));
        const slope = smooth(over, 0, 3) * (1 - smooth(over, 23, 26));
        pitch =
          Math.atan2(
            offset * (pad.foot.y - pad.level),
            Math.hypot(26, pad.shift),
          ) * slope;
        yaw += Math.atan2(pad.shift, 26) * slope;
        if (approach > 46) {
          if (top && pad.exit) {
            const u = smooth(approach, 46, 80);
            point.x += (pad.exit.x - point.x) * u;
            point.z += (pad.exit.z - point.z) * u;
            yaw +=
              Math.atan2(
                Math.sin(pad.exit.yaw - yaw),
                Math.cos(pad.exit.yaw - yaw),
              ) * u;
          }
          point.y = snow(point.x, point.z) + 0.12;
        }
        scale *= top
          ? 1 - smooth(approach, 68, 80)
          : 1 - smooth(approach, 42, 49);
      }
      if (scale <= 0) continue;
      frame.makeRotationY(yaw);
      if (pitch) frame.multiply(turn.makeRotationZ(pitch));
      frame.scale(size.setScalar(scale)).setPosition(point);
      people.draw(
        frame,
        board,
        coats[(i * 3 + j * 5) % coats.length],
        0,
        sit,
        cabin && approach < 12,
      );
    }
  }
  return { ...people, ride };
}
