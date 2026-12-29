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
/** The most skiers that one line has room for. */
const LONGEST = 36;
/** The most meters that a waiting skier moves in a second. */
export const SWAY = SHUFFLE * PACE;
/** Returns an update that gives the squared distance to the closest skier. */
export function corral(group, paths, height, fresh) {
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
  // Add the color buffer now. Adding it later compiles the shader again.
  jackets.setColorAt(0, jacketColors[0]);
  const dummy = new T.Object3D();
  // Match the two triangles of each rendered 20 m ground cell.
  function snow(x, z) {
    const i = 20 * Math.floor(x / 20),
      j = 20 * Math.floor(z / 20);
    const a = (x - i) / 20,
      b = (z - j) / 20;
    const y0 = height(i + 20, j),
      y1 = height(i, j + 20);
    return a + b <= 1
      ? height(i, j) * (1 - a - b) + a * y0 + b * y1
      : height(i + 20, j + 20) * (a + b - 1) + (1 - b) * y0 + (1 - a) * y1;
  }
  let time = 0;
  /** Skiers for a viewer at `camera`, `dt` seconds later. */
  function update(camera, dt) {
    time += dt;
    let count = 0,
      closest = Infinity;
    for (const { lift, points, closed, minutes } of paths) {
      if (
        closed ||
        // Without a reported wait nobody knows of a line, so none is drawn.
        !(minutes > 0) ||
        camera.distanceToSquared(points[0]) > 950 ** 2
      )
        continue;
      const [a, b] = points,
        angle = Math.atan2(b.z - a.z, b.x - a.x),
        u = Math.cos(angle),
        v = Math.sin(angle);
      const side = lift.queue === "left" ? -1 : 1;
      const n = Math.min(LONGEST, 4 + Math.round(2 * minutes));
      for (let i = 0; i < n; i++) {
        const lane = Math.floor(i / 8),
          back = lane % 2,
          phase = i * 8.31 + time * PACE;
        const along =
          -13 -
          (back ? 7 - (i % 8) : i % 8) * 5.7 +
          (back ? -1 : 1) * SHUFFLE * Math.sin(phase);
        const across = side * (12 + lane * 4.4 + 0.37 * Math.sin(i * 71));
        const x = a.x + u * along - v * across,
          z = a.z + v * along + u * across;
        dummy.position.set(x, snow(x, z) + 0.12, z);
        dummy.rotation.set(
          0,
          -angle + (back ? Math.PI : 0) + 0.08 * Math.sin(i * 9),
          0.023 * Math.cos(phase),
        );
        dummy.scale.setScalar(0.94 + 0.08 * Math.cos(i * 29));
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
