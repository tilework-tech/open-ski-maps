import { corral } from "./corral.js";
import * as T from "three";
import { geometry } from "./astra/models.js";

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
  size = new T.Vector3();

function heading(a, b) {
  return -Math.atan2(b.z - a.z, b.x - a.x);
}

function layout(lift, height) {
  const carpet = ["magic_carpet", "surface", "rope_tow"].includes(lift.type);
  const stations = [];
  lift.p.forEach(([x, z], i) => {
    if (i && x === lift.p[i - 1][0] && z === lift.p[i - 1][1]) return;
    const top =
      i === 0 || i === lift.p.length - 1 || lift.skipPylons?.includes(i);
    stations.push(
      new T.Vector3(x, height(x, z) + (carpet ? 2 : top ? 21 : 32), z),
    );
  });
  if (stations.length < 2) return { lift, stations };
  if (lift.clearance)
    stations[0].y = height(stations[0].x, stations[0].z) + lift.clearance;
  // Leave space for both bullwheels inside a shared mid-station.
  if (lift.stage || lift.sharedStage) {
    if (lift.sharedStage === 1)
      stations[0].y = height(stations[0].x, stations[0].z) + 39;
    const start = (lift.stage ?? lift.sharedStage) === 2;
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
    const hoodLength = lift.type === "chair_lift" && lift.seats === 1 ? 14 : 35;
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
// round the bullwheels, as in the Astra showroom's circulating span.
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

// Distance along the centerline keeps the two track ropes synchronized on bends.
function tramLines(points, path) {
  return [1, -1].map((side) => {
    const strand = points.map((p, i) => {
      const yaw = heading(
        points[Math.max(0, i - 1)],
        points[Math.min(points.length - 1, i + 1)],
      );
      return new T.Vector3(
        p.x + side * lane * Math.sin(yaw),
        p.y,
        p.z + side * lane * Math.cos(yaw),
      );
    });
    let length = 0;
    const segments = strand.slice(1).map((b, i) => {
      const a = strand[i],
        start = length,
        distance = points[i].distanceTo(points[i + 1]);
      length += distance;
      return { a, b, start, distance, yaw: heading(a, b) };
    });
    return {
      cycle: ["tram"],
      path,
      segments,
      length,
      n: 1,
      speed: 30,
      side,
      offset: length / 3,
    };
  });
}

function component(lift) {
  if (["cable_car", "tramway"].includes(lift.type)) return "tram";
  if (lift.type === "t-bar") return "tbar";
  if (lift.type === "gondola") return "gondola";
  if (lift.type === "platter") return "platter";
  if (lift.type === "j-bar") return "jbar";
  if (lift.bubble) {
    const tint = lift.bubble === true ? "blue" : lift.bubble;
    return tint + (lift.seats || 6);
  }
  return "chair" + (lift.seats || 4);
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

export function createLifts(scene, features, height) {
  const group = new T.Group();
  group.name = "Astra • Lift lines";
  scene.add(group);
  const paths = features
    .filter((f) => f.p?.length > 1)
    .map((f) => layout(f, height))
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
    counts = new Map(),
    moving = [];
  const count = (kind, n = 1) => counts.set(kind, (counts.get(kind) || 0) + n);
  for (const path of paths) {
    const { points, stations, lift, carpet } = path;
    path.tint = new T.Color();
    if (carpet) {
      for (let i = 1; i < points.length; i++)
        cables.push({ a: points[i - 1], b: points[i], path });
      continue;
    }
    const kind = component(lift);
    const single = kind === "chair1";
    const detachable = lift.detachable ?? true;
    const tram = kind === "tram";
    const terminal = tram
      ? "tramStation"
      : "terminal" +
        (lift.terminal ?? (lift.bubble ? 1 : kind === "gondola" ? 0 : 3));
    stations.forEach((p, i) => {
      const end = i === 0 || i === stations.length - 1;
      if (lift.skipPylons?.includes(i)) return;
      const unload = i === lift.midUnload;
      const asset = unload
        ? "unload"
        : end
          ? single
            ? i === 0
              ? "vault"
              : "truss"
            : terminal
          : single
            ? "lattice"
            : "tower";
      const yaw =
        heading(
          stations[Math.max(i - 1, 0)],
          stations[Math.min(i + 1, stations.length - 1)],
        ) + (i === 0 ? Math.PI : 0);
      const sy = end || unload ? scale : (p.y - height(p.x, p.z) + 2) / 8;
      support.push({ p, yaw, asset, sy, path });
      count(asset);
    });
    if (tram) {
      for (const line of tramLines(points, path)) {
        count(kind);
        moving.push(line);
        for (const { a, b } of line.segments) cables.push({ a, b, path });
      }
      continue;
    }
    const { segments, length } = loop(points, detachable);
    for (const { a, b } of segments) cables.push({ a, b, path });
    const speed =
      kind === "gondola"
        ? 21
        : (lift.detachable ?? /express|six/i.test(lift.name))
          ? 17
          : 11;
    // A complete repeating block keeps spacing and order across the loop seam.
    const cycle = lift.mixed
      ? [...Array(lift.mixed.chairsPerCabin).fill(kind), "gondola"]
      : [kind];
    const spacing = kind === "gondola" ? 86 : single ? 39 : 72;
    const repeats = Math.max(
      cycle.length === 1 ? 4 : 1,
      Math.round(length / (spacing * cycle.length)),
    );
    for (const carrier of cycle) count(carrier, repeats);
    moving.push({
      cycle,
      n: repeats * cycle.length,
      segments,
      length,
      speed,
      path,
      offset: 0,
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
  for (const [kind, n] of counts)
    pools.set(kind, {
      far: instanced(group, geometry(kind, false), material, n, kind, true),
    });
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
      path.closed = !!path.lift.historical || !!closed?.(path.lift);
      path.stopped = path.closed && !path.lift.historical;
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
      const distance = dir.subVectors(b, a).length();
      matrix.compose(
        pos.lerpVectors(a, b, 0.5),
        quaternion.setFromUnitVectors(axis, dir.normalize()),
        size.set(
          distance + 0.12,
          path.carpet ? (path.lift.type === "rope_tow" ? 0.7 : 2) : width,
          path.carpet ? (path.lift.type === "rope_tow" ? 0.7 : 6) : width,
        ),
      );
      ropes.setMatrixAt(i, matrix);
      ropes.setColorAt(i, path.cable);
    });
    ropes.instanceMatrix.needsUpdate = true;
    if (ropes.instanceColor) ropes.instanceColor.needsUpdate = true;
  }

  function place(kind, p, yaw, sy, path) {
    const pool = pools.get(kind);
    let mesh = pool.far;
    if (kind !== "platter" && p.distanceToSquared(viewer) < 235 ** 2) {
      if (!pool.near)
        pool.near = instanced(
          group,
          geometry(kind, true),
          material,
          mesh.instanceMatrix.count,
          kind + " • detail",
          true,
        );
      mesh = pool.near;
    }
    matrix
      .makeRotationY(yaw)
      .scale(size.set(scale, sy, scale))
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
    for (const { far, near } of pools.values()) {
      far.count = 0;
      if (near) near.count = 0;
    }
    for (const { asset, p, yaw, sy, path } of support)
      place(asset, p, yaw, sy, path);
    for (const line of moving) {
      const { path, cycle, length, n, speed, segments } = line;
      if (!paused && !path.stopped)
        line.offset =
          (line.offset + speed * dt) % (line.side ? 2 * length : length);
      let k = 0;
      for (let i = 0; i < n; i++) {
        // Trams slow down and reverse without crossing to the other track.
        const s = line.side
          ? (length *
              (1 - line.side * Math.cos((Math.PI * line.offset) / length))) /
            2
          : (line.offset + ((i + 0.4) * length) / n) % length;
        if (s < segments[k].start) k = 0;
        while (k < segments.length - 1 && segments[k + 1].start <= s) k++;
        const { a, b, yaw, start, distance } = segments[k];
        pos.lerpVectors(a, b, (s - start) / distance);
        place(cycle[i % cycle.length], pos, yaw, scale, path);
      }
    }
    for (const { far, near } of pools.values())
      for (const mesh of [far, near]) {
        if (!mesh) continue;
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
