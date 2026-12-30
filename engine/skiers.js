import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { figures } from "./astra/riders.js";
import { compact } from "./compact.js";
import { upload } from "./instances.js";
import { random } from "./random.js";
import { swap } from "./shader.js";

const LIMIT = 96,
  HERO = 32,
  RANGE = 1400;
const colors = [0xff3926, 0xffb015, 0x00c8b6, 0x2776ff, 0xff2678, 0xa5de23].map(
  (c) => new T.Color(c),
);

// Local +X points down the run. Keep the gloves, goggles and edges readable
// against the snow even when the jacket is only a few pixels across.
function model(board) {
  const parts = [],
    ink = 0x14203a,
    pants = 0x283354,
    gold = 0xffac35,
    jacket = 0xffffff;
  function part(shape, color, x, y, z, tilt = 0, yaw = 0) {
    shape.rotateZ(tilt).rotateY(yaw).translate(x, y, z);
    const n = shape.attributes.position.count,
      rgb = new T.Color(color),
      values = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) rgb.toArray(values, 3 * i);
    shape.setAttribute("color", new T.BufferAttribute(values, 3));
    parts.push(shape);
  }
  const box = (w, h, d, ...args) => part(new T.BoxGeometry(w, h, d), ...args);
  const yaw = board ? 1.05 : 0;
  part(
    new T.CylinderGeometry(0.78, 0.63, 1.58, 7),
    jacket,
    0.06,
    2.54,
    0,
    -0.33,
    yaw,
  );
  part(new T.CylinderGeometry(0.66, 0.58, 0.26, 7), ink, 0.34, 3.3, 0, -0.2);
  part(new T.SphereGeometry(0.65, 8, 6), ink, 0.49, 3.87, 0);
  box(0.42, 0.36, 1.09, gold, 0.97, 3.83, 0, -0.14);
  box(0.69, 0.12, 1.22, jacket, 0.45, 4.06, 0);
  for (const s of [-1, 1]) {
    const x = board ? s * 0.79 : 0,
      z = board ? 0 : s * 0.4;
    box(0.87, 0.35, 0.53, ink, x, 0.38, z, 0, yaw);
    box(0.51, 0.97, 0.52, pants, x + 0.13, 0.93, z, -0.33);
    box(
      0.57,
      1.09,
      0.56,
      ink,
      x * 0.62,
      1.59,
      z,
      0.56 + (board ? s * 0.46 : 0),
    );
    if (board) {
      box(1.47, 0.53, 0.53, jacket, s * 0.89, 2.74, s * 0.49, -s * 0.21, -0.52);
      box(0.51, 0.47, 0.48, ink, s * 1.53, 2.59, s * 0.83);
    } else {
      box(0.55, 1.22, 0.49, jacket, 0.36, 2.64, s * 0.84, 0.48);
      box(0.54, 0.47, 0.51, ink, 0.79, 2.21, s * 1.01);
      box(0.087, 3.14, 0.087, ink, -0.37, 1.43, s * 1.14, -0.96);
      box(5, 0.2, 0.33, ink, 0, 0.11, z);
      box(0.65, 0.19, 0.33, jacket, 2.73, 0.24, z, 0.42);
    }
  }
  if (board) {
    box(4.14, 0.22, 1.04, ink, 0, 0.12, 0);
    for (const s of [-1, 1])
      box(0.64, 0.2, 0.94, gold, s * 2.31, 0.23, 0, s * 0.4);
  }
  const material = new T.MeshLambertMaterial({ vertexColors: true });
  // Only white panels take the per-instance jacket color.
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = swap(
      shader.vertexShader,
      "#include <color_vertex>",
      `
      #include <color_vertex>
      if (color.b < .99) vColor.rgb = color.rgb;
    `,
    );
  };
  const mesh = pool(compact(mergeGeometries(parts)), material);
  mesh.name = board ? "Silhouette board" : "Silhouette skis";
  mesh.setColorAt(0, colors[0]);
  mesh.instanceColor.setUsage(T.DynamicDrawUsage);
  return mesh;
}

function pool(geometry, material) {
  const mesh = new T.InstancedMesh(geometry, material, LIMIT);
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  return mesh;
}

// A soft patch of shade under the edges anchors both silhouettes to the slope.
function shadows() {
  const disc = new T.CircleGeometry(1, 12)
    .rotateX(-Math.PI / 2)
    .scale(3.4, 1, 1.45)
    .translate(-0.35, 0.06, 0);
  const colors = new Float32Array(disc.attributes.position.count * 4).fill(1);
  for (let i = 7; i < colors.length; i += 4) colors[i] = 0;
  disc.setAttribute("color", new T.BufferAttribute(colors, 4));
  return pool(
    disc,
    new T.MeshBasicMaterial({
      color: 0x162955,
      vertexColors: true,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    }),
  );
}

function descent(trail, snow, rand) {
  if (
    trail.type !== "trail" ||
    trail.area ||
    trail.retired ||
    trail.outOfService ||
    trail.glade
  )
    return;
  const points = trail.path.map(([x, z]) => new T.Vector3(x, snow(x, z), z));
  const drop = points[0].y - points.at(-1).y;
  if (Math.abs(drop) < 5) return;
  if (drop < 0) points.reverse();
  const bounds = new T.Box3().setFromPoints(points).expandByScalar(12);
  // Distance along the centerline is independent of the spacing of map nodes.
  const distances = [0];
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    length += points[i].distanceTo(points[i - 1]);
    distances.push(length);
  }
  if (length < 60) return;
  const green = ["novice", "easy"].includes(trail.difficulty);
  const speed =
    (green ? 6 : trail.difficulty === "intermediate" ? 9 : 12) *
    (0.86 + 0.28 * rand());
  const count = Math.ceil(length / 95);
  const riders = Array.from({ length: count }, (_, i) => ({
    start: ((i + rand() * 0.55) * length) / count,
    phase: rand() * Math.PI * 2,
    board: rand() < 0.31,
    color: colors[Math.floor(rand() * colors.length)],
  }));
  return {
    trail,
    points,
    bounds,
    distances,
    length,
    speed,
    riders,
    width: Math.min(green ? 5 : 3.3, (trail.width_m ?? 16) * 0.32),
    frequency: (2 * Math.PI) / (green ? 70 : 42),
  };
}

function sample({ points, distances }, at, target) {
  let lo = 0,
    hi = points.length - 1;
  while (hi - lo > 1) {
    const mid = (hi + lo) >> 1;
    if (distances[mid] <= at) lo = mid;
    else hi = mid;
  }
  return target.lerpVectors(
    points[lo],
    points[hi],
    (at - distances[lo]) / (distances[hi] - distances[lo]),
  );
}

export function skiers(scene, { trails, ops }, snow, state) {
  const frustum = new T.Frustum(),
    projection = new T.Matrix4(),
    pose = new T.Matrix4(),
    center = new T.Vector3(),
    along = new T.Vector3(),
    side = new T.Vector3(),
    up = new T.Vector3();
  const candidates = [];
  let close,
    runs,
    meshes,
    nearby = [],
    last,
    visible = false;
  function select(camera) {
    if (!runs) {
      const rand = random();
      runs = trails.map((f) => descent(f, snow, rand)).filter(Boolean);
    }
    frustum.setFromProjectionMatrix(
      projection.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ),
    );
    const { previous, style } = state,
      reported = ops.live || ops.known(previous);
    nearby = runs.filter(
      ({ trail, bounds }) =>
        (style !== 3 || trail.lit) &&
        ops.running(trail, previous) &&
        (!reported || ops.reported(trail, previous)) &&
        bounds.distanceToPoint(camera.position) < RANGE &&
        frustum.intersectsBox(bounds),
    );
  }
  function tick(time, camera, range, dirty) {
    if (range >= RANGE || !state.layers.trails) {
      close?.clear();
      if (visible) for (const mesh of meshes) mesh.visible = false;
      visible = false;
      return false;
    }
    if (dirty) select(camera);
    else if (last === time || !nearby.length) return false;
    last = time;
    const was = visible;
    if (meshes) for (const mesh of meshes) mesh.count = 0;
    const zoom = 1 - T.MathUtils.smoothstep(range, 950, RANGE);
    close?.clear();
    let count = 0;
    for (const run of nearby) {
      const { length, speed, width, frequency } = run;
      for (const rider of run.riders) {
        const d = (rider.start + time * 0.001 * speed) % length;
        if (d <= 4 || d >= length - 4) continue;
        sample(run, d, center);
        if (center.distanceToSquared(camera.position) >= RANGE ** 2) continue;
        sample(run, d + 4, along);
        sample(run, d - 4, side);
        // A trail that descends overall can still cross a ridge. Check the
        // actual snow between map nodes, before adding the lateral turn.
        const rise = snow(along.x, along.z) - snow(side.x, side.z);
        if (rise >= 0.6) continue;
        along.sub(side);
        along.y = 0;
        along.normalize();
        side.set(-along.z, 0, along.x);
        const phase = d * frequency + rider.phase,
          turn = Math.sin(phase);
        center.addScaledVector(side, width * turn);
        center.y = snow(center.x, center.z);
        if (!frustum.containsPoint(center)) continue;

        // The tangent includes the carve velocity. Place both edges on the
        // slope and lean the torso inward without tipping the skis off it.
        along
          .addScaledVector(side, width * frequency * Math.cos(phase))
          .normalize();
        side.set(-along.z, 0, along.x);
        for (const axis of [along, side]) {
          const dx = axis.x,
            dz = axis.z;
          axis.y =
            (snow(center.x + dx, center.z + dz) -
              snow(center.x - dx, center.z - dz)) /
            2;
          axis.normalize();
        }
        up.crossVectors(side, along).normalize();
        const size =
          zoom *
          (1 - T.MathUtils.smoothstep(rise, 0, 0.6)) *
          T.MathUtils.smoothstep(Math.min(d, length - d), 4, 16) *
          (1 -
            T.MathUtils.smoothstep(
              center.distanceTo(camera.position),
              1000,
              RANGE,
            ));
        const candidate = (candidates[count] ??= { pose: new T.Matrix4() });
        candidate.range = center.distanceToSquared(camera.position);
        candidate.rider = rider;
        candidate.turn = turn;
        candidate.pose
          .makeBasis(
            along.multiplyScalar(size),
            up.multiplyScalar(size),
            side.multiplyScalar(size),
          )
          .setPosition(center);
        count++;
      }
    }
    if (count && !meshes) {
      meshes = [model(false), model(true), shadows()];
      scene.add(...meshes);
    }
    // Rank after testing the whole frustum, including trails late in the pack.
    const visibleRiders = candidates
      .slice(0, count)
      .sort((a, b) => a.range - b.range);
    count = Math.min(count, LIMIT);
    for (let i = 0; i < count; i++) {
      const { rider, turn, range, pose: frame } = visibleRiders[i];
      meshes[2].setMatrixAt(i, frame);
      if (i < HERO && range < 300 ** 2) {
        close ??= figures(scene, "Carver", HERO, true);
        pose.copy(frame).scale(up.setScalar(2.68));
        close.draw(pose, rider.board, rider.color, turn);
      } else {
        const mesh = meshes[+rider.board];
        pose.copy(frame);
        for (let j = 0; j < 3; j++)
          pose.elements[j + 4] -= 0.26 * turn * pose.elements[j + 8];
        mesh.setMatrixAt(mesh.count, pose);
        mesh.setColorAt(mesh.count++, rider.color);
      }
    }
    close?.finish();
    if (meshes) {
      meshes[2].count = count;
      for (const mesh of meshes) {
        mesh.visible = mesh.count > 0;
        if (mesh.visible) upload(mesh);
      }
    }
    visible = count > 0;
    return was || visible;
  }
  return {
    tick,
    get visible() {
      return visible;
    },
  };
}

// Look only when a passenger reaches the ramp. Follow a nearby downhill
// segment, using the same status and night restrictions as the carving pass.
export function trailExit(foot, { trails, ops }, snow, { previous, style }) {
  let best = 65 ** 2,
    exit = null;
  for (const f of trails) {
    if (
      f.type !== "trail" ||
      f.area ||
      f.glade ||
      f.retired ||
      f.outOfService ||
      (style === 3 && !f.lit) ||
      !ops.running(f, previous) ||
      !ops.reported(f, previous)
    )
      continue;
    for (let j = 1; j < f.path.length; j++) {
      const [x, z] = f.path[j - 1],
        [u, v] = f.path[j];
      const dx = u - x,
        dz = v - z,
        len = dx * dx + dz * dz;
      if (!len) continue;
      const t = T.MathUtils.clamp(
        ((foot.x - x) * dx + (foot.z - z) * dz) / len,
        0,
        1,
      );
      const distance = (x + dx * t - foot.x) ** 2 + (z + dz * t - foot.z) ** 2;
      if (distance >= best) continue;
      const direction = Math.sign(snow(x, z) - snow(u, v));
      if (!direction) continue;
      const ahead = T.MathUtils.clamp(
        t + (direction * 20) / Math.sqrt(len),
        0,
        1,
      );
      const tx = x + dx * ahead,
        tz = z + dz * ahead;
      if (snow(tx, tz) > foot.y + 1) continue;
      best = distance;
      exit = { x: tx, z: tz, yaw: -Math.atan2(direction * dz, direction * dx) };
    }
  }
  return exit;
}
