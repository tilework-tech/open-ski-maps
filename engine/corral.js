import * as T from "three";
import { prop } from "./astra/prop.js";
import { ACROSS, APART, BERM, GAP, RAMP, openWay } from "./approach.js";
import { show } from "./instances.js";
import { disc, patches } from "./shades.js";

// Local +X is uphill. Match the riders' taper, helmet and visor, with
// bent elbows and upright poles for a standing, shuffling stance.
const ink = 0x131d34,
  seam = 0x334363,
  ivory = 0xe2f3ff,
  gold = 0xff9834;
function shape(jacket) {
  const { part, finish } = prop();
  const taper = (c, x, y, z, r, h, angle = 0, top = 1) =>
    part(c, x, y, z, r, h, r, angle, new T.CylinderGeometry(top, 1, 1, 8));
  if (jacket) {
    taper(0xffffff, 0.04, 2.98, 0, 0.61, 1.56, -0.09, 1.19);
    taper(0xffffff, 0.05, 3.77, 0, 0.74, 0.35, 0.05, 0.8);
  } else {
    taper(ink, 0, 2.23, 0, 0.64, 0.21);
    taper(ivory, 0.075, 3.36, 0, 0.71, 0.16, -0.09, 1.02);
    taper(ink, 0.15, 3.97, 0, 0.45, 0.4);
    part(ink, 0.24, 4.45, 0, 0.51, 0.5, 0.48, 0, new T.SphereGeometry(1, 9, 6));
    part(
      seam,
      0.22,
      4.48,
      0,
      0.56,
      0.55,
      0.53,
      -0.07,
      new T.SphereGeometry(1, 10, 5, 0, 2 * Math.PI, 0, 1.52),
    );
    part(ink, 0.54, 4.66, 0, 0.65, 0.07, 0.91, -0.04);
    part(gold, 0.66, 4.43, 0, 0.29, 0.32, 0.89, -0.15);
    part(0xffedaa, 0.81, 4.51, -0.07, 0.045, 0.064, 0.64, -0.15);
  }
  for (const side of [-1, 1]) {
    const boot = side * 0.41;
    if (jacket) {
      taper(0xffffff, 0.26, 3.16, side * 0.77, 0.23, 0.98, 0.42, 1.21);
      taper(0xffffff, 0.76, 2.75, side * 0.82, 0.2, 0.85, 1.26, 1.1);
    } else {
      part(ivory, 0.24, 4.44, side * 0.46, 0.62, 0.13, 0.07);
      taper(seam, 0.15, 1.83, boot, 0.24, 1.09, 0.44, 1.13);
      taper(seam, 0.21, 0.94, boot, 0.22, 1.05, -0.25, 1.09);
      part(ink, 0.1, 0.42, boot, 0.91, 0.49, 0.37);
      part(seam, 0.02, 0.52, boot, 0.63, 0.12, 0.4);
      part(ink, 0, 0.11, boot, 4.44, 0.13, 0.31);
      part(ivory, 0, 0.19, boot, 4.38, 0.05, 0.29);
      for (const end of [-1, 1])
        part(
          end > 0 ? gold : ink,
          2.39 * end,
          0.21,
          boot,
          0.46,
          0.14,
          0.31,
          end * 0.39,
        );
      part(ink, 1.17, 2.65, side * 0.86, 0.4, 0.42, 0.39);
      taper(seam, 1.1, 1.51, side * 1.03, 0.039, 3, -0.11);
      taper(ink, 0.96, 0.27, side * 1.03, 0.132, 0.06, -0.11);
    }
  }
  return finish();
}

// Six-metre sections with a painted ferrule and two tensioned tapes.
function barrier() {
  const { part, finish } = prop();
  for (const x of [0.065, 5.935]) {
    part(seam, x, 0.96, 0, 0.105, 2.48, 0.17);
    part(0xf75c37, x, 2.04, 0, 0.118, 0.47, 0.22);
    part(ivory, x, 2.32, 0, 0.13, 0.13, 0.24);
  }
  part(0xe95336, 3, 1.76, 0, 6, 0.21, 0.08);
  part(0xeeb45a, 3, 0.92, 0, 6, 0.09, 0.07);
  return finish();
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
/** The most skiers that stand around all lifts in reach. */
const CROWD = 640;
/** The most meters that a waiting skier moves in a second. */
export const SWAY = SHUFFLE * PACE;
/** A way straight off the line, for a path that has none. */
function straight({ points: [a, b], lift }) {
  const d = Math.hypot(b.x - a.x, b.z - a.z),
    [ux, uz] = [(a.x - b.x) / d, (a.z - b.z) / d];
  return openWay({
    lift,
    x: a.x,
    z: a.z,
    ux,
    uz,
    wx: uz,
    wz: -ux,
    ahead: 46,
    queue: true,
  });
}
/** The most sections of netting along one ramp. */
const NETS = 2 * Math.floor((RAMP - 3.6) / APART);
/** Netting along the edges of a ramp, wherever it is high over the snow. */
function netting(way, snow) {
  const out = [],
    from = {},
    to = {};
  for (const side of [-1, 1].map((v) => v * (BERM * way.slim - 0.5)))
    for (let at = way.edge + 0.6; at + APART < way.foot - 3; at += APART) {
      way.place(at, side, from);
      way.place(at + APART, side, to);
      const y = way.rise(at, from.x, from.z),
        next = way.rise(at + APART, to.x, to.z);
      if (y - snow(from.x, from.z) < 2) continue;
      const long = Math.hypot(to.x - from.x, to.z - from.z) / 6,
        matrix = new T.Matrix4()
          .makeRotationY(Math.atan2(from.z - to.z, to.x - from.x))
          .scale(new T.Vector3(long, 1, 1))
          .setPosition(from.x, y + 0.3, from.z);
      matrix.elements[1] = (next - y) / 6;
      out.push(matrix);
    }
  return out.map((matrix) => ({ matrix, foot: way.middle }));
}
/**
 * The lines at the base of each path, on the `way` that it has, and the netting
 * beside as many `ramps`, which `net` gets. Returns an update that gives the
 * squared distance to the closest skier.
 */
export function corral(group, paths, snow, fresh, ramps = 0) {
  const material = new T.MeshLambertMaterial({ vertexColors: true });
  const most = Math.min(CROWD, paths.length * LONGEST);
  const create = (g, capacity = most) => {
    const m = new T.InstancedMesh(g, material, capacity);
    m.frustumCulled = false;
    m.count = 0;
    group.add(m);
    return m;
  };
  let nets = [];
  const jackets = create(shape(true)),
    equipment = create(shape(false)),
    fence = create(barrier(), paths.length * 16 + ramps * NETS),
    shade = patches(disc().scale(2.6, 1, 1.25).translate(0, 0.07, 0), most);
  shade.instanceMatrix = jackets.instanceMatrix;
  shade.name = "Corral shade";
  group.add(shade);
  equipment.instanceMatrix = jackets.instanceMatrix;
  fence.name = "Corral fence";
  jackets.name = "Corral jackets";
  equipment.name = "Corral equipment";
  // Add the color buffer now. Adding it later compiles the shader again.
  jackets.setColorAt(0, jacketColors[0]);
  const dummy = new T.Object3D(),
    spot = {};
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
      fences = 0,
      closest = Infinity;
    for (const { matrix, foot } of nets) {
      const range = camera.distanceTo(foot);
      if (range >= FAR) continue;
      dummy.matrix.copy(matrix);
      dummy.matrix.elements[5] = 1 - T.MathUtils.smoothstep(range, NEAR, FAR);
      fence.setMatrixAt(fences++, dummy.matrix);
    }
    for (const path of paths) {
      const { lift, points, closed, minutes, stopped, open, empty, hour } =
        path;
      if (
        closed ||
        stopped ||
        lift.retired ||
        (minutes == null ? !open || empty : !(minutes > 0)) ||
        camera.distanceToSquared(points[0]) >= FAR ** 2
      )
        continue;
      const shown =
          1 - T.MathUtils.smoothstep(camera.distanceTo(points[0]), NEAR, FAR),
        { place, begin, side, rows, lanes } = (path.way ??= straight(path)),
        ambient = minutes == null,
        // Groups stand around four by four, and a line fills its lanes.
        deep = Math.min(4, rows),
        n = ambient
          ? Math.min(deep * lanes, visitors(lift, points[0], hour))
          : Math.min(LONGEST, rows * lanes, 4 + Math.round(2 * minutes));
      // Nobody waits where there is no room.
      if (!n || count + n > most) continue;
      if (!ambient) {
        const sections = Math.min(rows, n);
        for (const edge of [0, Math.ceil(n / rows)]) {
          const across = side * (edge * ACROSS - 1);
          let { x, z } = place(begin + 0.15, across, spot),
            y = snow(x, z);
          for (let i = 1; i <= sections; i++) {
            const next = place(begin + 0.15 + i * APART, across, spot),
              nextY = snow(next.x, next.z);
            dummy.position.set(x, y, z);
            dummy.rotation.set(0, Math.atan2(-spot.dz, spot.dx), 0);
            dummy.scale.set(0.95, shown, shown);
            dummy.updateMatrix();
            // Shear the tape to the next foot while keeping posts vertical.
            dummy.matrix.elements[1] = (nextY - y) / 6;
            fence.setMatrixAt(fences++, dummy.matrix);
            x = next.x;
            z = next.z;
            y = nextY;
          }
        }
      }
      for (let i = 0; i < n; i++) {
        const lane = Math.floor(i / rows),
          back = lane % 2,
          phase = i * 8.31 + time * PACE;
        const along = ambient
          ? (i % deep) * 5.1 - Math.sin(i * 4) * 1.5 - SHUFFLE * Math.sin(phase)
          : (back ? rows - 1 - (i % rows) : i % rows) * APART +
            (back ? 1 : -1) * SHUFFLE * Math.sin(phase);
        const across = ambient
          ? 3.2 + Math.floor(i / deep) * 4 + Math.sin(i * 8) * 1.4
          : 1.2 + lane * ACROSS + 0.37 * Math.sin(i * 71);
        const { x, z, dx, dz } = place(
          begin + GAP + along,
          side * across,
          spot,
        );
        dummy.position.set(x, snow(x, z) + 0.12, z);
        dummy.rotation.set(
          0,
          Math.atan2(dz, -dx) +
            (ambient ? 0.63 * Math.sin(i * 3.7) : back ? Math.PI : 0) +
            0.08 * Math.sin(i * 9),
          0.023 * Math.cos(phase),
        );
        dummy.scale.setScalar(shown * (0.94 + 0.08 * Math.cos(i * 29)));
        dummy.updateMatrix();

        // Shear along the ski line, so the skier stays upright on a ramp.
        const alongX = 2 * Math.cos(dummy.rotation.y),
          alongZ = -2 * Math.sin(dummy.rotation.y);
        dummy.matrix.elements[1] +=
          (dummy.scale.x *
            (snow(x + alongX, z + alongZ) - snow(x - alongX, z - alongZ))) /
          4;
        jackets.setMatrixAt(count, dummy.matrix);
        jackets.setColorAt(count, jacketColors[(i * 5 + lane) % 7]);
        closest = Math.min(closest, camera.distanceToSquared(dummy.position));
        count++;
      }
    }
    fence.count = fences;
    show(fence, fresh);
    jackets.count = count;
    show(jackets, fresh);
    for (const mesh of [equipment, shade]) {
      mesh.count = count;
      mesh.visible = fresh.delete(mesh) || count > 0;
    }
    return closest;
  }
  return {
    update,
    shade,
    net: (ways) => (nets = ways.flatMap((way) => netting(way, snow))),
    meshes: [jackets, equipment, fence, shade],
  };
}
