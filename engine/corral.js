import * as T from "three";
import { prop } from "./astra/prop.js";
import { show } from "./instances.js";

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
/** The most meters that a waiting skier moves in a second. */
export const SWAY = SHUFFLE * PACE;
/** Returns an update that gives the squared distance to the closest skier. */
export function corral(group, paths, snow, fresh) {
  const material = new T.MeshLambertMaterial({ vertexColors: true });
  const create = (g, capacity = LONGEST) => {
    const m = new T.InstancedMesh(g, material, paths.length * capacity);
    m.frustumCulled = false;
    m.count = 0;
    group.add(m);
    return m;
  };
  const jackets = create(shape(true)),
    equipment = create(shape(false)),
    fence = create(barrier(), 16);
  equipment.instanceMatrix = jackets.instanceMatrix;
  fence.name = "Corral fence";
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
      fences = 0,
      closest = Infinity;
    for (const {
      lift,
      points,
      closed,
      minutes,
      stopped,
      open,
      empty,
      hour,
    } of paths) {
      if (
        closed ||
        stopped ||
        lift.retired ||
        (minutes == null ? !open || empty : !(minutes > 0)) ||
        camera.distanceToSquared(points[0]) >= FAR ** 2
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
      const lead =
        open && lift.archetype !== "surface" && lift.archetype !== "carpet"
          ? 49
          : 13;
      if (!ambient) {
        const lanes = Math.ceil(n / 8),
          sections = Math.min(8, n);
        for (const edge of [0, lanes]) {
          const across = side * (9.8 + edge * 4.4);
          let x = a.x - u * (lead - 2.85) - v * across,
            z = a.z - v * (lead - 2.85) + u * across;
          let y = snow(x, z);
          for (let i = 0; i < sections; i++) {
            const nextX = x - 5.7 * u,
              nextZ = z - 5.7 * v,
              nextY = snow(nextX, nextZ);
            dummy.position.set(x, y, z);
            dummy.rotation.set(0, -angle + Math.PI, 0);
            dummy.scale.set(0.95, shown, shown);
            dummy.updateMatrix();
            // Shear the tape to the next foot while keeping posts vertical.
            dummy.matrix.elements[1] = (nextY - y) / 6;
            fence.setMatrixAt(fences++, dummy.matrix);
            x = nextX;
            z = nextZ;
            y = nextY;
          }
        }
      }
      for (let i = 0; i < n; i++) {
        const lane = Math.floor(i / 8),
          back = lane % 2,
          phase = i * 8.31 + time * PACE;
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
    jackets.count = equipment.count = count;
    show(jackets, fresh);
    equipment.visible = fresh.delete(equipment) || count > 0;
    return closest;
  }
  return { update, meshes: [jackets, equipment, fence] };
}
