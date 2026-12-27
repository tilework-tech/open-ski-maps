import { corral } from "./corral.js";
import * as T from "three";
import { geometry } from "./astra/models.js";
import { distance } from "./navigation.js";

// The map exaggerates lift dimensions and speed to read at resort scale.
// Astra models face +X. The 3 m lane offset is measured from the tower center.
const scale = 3.6;
const lane = 3 * scale;
const blue = 0x102449;
const axis = new T.Vector3(1, 0, 0);
const matrix = new T.Matrix4(),
  dir = new T.Vector3(),
  pos = new T.Vector3();
const quaternion = new T.Quaternion(),
  span = new T.Vector3();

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
    return { a, b, start, distance, yaw: heading(a, b) };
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

export function createLifts(scene, features, height, look = {}) {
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
  const queue = corral(group, boarding, height);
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
      support.push({ p, yaw, asset: count(asset, own), sy, path });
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
      length,
      speed,
      path,
      offset: 0,
      at: tram ? shuttle(segments, points.length) : circulate(length, n),
    });
  }
  // Keep the rope readable in overview and narrow it to grip scale on approach.
  const steel = new T.MeshBasicMaterial();
  steel.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      "#include <begin_vertex>",
      `
      #include <begin_vertex>
      float eyeDistance=length((modelViewMatrix*instanceMatrix[3]).xyz);
      transformed.yz*=mix(0.15,1.,smoothstep(95.,1600.,eyeDistance));
    `,
    );
  };
  const ropes = instanced(
    group,
    new T.BoxGeometry(),
    steel,
    cables.length,
    "Haul ropes",
  );
  const material = new T.MeshLambertMaterial({
    vertexColors: true,
    side: T.DoubleSide,
  });
  const pools = new Map();
  const meshes = [],
    distant = new Map();
  for (const [key, n] of counts) {
    const { kind, color } = looks.get(key),
      shared = kind + "|" + color;
    distant.set(shared, (distant.get(shared) ?? 0) + n);
    pools.set(key, { ...looks.get(key), n, shared });
  }
  for (const pool of pools.values()) {
    const { kind, shared } = pool;
    if (typeof distant.get(shared) === "number") {
      const mesh = instanced(
        group,
        geometry(kind, false, pool),
        material,
        distant.get(shared),
        kind,
        true,
      );
      distant.set(shared, mesh);
      meshes.push(mesh);
    }
    pool.far = distant.get(shared);
  }
  let paused = false,
    last,
    dirty = true;
  const viewer = new T.Vector3(Infinity, Infinity, Infinity);

  function update({
    visible = true,
    night = false,
    closed,
    wait,
    highlight,
    paused: freeze = false,
  } = {}) {
    group.visible = visible;
    paused = freeze;
    dirty = true;
    for (const path of paths) {
      path.selected = highlight === path.lift;
      path.closed = !!closed?.(path.lift);
      path.stopped = path.closed && !path.lift.retired;
      path.minutes = wait?.(path.lift);
      path.tint.setHex(
        path.selected
          ? 0xfff2cd
          : path.closed
            ? 0x787e8e
            : night
              ? 0x96b1de
              : 0xffffff,
      );
      path.cable = new T.Color(
        path.selected
          ? 0xffb631
          : path.closed
            ? 0x525466
            : night
              ? blue
              : 0x241c36,
      );
    }
    ropes.count = cables.length;
    cables.forEach(({ a, b, path }, i) => {
      const width = path.selected ? 5.5 : path.closed ? 1.1 : 1.55;
      const length = dir.subVectors(b, a).length();
      matrix.compose(
        pos.lerpVectors(a, b, 0.5),
        quaternion.setFromUnitVectors(axis, dir.normalize()),
        span.set(
          length + 0.12,
          path.carpet ? (path.lift.surface === "rope" ? 0.7 : 2) : width,
          path.carpet ? (path.lift.surface === "rope" ? 0.7 : 6) : width,
        ),
      );
      ropes.setMatrixAt(i, matrix);
      ropes.setColorAt(i, path.cable);
    });
    ropes.instanceMatrix.needsUpdate = true;
    if (ropes.instanceColor) ropes.instanceColor.needsUpdate = true;
  }

  function place(key, p, yaw, sy, path, size = 1) {
    const pool = pools.get(key);
    let mesh = pool.far;
    if (p.distanceToSquared(viewer) < 235 ** 2) {
      if (!pool.near) {
        pool.near = instanced(
          group,
          geometry(pool.kind, true, pool),
          material,
          pool.n,
          pool.kind + " detail",
          true,
        );
        meshes.push(pool.near);
      }
      mesh = pool.near;
    }
    matrix
      .makeRotationY(yaw)
      .scale(span.set(scale * size, sy * size, scale * size))
      .setPosition(p);
    mesh.setMatrixAt(mesh.count, matrix);
    mesh.setColorAt(mesh.count++, path.tint);
  }

  function tick(t, camera) {
    const dt = last === undefined ? 0 : Math.max(0, (t - last) * 0.001);
    last = t;
    if (!group.visible) return false;
    if (
      !dirty &&
      viewer.equals(camera.position) &&
      (paused || !dt || moving.every((line) => line.path.stopped))
    )
      return false;
    dirty = false;
    viewer.copy(camera.position);
    queue(viewer, paused ? 0 : dt);
    for (const mesh of meshes) mesh.count = 0;
    for (const { asset, p, yaw, sy, path } of support)
      place(asset, p, yaw, sy, path);
    for (const line of moving) {
      const { path, model, size, n, speed, segments, at } = line;
      if (!paused && !path.stopped)
        line.offset = (line.offset + speed * dt) % line.at.cycle;
      let k = 0;
      for (let i = 0; i < n; i++) {
        const s = at(line.offset, i);
        if (s < segments[k].start) k = 0;
        while (k < segments.length - 1 && segments[k + 1].start <= s) k++;
        const { a, b, yaw, start, distance } = segments[k];
        pos.lerpVectors(a, b, (s - start) / distance);
        place(model(i), pos, yaw, scale, path, size);
      }
    }
    for (const mesh of meshes) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    }
    return true;
  }
  update();
  tick(0, { position: viewer });
  last = undefined;
  return { group, paths, update, tick };
}
