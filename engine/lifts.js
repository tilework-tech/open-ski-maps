import { PEOPLE, passengers, platforms, rampPose } from "./passengers.js";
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
import { liftLines } from "./liftlines.js";
import { OPEN, picker } from "./lift-pick.js";
import { ropes } from "./ropes.js";

// The map exaggerates lift dimensions and speed to read at resort scale.
// Astra models face +X. The 3 m lane offset is measured from the tower center.
const scale = 3.6;
const lane = 3 * scale;
const blue = 0x102449;
const white = new T.Color(0xffffff);
// Between these distances, in meters, the close model of a part dissolves into
// the middle one, and that into the distant one. Large parts keep their detail
// longest.
const STATION = [
    [760, 1000],
    [1400, 1800],
  ],
  LANDING = [
    [420, 560],
    [850, 1100],
  ],
  HARDWARE = [
    [310, 430],
    [850, 1100],
  ];
// No part of a model is farther than this from its place.
const MARGIN = 120;
// Passengers can show while their carrier or pad is within this distance.
const BESIDE = PEOPLE[1] + 80;
/** From 1 when `squared` is a distance within `near` to 0 beyond `far`. */
const closeness = (squared, [near, far]) =>
  squared >= far * far
    ? 0
    : 1 - T.MathUtils.smoothstep(Math.sqrt(squared), near, far);
/**
 * Calls `draw(tier, gone)` for each model of a part at this distance, closest
 * first. There are two while one dissolves. `gone` is for `dissolve` in models.js.
 */
function tiers(squared, bands, draw) {
  const near = closeness(squared, bands[0]),
    middle = near > 0 ? 1 : closeness(squared, bands[1]);
  if (near > 0) draw(0, 1 - near);
  if (near < 1 && middle > 0) draw(1, near > 0 ? -near : 1 - middle);
  if (middle < 1) draw(2, -middle);
}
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
  { snow = height, exits } = {},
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
  for (const line of served) {
    platforms(line, snow);
    for (const pad of line.pads) {
      pad.floor = pad.p.clone().setY(pad.level);
      rampPose(pad, (pad.ramp = new T.Matrix4()));
    }
  }
  const people = served.length
    ? passengers(group, snow, (p) =>
        closeness(p.distanceToSquared(viewer), PEOPLE),
      )
    : null;
  const { mesh: lines, style } = ropes(cables);
  if (cables.length) group.add(lines);
  const status = liftLines(paths);
  if (paths.length) group.add(status.group);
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
        distant.middle = {
          kind,
          look,
          n,
          meshes,
          mesh: undefined,
          tier: "mid",
        };
        // The opening view is too far away for these, so they wait for idle time.
        parts.unshift(distant.middle);
      }
    }
  }
  /** Build an instance pool. A sign with no lettering has no mesh. */
  function detail(part, tier = part.tier ?? "near") {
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
    dark = false,
    last,
    dirty = true;
  const viewer = new T.Vector3(Infinity, Infinity, Infinity);

  function update({
    visible = true,
    night = false,
    closed,
    shut = closed,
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
    dark = night;
    for (const line of served) {
      line.path.empty = undefined;
      line.found = false;
    }
    for (const path of paths) {
      style(path, path.cable, path.selected ? 5.5 : path.closed ? 1.1 : 1.55);
      status.style(path, {
        shut: shut?.(path.lift),
        chosen: path.selected,
      });
    }
  }

  // Write a heading, a scale and a position straight into the instance matrix.
  // `gone` is for `dissolve` in models.js.
  function put(mesh, p, cos, sin, wide, tall, tint, gone = 0) {
    const m = mesh.instanceMatrix.array,
      at = mesh.count * 16;
    m[at] = m[at + 10] = cos * wide;
    m[at + 2] = -sin * wide;
    m[at + 8] = sin * wide;
    m[at + 1] = m[at + 4] = m[at + 6] = 0;
    m[at + 3] = gone;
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
  function joint(
    { name, origin, mesh },
    base,
    gone,
    tint,
    bar,
    door,
    slope,
    spin,
  ) {
    localFrame.identity();
    if (name === "Bullwheel") localFrame.makeRotationY(spin);
    if (name === "Grip assembly") localFrame.makeRotationZ(slope);
    if (name in OPEN) localFrame.makeRotationZ(bar * OPEN[name]);
    localFrame.setPosition(origin);
    if (name.endsWith("door")) {
      localFrame.elements[12] = (name === "Left door" ? -1 : 1) * door * 0.55;
      localFrame.elements[14] = door * 0.09;
    }
    jointFrame.multiplyMatrices(base, localFrame);
    jointFrame.elements[3] = gone;
    mesh.setMatrixAt(mesh.count, jointFrame);
    mesh.setColorAt(mesh.count++, tint);
  }
  const base = new T.Matrix4(),
    around = new T.Sphere(new T.Vector3(), MARGIN);
  let view; // What the camera sees, if the caller says so.
  const hidden = (p) => {
    around.center.copy(p);
    return !!view && !view.intersectsSphere(around);
  };
  function station({ path, pads: ends }) {
    for (const { top, floor, cos, sin, ramp: slope } of ends) {
      if (hidden(floor)) continue;
      tiers(floor.distanceToSquared(viewer), LANDING, (tier, gone) =>
        put(
          pads[+top + 2 * tier],
          floor,
          cos,
          sin,
          scale,
          scale,
          path.tint,
          gone,
        ),
      );
      ramp.setMatrixAt(ramp.count++, slope);
    }
  }

  /** Move the joints of each part that `place` drew. */
  function articulate(drawn, line, s, cos, sin, segment) {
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
    for (const [part, gone] of drawn)
      for (const j of part.joints ?? [])
        joint(j, base, gone, path.tint, raised, door, slope, 0);
  }
  /** Draw a model. Returns its parts, each with what is gone of it. */
  function place(model, p, cos, sin, sy, path, number, size = 1) {
    const { near, distant } = model,
      terminal = distant.kind.startsWith("terminal"),
      wide = scale * size,
      tall = sy * size,
      drawn = [];
    function show(part, gone) {
      const mesh = part.mesh === undefined ? detail(part) : part.mesh;
      if (mesh) put(mesh, p, cos, sin, wide, tall, path.tint, gone);
      if (part.plates)
        put(
          part.plates,
          p,
          cos,
          sin,
          wide,
          tall,
          digits.setRGB(Math.floor(number / 10) % 10, number % 10, 0),
          gone,
        );
      drawn.push([part, gone]);
    }
    if (near.length)
      tiers(
        p.distanceToSquared(viewer),
        terminal ? STATION : HARDWARE,
        (tier, gone) => {
          if (tier) show(tier === 1 ? distant.middle : distant, gone);
          else for (const part of near) show(part, gone);
        },
      );
    else show(distant, 0);
    return drawn;
  }
  function begin(meshes) {
    for (const mesh of meshes) mesh.count = 0;
  }
  function finish(meshes) {
    for (const mesh of meshes) show(mesh, fresh);
  }

  // Pass the focal length in pixels to skip frames in a still view until the
  // closest carrier could have moved a quarter of a pixel. Without it, `sight`
  // may have turned. That is the frustum of the camera, to leave out the rest.
  function tick(t, camera, focal, sight) {
    const dt = last === undefined ? 0 : Math.max(0, (t - last) * 0.001);
    if (!group.visible) {
      last = t;
      return false;
    }
    const still =
      !dirty && viewer.equals(camera.position) && !(sight && !focal);
    view = sight;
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
    // Only a lift whose line or passengers can show has to know about its runs.
    if (dark)
      for (const line of served)
        if (
          line.path.open &&
          line.pads.some(
            ({ foot }) => foot.distanceToSquared(viewer) < 1400 ** 2,
          )
        )
          empty(line);
    let closest = queue.update(viewer, dt);

    people?.clear();
    begin(carriers);
    if (!still) {
      begin(fixed);
      for (const { pool, p, cos, sin, sy, path, number } of support)
        if (!hidden(p)) place(pool, p, cos, sin, sy, path, number);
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
        if (range < closest && !path.stopped) closest = range;
        if (hidden(pos)) continue;
        const drawn = place(models[i], pos, cos, sin, scale, path, i + 1, size);
        if (!line.pads && line.size === 1) continue;
        articulate(drawn, line, s, cos, sin, segments[k]);
        if (line.pads && path.open && !path.empty && range < BESIDE ** 2)
          people.ride(line, i, s, pos, cos, sin);
      }
      if (!line.pads || !path.open || path.empty) continue;
      for (const { top, foot } of line.pads) {
        const range = foot.distanceToSquared(viewer);
        if (range > BESIDE ** 2) continue;
        closest = Math.min(closest, range);
        if (hidden(foot)) continue;
        if (top) people.leave(line);
        else people.arrive(line);
      }
    }
    for (const { pool, p, cos, sin, path } of terminals) {
      const shown = closeness(p.distanceToSquared(viewer), STATION[0]);
      if (shown <= 0 || hidden(p)) continue;
      base
        .makeRotationY(Math.atan2(sin, cos))
        .scale(scaleVector.setScalar(scale))
        .setPosition(p);
      for (const part of pool.near)
        for (const j of part.joints ?? [])
          joint(j, base, 1 - shown, path.tint, 0, 0, 0, path.spin ?? 0);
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
      return true;
    }
    // Find the ways down one lift at a time, before the first close view.
    const line = exits && served.find(({ path, found }) => path.open && !found);
    if (line) {
      line.found = true;
      exits(line.start);
    }
    return !!line;
  }
  /**
   * Nobody takes a chair at night without a lit run to ski down. Cabins and
   * two-way links also take people who do not ski.
   */
  const empty = ({ path, start }) =>
    (path.empty ??=
      !!exits &&
      dark &&
      !path.lift.transfer &&
      !/^(gondola|chondola)$/.test(path.lift.archetype) &&
      exits(start).ways[0].resting === true);
  for (const line of served) {
    const { foot } = line.pads[1];
    line.feed = {
      near: (eye, within) =>
        within === Infinity || foot.distanceToSquared(eye) < within ** 2,
      exits: () => exits(line.start),
      each: (time, since, until, visit) =>
        people.departed(
          line,
          exits(line.start).ways,
          last === undefined ? 0 : Math.max(0, time - last) * 0.001,
          since,
          until,
          visit,
        ),
    };
  }
  /**
   * The open lifts with a top `within` some meters of the eye. `exits` finds the
   * ways down from there, and `each` visits the people on them by a time in the
   * milliseconds of `tick`, as `departed` in passengers.js explains.
   */
  function departures(eye = viewer, within = Infinity) {
    const out = [];
    if (group.visible && exits)
      for (const line of served)
        if (line.path.open && line.feed.near(eye, within) && !empty(line))
          out.push(line.feed);
    return out;
  }
  const pick = picker({
    group,
    paths,
    support,
    served,
    moving,
    cables,
    decks: pads.slice(0, 2).map((mesh) => ({ mesh })),
    slope: { mesh: ramp },
    scale,
  });
  update();
  tick(0, { position: viewer });
  last = undefined;
  return {
    group,
    paths,
    lines: status,
    update,
    tick,
    prepare,
    departures,
    pick,
  };
}
