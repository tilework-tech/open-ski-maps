// SI units, +Y up. Heading zero travels along +Z, so a right turn goes toward -X.
const step = 1 / 120,
  gravity = 9.81;
export function surfaceType(groomed, wear, fresh, base) {
  if (fresh >= 5 && (!groomed || fresh >= 10)) return "Powder";
  if ((base < 10 && base != null) || (groomed && wear > 0.8)) return "Icy";
  if (groomed) return wear < 0.5 ? "Fresh Corduroy" : "Corduroy";
  return "Packed";
}

// Only build the spatial index on entry. The last slots of a stand can be padding.
export function trees({ places, blocks }) {
  const bins = new Map(),
    key = (a, b) => a + b * 65536;
  for (const { start, trees } of blocks)
    for (let i = start; i < start + trees; i++) {
      const at = key(
        Math.floor(places[4 * i] / 8),
        Math.floor(places[4 * i + 2] / 8),
      );
      let bin = bins.get(at);
      if (!bin) bins.set(at, (bin = []));
      bin.push(4 * i);
    }
  return (x, z) => {
    let least = Infinity;
    const a = Math.floor(x / 8),
      b = Math.floor(z / 8);
    for (let j = b - 1; j <= b + 1; j++)
      for (let i = a - 1; i <= a + 1; i++) {
        const bin = bins.get(key(i, j));
        if (bin)
          for (let k = 0; k < bin.length; k++) {
            const t = bin[k];
            least = Math.min(
              least,
              (places[t] - x) ** 2 + (places[t + 2] - z) ** 2,
            );
          }
      }
    return Math.sqrt(least);
  };
}

export function simulate(terrain, x, z, board = false) {
  let start, previousNear, pressed, queued;
  const { radius, condition, height } = terrain;
  const near =
    terrain.proximity ??
    ((s) => {
      s.distance = terrain.nearby(s.x, s.z);
    });
  const surface = terrain.surface ?? ((s) => condition(s.x, s.z));

  const s = { x, z, board, advance, reset, contact };
  function gradient() {
    s.snow = surface(s);
    s.gx = height(s.x + 0.5, s.z) - height(s.x - 0.5, s.z);
    s.gz = height(s.x, s.z + 0.5) - height(s.x, s.z - 0.5);
    s.angle = (Math.atan(Math.sqrt(s.gx * s.gx + s.gz * s.gz)) * 180) / Math.PI;
  }
  // A streamed height can change between the physics tick and the draw.
  function contact() {
    if (s.air || s.edge) return;
    s.y = height(s.x, s.z);
    s.drop = Math.max(0, start - s.y);
    gradient();
  }
  function reset() {
    start = height(x, z);
    s.remainder = s.grace = 0;
    queued = pressed = previousNear = false;
    Object.assign(s, {
      x,
      z,
      y: start,
      vx: 0,
      vy: 0,
      vz: 0,
      drop: 0,
      speed: 0,
      air: false,
      spin: 0,
      crash: 0,
      impact: 0,
      whoosh: 0,
      lean: 0,
      edge: false,
    });
    gradient();
    // On a rounded summit the first metre may be level.
    let best = start,
      heading = 0;
    for (let i = 0; i < 24; i++) {
      const a = (i * Math.PI) / 12,
        y = height(x - 12 * Math.sin(a), z + 12 * Math.cos(a));
      if (y < best) {
        best = y;
        heading = a;
      }
    }
    s.heading = heading;
    s.glade = false;
  }
  function tick(input, jump) {
    s.whoosh = Math.max(0, s.whoosh - step);
    s.impact = Math.max(0, s.impact - step * 3);
    if (s.edge) return;
    if (s.crash) {
      s.crash = Math.max(0, s.crash - step);
      if (!s.crash) s.grace = 1.6;
      return;
    }
    s.grace = Math.max(0, s.grace - step);
    const turn = input.turn || 0,
      brake = input.brake;
    s.lean += (turn - s.lean) * step * 8;
    gradient();
    const gx = s.gx,
      gz = s.gz,
      div = 1 + gx * gx + gz * gz;
    if (!s.air) {
      s.y = height(s.x, s.z);
      const powder = s.snow === "Powder",
        ice = s.snow === "Icy",
        fresh = s.snow === "Fresh Corduroy",
        grip = ice ? 1.5 : powder ? 4 : fresh ? 16 : 9;
      // Gravity projected onto the local plane. Lateral drift decays at the edge's
      // grip rate. Steering bends the velocity without creating kinetic energy.
      // Skate with the tuck control until the skis can glide on their own.
      const push = input.tuck && !brake && s.speed < 3 ? 2.4 : 0;
      const vx =
          s.vx - ((gravity * gx) / div + push * Math.sin(s.heading)) * step,
        vz = s.vz - ((gravity * gz) / div - push * Math.cos(s.heading)) * step;
      const vy = gx * vx + gz * vz,
        speed = Math.sqrt(vx * vx + vz * vz + vy * vy);
      let direction = speed ? Math.atan2(-vx, vz) : s.heading;
      if (speed < 0.15 && !turn) s.heading = direction;
      const delta = direction - s.heading;
      s.heading +=
        step *
        (s.lean * (s.board ? 1.35 : 1.12) +
          Math.atan2(Math.sin(delta), Math.cos(delta)) * (turn ? 0.4 : 2.2));
      const slip = s.heading - direction;
      direction += Math.atan2(Math.sin(slip), Math.cos(slip)) * grip * step;
      const loss =
        (brake ? 17 : 0) +
        (powder ? 0.33 : fresh ? 0.07 : 0.16) +
        speed * speed * ((input.tuck ? 0.003 : 0.006) + (powder ? 0.012 : 0)) +
        Math.abs(s.lean) * speed * 0.11;
      const dx = -Math.sin(direction),
        dz = Math.cos(direction),
        rise = gx * dx + gz * dz;
      const flat =
        Math.max(0, speed - step * loss) / Math.sqrt(1 + rise * rise);
      s.vx = dx * flat;
      s.vz = dz * flat;
      s.vy = rise * flat;
      // A concave transition pushes the rider up. A convex one cannot pull
      // them back down. Compare the outgoing tangent with the ballistic arc.
      const t = 0.11;
      if (
        jump ||
        (flat > 3 &&
          s.y + s.vy * t - 0.5 * gravity * t * t >
            height(s.x + s.vx * t, s.z + s.vz * t) + 0.045)
      ) {
        s.air = true;
        if (jump) s.vy += 4.5;
      }
    } else {
      s.spin += turn * step * 5;
    }
    s.x += s.vx * step;
    s.z += s.vz * step;
    if (Math.max(Math.abs(s.x), Math.abs(s.z)) >= radius) {
      s.edge = true;
      s.speed = 0;
      return;
    }
    const floor = height(s.x, s.z);
    if (s.air) {
      s.y += step * (s.vy - 0.5 * gravity * step);
      s.vy -= gravity * step;
      const normal = (s.vy - gx * s.vx - gz * s.vz) / div;
      if (s.y <= floor && normal < 0) {
        s.impact = Math.min(1, -normal * 0.22);
        s.vx += normal * gx;
        s.vz += normal * gz;
        s.vy -= normal;
        s.air = false;
        s.spin = 0;
      }
    }
    if (!s.air) s.y = floor;
    s.speed = Math.sqrt(s.vx * s.vx + s.vz * s.vz + s.vy * s.vy);
    s.drop = Math.max(0, start - s.y);
    near(s);
    const distance = s.distance;
    s.glade = distance < 8;
    if (distance < 0.66 && !s.grace && s.y - floor < 8) {
      s.crash = 1;
      s.speed = s.vx = s.vy = s.vz = s.spin = 0;
      s.air = false;
      s.y = floor;
    } else if (!previousNear && distance < 3 && s.speed > 4) s.whoosh = 0.35;
    previousNear = distance < 3;
  }
  function advance(dt, input) {
    if (input.jump && !pressed) queued = true;
    pressed = input.jump;
    s.remainder += Math.min(0.2, dt);
    while (s.remainder >= step) {
      tick(input, queued);
      queued = false;
      s.remainder -= step;
    }
  }
  reset();
  return s;
}
