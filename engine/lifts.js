import { passengers, platforms, rampPose } from "./passengers.js";
import { SWAY, corral } from "./corral.js";
import * as T from "three";
import {
  constant,
  details,
  geometry,
  liftMaterial,
  numberPlates,
} from "./astra/models.js";
import { show } from "./instances.js";
import { distance } from "./navigation.js";
import { ropes } from "./ropes.js";

// The map exaggerates lift dimensions and speed to read at resort scale.
// Astra models face +X. The 3 m lane offset is measured from the tower center.
const scale = 3.6;
const lane = 3 * scale;
const blue = 0x102449;
const white = new T.Color(0xffffff);
const pos = new T.Vector3();

function heading(a, b) {
  return -Math.atan2(b.z - a.z, b.x - a.x);
}

function layout(lift, height, shared) {
  const carpet = lift.archetype === "carpet" || lift.surface === "rope";
  const stations = [];
  lift.path.forEach(([x, z], i) => {
    if (i && x === lift.path[i - 1][0] && z === lift.path[i - 1][1]) return;
    const top =
      i === 0 || i === lift.path.length - 1 || lift.skipTowers?.includes(i);
    stations.push(
      new T.Vector3(x, height(x, z) + (carpet ? 2 : top ? 21 : 32), z),
    );
  });
  if (stations.length < 2) return { lift, stations };
  if (lift.clearance_m)
    stations[0].y = height(stations[0].x, stations[0].z) + lift.clearance_m;
  // Leave space for both bullwheels where two lifts meet in one station.
  for (const start of [true, false]) {
    if (carpet || !shared[start ? 0 : 1]) continue;
    const center = stations.at(start ? 0 : -1),
      toward = stations.at(start ? 1 : -2);
    const shift = Math.min(0.4, 29 / center.distanceTo(toward));
    center.lerp(toward, shift);
    center.y = height(center.x, center.z) + 22;
  }
  const points = [stations[0]];
  for (let i = 1; i < stations.length; i++) {
    const a = stations[i - 1],
      b = stations[i];
    const distance = a.distanceTo(b);
    const n = Math.max(2, Math.ceil(distance / 16));
    const sag = Math.min(distance * 0.025, 5);
    for (let j = 1; j < n; j++) {
      const t = j / n,
        v = a.clone().lerp(b, t);
      const surface = height(v.x, v.z);
      v.y = carpet
        ? surface + 2
        : Math.max(v.y - 4 * t * (1 - t) * sag, surface + 21);
      points.push(v);
    }
    points.push(b);
  }
  if (!carpet) {
    for (let i = 0; i < points.length; i++) {
      const a = points[Math.max(i - 1, 0)],
        b = points[Math.min(i + 1, points.length - 1)],
        p = points[i];
      const yaw = heading(a, b),
        dx = Math.sin(yaw) * lane,
        dz = Math.cos(yaw) * lane;
      p.y = Math.max(
        p.y,
        height(p.x + dx, p.z + dz) + 20,
        height(p.x - dx, p.z - dz) + 20,
      );
    }
    // Keep both terminal approaches horizontal up to the end of each hood.
    const hoodLength = lift.archetype === "single" ? 14 : 35;
    for (const ordered of [points, [...points].reverse()]) {
      const anchor = ordered[0],
        flat = [];
      for (const p of ordered) {
        if (Math.hypot(p.x - anchor.x, p.z - anchor.z) > hoodLength) break;
        flat.push(p);
      }
      const y = Math.max(...flat.map((p) => p.y));
      for (const p of flat) p.y = y;
    }
  }
  if (!carpet) {
    stations[0] = points[0];
    stations[stations.length - 1] = points.at(-1);
  }
  return { lift, points, stations, carpet };
}

// Each leg follows its own side of the cable. Slow the carriers as they
// round the bullwheels, as on a real circulating line.
function loop(points, detachable) {
  const route = [];
  for (const side of [1, -1]) {
    const line = side === 1 ? points : [...points].reverse();
    line.forEach((p, i) => {
      const yaw = heading(
        line[Math.max(i - 1, 0)],
        line[Math.min(i + 1, line.length - 1)],
      );
      const c = Math.cos(yaw),
        s = Math.sin(yaw);
      route.push({
        p: new T.Vector3(p.x + lane * s, p.y, p.z + lane * c),
        arc: false,
      });
      if (i !== line.length - 1) return;
      for (let k = 1; k <= 10; k++) {
        const angle = yaw + (Math.PI * k) / 10;
        route.push({
          p: new T.Vector3(
            p.x + lane * Math.sin(angle),
            p.y,
            p.z + lane * Math.cos(angle),
          ),
          arc: true,
        });
      }
    });
    // The first point on the next line is the last point of the turn.
    route.pop();
  }
  let length = 0;
  const segments = route.map(({ p: a, arc }, i) => {
    const { p: b, arc: next } = route[(i + 1) % route.length];
    const distance = a.distanceTo(b) * (detachable && (arc || next) ? 2 : 1);
    const start = length;
    length += distance;
    const yaw = heading(a, b);
    return { a, b, start, distance, cos: Math.cos(yaw), sin: Math.sin(yaw) };
  });
  return { segments, length };
}

const seats = { eight: 8, six: 6, quad: 4, triple: 3, double: 2, single: 1 };
function carrier(lift) {
  const { archetype } = lift;
  if (archetype === "chondola") return "chair-" + lift.seats;
  if (archetype === "surface")
    return { "t-bar": "tbar", "j-bar": "jbar" }[lift.surface] ?? "platter";
  if (archetype === "gondola" && lift.openAir) return "cabriolet";
  if (archetype in seats) return "chair-" + seats[archetype];
  return archetype;
}
function roof(lift) {
  if (lift.terminal) return lift.terminal;
  if (/^(gondola|tram|chondola)$/.test(lift.archetype)) return "flat";
  return lift.archetype.startsWith("bubble") ? "dome" : "plain";
}
const fast = (lift) =>
  lift.detachable ??
  /^(bubble|gondola|tram|chondola|six|eight)/.test(lift.archetype);
// Where each carrier is along the loop after `offset` meters of travel.
function circulate(length, n) {
  const at = (offset, i) => (offset + ((i + 0.4) * length) / n) % length;
  at.cycle = length;
  return at;
}
/** Two cabins on their own cables. One climbs while the other descends. */
function shuttle(segments, points) {
  // The loop is the way up, a ten step turn, then the way down.
  const down = points + 9,
    legs = [
      [segments[0].start, segments[points - 1].start],
      [segments[down].start, segments[down + points - 1].start],
    ],
    travel = legs[0][1] - legs[0][0],
    dwell = 90;
  const at = (offset, i) => {
    const phase =
      offset < travel + dwell
        ? Math.min(1, offset / travel)
        : 1 - Math.min(1, (offset - travel - dwell) / travel);
    const eased = phase * phase * (3 - 2 * phase),
      [from, to] = legs[i];
    return from + (to - from) * eased;
  };
  at.cycle = 2 * (travel + dwell);
  return at;
}
function instanced(group, geometry, material, count, name, dynamic = false) {
  const mesh = new T.InstancedMesh(geometry, material, count);
  mesh.name = name;
  mesh.frustumCulled = false;
  if (dynamic) mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.count = 0;
  group.add(mesh);
  return mesh;
}

export function createLifts(
  scene,
  features,
  height,
  look = {},
  { snow = height, findExit } = {},
) {
  const group = new T.Group();
  group.name = "Lifts";
  scene.add(group);
  const meets = (lift, point) =>
    features.some(
      (other) =>
        other !== lift &&
        [other.path[0], other.path.at(-1)].some((p) => distance(p, point) < 12),
    );
  const paths = features
    .filter((f) => f.path.length > 1)
    .map((f) =>
      layout(f, height, [meets(f, f.path[0]), meets(f, f.path.at(-1))]),
    )
    .filter((f) => f.stations.length >= 2);
  // Two-way links board at both ends of the same circulating line.
  const boarding = paths.flatMap((path) => {
    if (!path.lift.transfer) return [path];
    const reverse = Object.create(path);
    reverse.points = [...path.points].reverse();
    return [path, reverse];
  });
  const fresh = new Set(),
    queue = corral(group, boarding, snow, fresh);
  const support = [],
    cables = [],
    looks = new Map(),
    counts = new Map(),
    moving = [];
  // Lettering only shows up close, so distant lifts share one pool per model
  // and color, and each sign gets its own pool when the camera arrives.
  function count(kind, own, n = 1) {
    const key = [kind, own.color, own.sign].join("|");
    counts.set(key, (counts.get(key) || 0) + n);
    looks.set(key, { kind, ...look, ...own });
    return key;
  }
  for (const path of paths) {
    const { points, stations, lift, carpet } = path;
    path.tint = new T.Color();
    path.cable = new T.Color();
    if (carpet) {
      for (let i = 1; i < points.length; i++)
        cables.push({ a: points[i - 1], b: points[i], path });
      continue;
    }
    const kind = carrier(lift),
      single = lift.archetype === "single",
      detachable = fast(lift),
      { color } = lift,
      sign = lift.sign ?? lift.name;
    const { segments, length } = loop(points, detachable);
    for (const { a, b } of segments) cables.push({ a, b, path });
    stations.forEach((p, i) => {
      const end = i === 0 || i === stations.length - 1;
      if (lift.skipTowers?.includes(i)) return;
      const unload = i === lift.midUnload && !end;
      const asset = unload
        ? "unload"
        : end
          ? single
            ? i === 0
              ? "vault"
              : "truss"
            : "terminal-" + roof(lift)
          : single
            ? "lattice"
            : "tower";
      const yaw =
        heading(
          stations[Math.max(i - 1, 0)],
          stations[Math.min(i + 1, stations.length - 1)],
        ) + (i === 0 ? Math.PI : 0);
      const sy = end || unload ? scale : (p.y - height(p.x, p.z) + 2) / 8;
      const own =
        asset.startsWith("terminal") || asset === "truss" || asset === "vault"
          ? { color, sign }
          : {};
      support.push({
        p,
        cos: Math.cos(yaw),
        sin: Math.sin(yaw),
        number: i,
        asset: count(asset, own),
        sy,
        path,
      });
    });
    const tram = kind === "tram",
      cabin = tram || lift.archetype === "gondola";
    const speed = cabin ? 21 : detachable ? 17 : 11;
    const n = tram
      ? 2
      : Math.max(4, Math.round(length / (cabin ? 86 : single ? 39 : 72)));
    // A chondola hangs a cabin after every fourth chair.
    const mixed = lift.archetype === "chondola",
      isCabin = (i) => mixed && i % 5 === 2,
      cabins = Array.from({ length: n }, (_, i) => isCabin(i)).filter(
        Boolean,
      ).length;
    const model = count(kind, { color }, n - cabins),
      cabinModel = cabins ? count("gondola", { color }, cabins) : null;
    moving.push({
      model: (i) => (isCabin(i) ? cabinModel : model),
      size: tram ? 1.8 : 1,
      n,
      segments,
      speed,
      // A tram eases in and out, so midway it runs faster than its average.
      rush: tram ? 1.5 : 1,
      cabin: (i) => cabin || isCabin(i),
      path,
      offset: 0,
      at: tram ? shuttle(segments, points.length) : circulate(length, n),
    });
  }
  const served = moving.filter(
    ({ path: { lift } }) =>
      lift.archetype !== "surface" && lift.archetype !== "tram",
  );
  for (const line of served) platforms(line, snow);
  const people = served.length ? passengers(group, snow, findExit) : null;
  const { mesh: lines, style } = ropes(cables);
  if (cables.length) group.add(lines);
  const material = liftMaterial();
  // Towers and stations only change with the camera or a status. Carriers move.
  const fixed = [],
    carriers = [],
    parts = [],
    pools = new Map(),
    shared = new Map();
  const pads = served.length
    ? ["near", "mid", "far"].flatMap((tier) =>
        ["base", "top"].map((end) =>
          instanced(
            group,
            geometry("landing-" + end, tier),
            material,
            served.length,
            "terminal " + end,
          ),
        ),
      )
    : [];
  const ramp =
    served.length &&
    instanced(
      group,
      new T.BoxGeometry(1, 0.42, 1).translate(0, -0.21, 0),
      new T.MeshLambertMaterial({ color: 0xe9f5fe }),
      served.length * 2,
      "terminal ramp",
    );
  if (ramp) {
    fixed.push(...pads, ramp);
    for (const pad of pads) pad.setColorAt(0, white);
  }
  function pool(key, meshes) {
    if (pools.has(key)) return pools.get(key);
    const { kind, color } = looks.get(key),
      made = { near: [] };
    pools.set(key, made);
    const share = (name, n, make) => {
      const all = shared.get(name) ?? Object.assign(make(), { n: 0 });
      all.n += n;
      shared.set(name, all);
      return all;
    };
    const n = counts.get(key);
    const paint = kind.startsWith("terminal") ? undefined : color;
    made.distant = share(kind + "|" + paint, n, () => ({
      kind,
      look: { color: paint },
      meshes,
    }));
    if (!constant(kind))
      made.near = details(kind, looks.get(key)).map(({ kind, look }) =>
        share("near|" + kind + "|" + JSON.stringify(look), n, () => {
          const part = { kind, look, meshes, mesh: undefined };
          parts.push(part);
          return part;
        }),
      );
    return made;
  }
  for (const item of support) item.pool = pool(item.asset, fixed);
  for (const line of moving)
    line.models = Array.from({ length: line.n }, (_, i) =>
      pool(line.model(i), carriers),
    );
  // Every count is known now, so the buffers get their final size.
  for (const made of pools.values()) {
    const { distant } = made;
    if (!distant.mesh) {
      detail(distant, "far");
      if (!constant(distant.kind)) {
        const { kind, look, n, meshes } = distant;
        distant.middle = { kind, look, n, meshes };
        detail(distant.middle, "mid");
      }
    }
  }
  /** Build an instance pool. A sign with no lettering has no mesh. */
  function detail(part, tier = "near") {
    const shape = geometry(part.kind, tier, part.look);
    const suffix = tier === "near" ? " detail" : tier === "mid" ? " mid" : "";
    part.mesh =
      shape &&
      instanced(group, shape, material, part.n, part.kind + suffix, true);
    if (shape) {
      // Add the color buffer now. Adding it later compiles the shader again.
      part.mesh.setColorAt(0, white);
      part.meshes.push(part.mesh);
      fresh.add(part.mesh);
      part.joints = shape.userData.joints.map(({ name, origin, shape }) => {
        const mesh = instanced(
          group,
          shape,
          material,
          part.n,
          part.kind + " " + name,
          true,
        );
        mesh.setColorAt(0, white);
        carriers.push(mesh);
        fresh.add(mesh);
        return { name, origin, mesh };
      });
      if (tier === "near" && ["tower", "gondola", "tram"].includes(part.kind)) {
        const panel = numberPlates(part.kind);
        part.plates = instanced(
          group,
          panel.shape,
          panel.material,
          part.n,
          part.kind + " plates",
          true,
        );
        part.plates.setColorAt(0, white);
        part.meshes.push(part.plates);
        fresh.add(part.plates);
      }
    }
    return part.mesh;
  }
  const terminals = support.filter((item) =>
    item.pool.distant.kind.startsWith("terminal"),
  );
  const fastest = Math.max(
    SWAY,
    ...moving.map((line) => line.speed * line.rush),
  );
  let nearest = 0,
    last,
    dirty = true;
  const viewer = new T.Vector3(Infinity, Infinity, Infinity);

  function update({
    visible = true,
    night = false,
    closed,
    reported,
    hour = night ? 21 : 12,
    wait,
    highlight,
  } = {}) {
    group.visible = visible;
    dirty = true;
    for (const path of paths) {
      path.selected = highlight === path.lift;
      path.closed = !!closed?.(path.lift);
      path.stopped = path.closed && !path.lift.retired;
      path.minutes = wait?.(path.lift);
      path.open = !path.closed && !path.lift.retired && !!reported?.(path.lift);
      path.hour = night ? 21 : hour;
      path.tint.setHex(
        path.selected
          ? 0xfff2cd
          : path.closed
            ? 0x787e8e
            : night
              ? 0x96b1de
              : 0xffffff,
      );
      path.cable.setHex(
        path.selected
          ? 0xffb631
          : path.closed
            ? 0x525466
            : night
              ? blue
              : 0x241c36,
      );
    }
    for (const line of served) line.pads[1].exit = undefined;
    for (const path of paths)
      style(path, path.cable, path.selected ? 5.5 : path.closed ? 1.1 : 1.55);
  }

  // Write a heading, a scale and a position straight into the instance matrix.
  function put(mesh, p, cos, sin, wide, tall, tint) {
    const m = mesh.instanceMatrix.array,
      at = mesh.count * 16;
    m[at] = m[at + 10] = cos * wide;
    m[at + 2] = -sin * wide;
    m[at + 8] = sin * wide;
    m[at + 1] = m[at + 3] = m[at + 4] = m[at + 6] = 0;
    m[at + 7] = m[at + 9] = m[at + 11] = 0;
    m[at + 5] = tall;
    m[at + 12] = p.x;
    m[at + 13] = p.y;
    m[at + 14] = p.z;
    m[at + 15] = 1;
    mesh.setColorAt(mesh.count++, tint);
  }
  const digits = new T.Color();
  const jointFrame = new T.Matrix4(),
    localFrame = new T.Matrix4(),
    scaleVector = new T.Vector3();
  function joint({ name, origin, mesh }, base, tint, bar, door, slope, spin) {
    localFrame.identity();
    if (name === "Bullwheel") localFrame.makeRotationY(spin);
    if (name === "Grip assembly") localFrame.makeRotationZ(slope);
    if (name === "Bar" || name === "Hood")
      localFrame.makeRotationZ(bar * (name === "Bar" ? 1.85 : 1.15));
    localFrame.setPosition(origin);
    if (name.endsWith("door")) {
      localFrame.elements[12] = (name === "Left door" ? -1 : 1) * door * 0.55;
      localFrame.elements[14] = door * 0.09;
    }
    jointFrame.multiplyMatrices(base, localFrame);
    mesh.setMatrixAt(mesh.count, jointFrame);
    mesh.setColorAt(mesh.count++, tint);
  }
  const base = new T.Matrix4(),
    rampMatrix = new T.Matrix4();
  function station(line) {
    const { path, pads: ends } = line;
    for (const pad of ends) {
      const { p, top, cos, sin } = pad;
      const range = p.distanceToSquared(viewer);
      const pos = p.clone();
      pos.y = pad.level;
      put(
        pads[+top + (range < 300 ** 2 ? 0 : range < 580 ** 2 ? 2 : 4)],
        pos,
        cos,
        sin,
        scale,
        scale,
        path.tint,
      );
      rampPose(pad, rampMatrix);
      ramp.setMatrixAt(ramp.count++, rampMatrix);
    }
  }

  function articulate(part, line, s, cos, sin, segment) {
    if (!part?.joints?.length) return;
    const { path, summit = 0, at } = line;
    const distance = Math.min(s, at.cycle - s, Math.abs(s - summit));
    const raised =
      !path.open || s > summit
        ? 1
        : 1 - T.MathUtils.smoothstep(distance, 13, 31);
    const door =
      path.open && s <= summit
        ? T.MathUtils.smoothstep(distance, 0, 4) *
          (1 - T.MathUtils.smoothstep(distance, 15, 22))
        : 0;
    const slope = Math.asin(
      T.MathUtils.clamp((segment.b.y - segment.a.y) / segment.distance, -1, 1),
    );
    base
      .makeRotationY(Math.atan2(sin, cos))
      .scale(scaleVector.setScalar(scale * line.size))
      .setPosition(pos);
    for (const j of part.joints)
      joint(j, base, path.tint, raised, door, slope, 0);
  }
  /** Return the part whose pivots follow this carrier. */
  function place(model, p, cos, sin, sy, path, number, size = 1) {
    const { near, distant } = model;
    const terminal = distant.kind.startsWith("terminal");
    const range = p.distanceToSquared(viewer),
      wide = scale * size,
      tall = sy * size;
    if (!near.length || range >= (terminal ? 580 : 365) ** 2) {
      const part =
        distant.middle && range < (terminal ? 1500 : 950) ** 2
          ? distant.middle
          : distant;
      put(part.mesh, p, cos, sin, wide, tall, path.tint);
      return part;
    }
    for (const part of near) {
      const mesh = part.mesh === undefined ? detail(part) : part.mesh;
      if (mesh) put(mesh, p, cos, sin, wide, tall, path.tint);
      if (part.plates)
        put(
          part.plates,
          p,
          cos,
          sin,
          wide,
          tall,
          digits.setRGB(Math.floor(number / 10) % 10, number % 10, 0),
        );
    }
    return near[0];
  }
  function begin(meshes) {
    for (const mesh of meshes) mesh.count = 0;
  }
  function finish(meshes) {
    for (const mesh of meshes) show(mesh, fresh);
  }

  // Pass the focal length in pixels to skip frames in a still view until the
  // closest carrier could have moved a quarter of a pixel.
  function tick(t, camera, focal) {
    const dt = last === undefined ? 0 : Math.max(0, (t - last) * 0.001);
    if (!group.visible) {
      last = t;
      return false;
    }
    const still = !dirty && viewer.equals(camera.position);
    if (still) {
      // Without a carrier or a skier that moves, none is the nearest.
      if (!dt || nearest === Infinity) {
        last = t;
        return false;
      }
      const travel = fastest * dt;
      if (focal && travel * focal < 0.25 * Math.max(0, nearest - travel))
        return false;
    }
    last = t;
    dirty = false;
    viewer.copy(camera.position);
    let closest = queue.update(viewer, dt);

    people?.clear();
    begin(carriers);
    if (!still) {
      begin(fixed);
      for (const { pool, p, cos, sin, sy, path, number } of support)
        place(pool, p, cos, sin, sy, path, number);
      for (const line of served) station(line);
      finish(fixed);
    }
    for (const line of moving) {
      const { path, models, size, speed, segments, at } = line;
      if (!path.stopped) {
        line.offset = (line.offset + speed * dt) % line.at.cycle;
        path.spin = ((path.spin ?? 0) + (dt * speed) / lane) % (Math.PI * 2);
      }
      let k = 0;
      for (let i = 0; i < models.length; i++) {
        const s = at(line.offset, i);
        if (s < segments[k].start) k = 0;
        while (k < segments.length - 1 && segments[k + 1].start <= s) k++;
        const { a, b, cos, sin, start, distance } = segments[k];
        pos.lerpVectors(a, b, (s - start) / distance);
        const range = pos.distanceToSquared(viewer);
        const part = place(models[i], pos, cos, sin, scale, path, i + 1, size);
        if (line.pads || line.size !== 1) {
          articulate(part, line, s, cos, sin, segments[k]);
          if (line.pads && range < 300 ** 2)
            people.ride(line, i, s, pos, cos, sin, line.cabin(i));
        }
        if (range < closest && !path.stopped) closest = range;
      }
    }
    for (const { pool, p, cos, sin, path } of terminals) {
      if (p.distanceToSquared(viewer) >= 580 ** 2) continue;
      base
        .makeRotationY(Math.atan2(sin, cos))
        .scale(scaleVector.setScalar(scale))
        .setPosition(p);
      for (const part of pool.near)
        for (const j of part.joints ?? [])
          joint(j, base, path.tint, 0, 0, 0, path.spin ?? 0);
    }
    people?.finish();
    if (people)
      for (const mesh of people.meshes)
        if (fresh.delete(mesh)) mesh.visible = true;
    finish(carriers);
    nearest = Math.sqrt(closest);
    return true;
  }
  /**
   * Build one close-up model ahead of the first close view. Returns false once
   * every model is ready.
   */
  const waiting = [
    ...queue.meshes,
    ...(people?.meshes ?? []),
    ...fixed,
    ...carriers,
  ];
  function prepare() {
    // The skiers are built already and only have to reach the GPU.
    for (const mesh of waiting.splice(0)) fresh.add(mesh);
    const part = parts.find((p) => p.mesh === undefined);
    if (part) {
      detail(part);
      dirty = true;
    }
    return !!part;
  }
  update();
  tick(0, { position: viewer });
  last = undefined;
  return { group, paths, update, tick, prepare };
}
