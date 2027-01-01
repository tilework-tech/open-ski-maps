import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { show } from "./instances.js";

// One skier in local +X travel coordinates. The jacket is tinted per instance.
function shape(jacket) {
  const parts = [];
  function add(g, x, y, z, c, tilt = 0) {
    g.rotateZ(tilt);
    g.translate(x, y, z);
    const rgb = new T.Color(c),
      colors = [];
    for (let i = 0; i < g.attributes.position.count; i++)
      colors.push(...rgb.toArray());
    g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    parts.push(g);
  }
  const box = (w, h, d, ...args) => add(new T.BoxGeometry(w, h, d), ...args);
  const ink = 0x162442;
  if (jacket)
    add(
      new T.CylinderGeometry(0.78, 0.68, 1.93, 7),
      0.08,
      2.98,
      0,
      0xffffff,
      -0.1,
    );
  else {
    add(new T.SphereGeometry(0.66, 8, 6), 0.21, 4.45, 0, ink);
    box(0.44, 0.36, 1.1, 0.68, 4.42, 0, 0xffb74f);
    add(new T.CylinderGeometry(0.55, 0.54, 0.2, 7), 0.21, 3.94, 0, 0xf5fafc);
  }
  for (const side of [-1, 1]) {
    if (jacket) box(0.49, 1.43, 0.48, 0.28, 3.02, side * 0.8, 0xffffff, 0.39);
    else {
      box(4.7, 0.17, 0.32, 0.08, 0.1, side * 0.43, ink);
      box(0.58, 1.96, 0.56, 0, 1.18, side * 0.37, 0x202440, 0.08);
      box(0.8, 0.34, 0.55, 0.14, 0.4, side * 0.39, 0x080f23);
      box(0.5, 0.48, 0.47, 0.61, 2.32, side * 0.82, ink);
      box(0.094, 3.08, 0.094, 0.35, 1.47, side * 1.04, 0x333853, -0.19);
    }
  }
  return mergeGeometries(parts);
}
const jacketColors = [
  0xff533c, 0xffb51b, 0x18cebc, 0x337aff, 0xf34179, 0x9de53c, 0xff7929,
].map((hex) => new T.Color(hex));
// Skiers shuffle back and forth this many meters, and this fast.
const SHUFFLE = 0.47,
  PACE = 1.66;
// Skiers shrink away between these distances, in meters.
const NEAR = 750,
  FAR = 1100;
/** The most skiers that one line has room for. */
const LONGEST = 36;
/** The most meters that a waiting skier moves in a second. */
export const SWAY = SHUFFLE * PACE;
/** Returns an update that gives the squared distance to the closest skier. */
export function corral(group, paths, snow, fresh) {
  const material = new T.MeshLambertMaterial({ vertexColors: true });
  const create = (g) => {
    const m = new T.InstancedMesh(g, material, paths.length * LONGEST);
    m.frustumCulled = false;
    m.count = 0;
    group.add(m);
    return m;
  };
  const jackets = create(shape(true)),
    equipment = create(shape(false));
  jackets.name = "Corral jackets";
  equipment.name = "Corral equipment";
  // Add the color buffer now. Adding it later compiles the shader again.
  jackets.setColorAt(0, jacketColors[0]);
  const dummy = new T.Object3D();
  const low = Math.min(...paths.map(({ points }) => points[0].y)),
    high = Math.max(...paths.map(({ points }) => points[0].y));
  // A few groups at the entrance, never a queue inferred from a missing wait.
  function visitors(lift, a, hour) {
    const base =
      1 - T.MathUtils.smoothstep(a.y - low, 0, Math.max(high - low, 1));
    const size = Math.min(8, lift.seats ?? 2);
    const rush =
      T.MathUtils.smoothstep(hour, 6, 9) *
      (1 - T.MathUtils.smoothstep(hour, 13, 18));
    const phase = a.x * 0.031 + a.z * 0.017;
    return Math.round(
      1 +
        (0.08 + 0.92 * rush) *
          (size * 1.32 + base * 5 + (lift.detachable ? 4 : 0)) *
          (0.91 + 0.15 * Math.sin(phase + hour * 0.9)),
    );
  }
  let time = 0;
  /** Skiers for a viewer at `camera`, `dt` seconds later. */
  function update(camera, dt) {
    time += dt;
    let count = 0,
      closest = Infinity;
    for (const {
      lift,
      points,
      closed,
      minutes,
      stopped,
      open,
      hour,
    } of paths) {
      if (
        closed ||
        stopped ||
        lift.retired ||
        (minutes == null ? !open : !(minutes > 0)) ||
        camera.distanceToSquared(points[0]) > FAR ** 2
      )
        continue;
      const shown =
        1 - T.MathUtils.smoothstep(camera.distanceTo(points[0]), NEAR, FAR);
      const [a, b] = points,
        angle = Math.atan2(b.z - a.z, b.x - a.x),
        u = Math.cos(angle),
        v = Math.sin(angle);
      const side = lift.queue === "left" ? -1 : 1;
      const ambient = minutes == null;
      const n = ambient
        ? visitors(lift, a, hour)
        : Math.min(LONGEST, 4 + Math.round(2 * minutes));
      for (let i = 0; i < n; i++) {
        const lane = Math.floor(i / 8),
          back = lane % 2,
          phase = i * 8.31 + time * PACE;
        const lead =
          open && lift.archetype !== "surface" && lift.archetype !== "carpet"
            ? 49
            : 13;
        const along = ambient
          ? -lead -
            (i % 4) * 5.1 +
            Math.sin(i * 4) * 1.5 +
            SHUFFLE * Math.sin(phase)
          : -lead -
            (back ? 7 - (i % 8) : i % 8) * 5.7 +
            (back ? -1 : 1) * SHUFFLE * Math.sin(phase);
        const across = ambient
          ? side * (14 + Math.floor(i / 4) * 4 + Math.sin(i * 8) * 1.4)
          : side * (12 + lane * 4.4 + 0.37 * Math.sin(i * 71));
        const x = a.x + u * along - v * across,
          z = a.z + v * along + u * across;
        dummy.position.set(x, snow(x, z) + 0.12, z);
        dummy.rotation.set(
          0,
          -angle +
            (ambient ? 0.63 * Math.sin(i * 3.7) : back ? Math.PI : 0) +
            0.08 * Math.sin(i * 9),
          0.023 * Math.cos(phase),
        );
        dummy.scale.setScalar(shown * (0.94 + 0.08 * Math.cos(i * 29)));
        dummy.updateMatrix();
        equipment.setMatrixAt(count, dummy.matrix);
        jackets.setMatrixAt(count, dummy.matrix);
        jackets.setColorAt(count, jacketColors[(i * 5 + lane) % 7]);
        closest = Math.min(closest, camera.distanceToSquared(dummy.position));
        count++;
      }
    }
    for (const m of [jackets, equipment]) {
      m.count = count;
      show(m, fresh);
    }
    return closest;
  }
  return { update, meshes: [jackets, equipment] };
}
