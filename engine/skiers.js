import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { figures } from "./astra/riders.js";
import { compact } from "./compact.js";
import { descents, sample } from "./descents.js";
import { upload } from "./instances.js";
import { PEOPLE, PERSON } from "./passengers.js";
import { random } from "./random.js";
import { swap } from "./shader.js";

const LIMIT = 96,
  HERO = 32,
  RANGE = 1400,
  // Brings the distant model to the size of the close one.
  MODEL = 1.25,
  // A lift that feeds a run this close to its top brings everyone who skis it.
  TOP = 110,
  // Others start this far down a run that begins beside an open lift.
  BELOW = 130;
const { smoothstep } = T.MathUtils;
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

/** People who loop down a run, spread over its length. */
function crowd({ length }, rand) {
  const count = Math.ceil(length / 95);
  return Array.from({ length: count }, (_, i) => ({
    start: ((i + rand() * 0.55) * length) / count,
    phase: rand() * Math.PI * 2,
    board: rand() < 0.31,
    color: colors[Math.floor(rand() * colors.length)],
  }));
}

/**
 * Everyone on skis or a board away from the lifts. `lifts` hands over its
 * passengers at the foot of each ramp, and they ski on from there. Runs that no
 * lift feeds at the top have people who loop down instead.
 */
export function skiers(
  scene,
  pack,
  snow,
  state,
  { slopes = descents(pack, snow, state), lifts } = {},
) {
  const frustum = new T.Frustum(),
    projection = new T.Matrix4(),
    pose = new T.Matrix4(),
    center = new T.Vector3(),
    along = new T.Vector3(),
    side = new T.Vector3(),
    up = new T.Vector3();
  const candidates = [],
    crowds = new Map(),
    ranked = [];
  let close,
    meshes,
    eye,
    time,
    zoom,
    count = 0,
    nearby = [],
    feeds = [],
    last,
    visible = false;
  function select(camera, range) {
    eye = camera.position;
    frustum.setFromProjectionMatrix(
      projection.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ),
    );
    const sees = (bounds, within) =>
      bounds.distanceToPoint(camera.position) < within &&
      frustum.intersectsBox(bounds);
    const overview = range >= RANGE,
      fed = new Map();
    feeds = [];
    // From an overview, only an eye right beside a lift sees its passengers.
    const within = overview ? PEOPLE[1] : RANGE;
    for (const feed of lifts?.departures(
      eye,
      overview ? 2 * within : Infinity,
    ) ?? []) {
      let since = Infinity,
        until = 0;
      const { ways, missed } = feed.exits();
      // Where its riders do not go, others start well below the lift, so that
      // nobody fades in beside it.
      for (const run of missed)
        fed.set(run, Math.max(BELOW, fed.get(run) ?? 0));
      for (const way of ways) {
        const { run, at, shown } = way;
        if (at < TOP) fed.set(run, Math.max(way.until, fed.get(run) ?? 0));
        shown.length = 0;
        if (!sees(way.bounds, within)) continue;
        for (const { sphere, from, to } of way.stretches) {
          if (
            sphere.distanceToPoint(eye) >= within ||
            !frustum.intersectsSphere(sphere)
          )
            continue;
          if (shown.at(-1) === from) shown[shown.length - 1] = to;
          else shown.push(from, to);
          since = Math.min(since, from);
          until = Math.max(until, to);
        }
      }
      if (until) feeds.push({ feed, since, until });
    }
    nearby = [];
    if (overview || !state.layers.trails) return;
    if (!crowds.size) {
      const rand = random();
      for (const run of slopes.runs()) crowds.set(run, crowd(run, rand));
    }
    for (const run of slopes.runs()) {
      // Lift riders may leave a run before a climb. Others ski on from there.
      const top = fed.get(run) ?? 0;
      if (top > run.length - 90 || !sees(run.bounds, RANGE)) continue;
      if (slopes.usable(run)) nearby.push({ run, top });
    }
  }
  /** Someone at `center` who may be drawn, if enough others are farther away. */
  function enter(fresh) {
    const candidate =
      (ranked[count] =
      candidates[count] ??=
        {
          pose: new T.Matrix4(),
        });
    count++;
    candidate.range = center.distanceToSquared(eye);
    // Whoever just left a ramp keeps the close model that they arrived in.
    candidate.rank = candidate.range * (1 - 0.95 * fresh);
    return candidate;
  }
  /** Stand someone on the snow at `center`, heading `along` the map. */
  function stand(candidate, size, lift = 0) {
    const { grip } = candidate;
    along.y = 0;
    along.normalize();
    side.set(-along.z, 0, along.x);
    // Off the ramp, the skis turn from level to the slope of the snow.
    tilt(along, grip);
    tilt(side, grip);
    up.crossVectors(side, along).normalize();
    center.y += lift;
    candidate.pose
      .makeBasis(
        along.multiplyScalar(size),
        up.multiplyScalar(size),
        side.multiplyScalar(size),
      )
      .setPosition(center);
  }
  function tilt(axis, grip) {
    const { x, z } = axis;
    axis.y =
      (grip *
        (snow(center.x + x, center.z + z) - snow(center.x - x, center.z - z))) /
      2;
    axis.normalize();
  }
  const person = new T.Sphere(new T.Vector3(), 10);
  /** Whether someone at a place can show, also if only in part. */
  function inView(at) {
    person.center.copy(at);
    return frustum.intersectsSphere(person);
  }
  const far = (distance) => 1 - smoothstep(distance, 1000, RANGE);
  function loop({ run, top }) {
    const { length, speed, width, frequency } = run;
    for (const rider of crowds.get(run)) {
      const d = (rider.start + time * 0.001 * speed) % length;
      if (d <= top + 4 || d >= length - 4) continue;
      sample(run, d, center);
      center.y = snow(center.x, center.z);
      if (center.distanceToSquared(eye) >= RANGE ** 2 || !inView(center))
        continue;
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
      // The tangent includes the carve velocity.
      along.addScaledVector(side, width * frequency * Math.cos(phase));
      const candidate = enter(0);
      candidate.board = rider.board;
      candidate.color = rider.color;
      candidate.turn = turn;
      candidate.grip = 1;
      candidate.way = undefined;
      stand(
        candidate,
        zoom *
          (1 - smoothstep(rise, 0, 0.6)) *
          smoothstep(d - top, 4, 60) *
          smoothstep(length - d, 4, 30) *
          far(center.distanceTo(eye)),
      );
    }
  }
  const heading = new T.Vector3(),
    foot = new T.Vector3();
  /** The line that one person takes: from the seat onto turns of their own. */
  function track(way, at, abeam, whim, target) {
    way.place(at, target, heading);
    const { x, z } = heading,
      length = Math.hypot(x, z) || 1,
      lane = ((whim * 89) % 1) * 2 - 1,
      turn = way.resting
        ? 0
        : Math.sin((at * 2 * Math.PI) / (46 + 18 * whim) + whim * 40),
      swing = way.swing(at),
      shift =
        abeam * (1 - smoothstep(at, 0, 60)) +
        swing * ((way.resting ? 1 : 0.45) * lane + 0.65 * turn);
    target.x -= (z / length) * shift;
    target.z += (x / length) * shift;
    return turn * Math.min(1, swing / 3);
  }
  function glide(way, seconds, person) {
    const at = way.reach(seconds, person.whim);
    way.place(at, center);
    const distance = center.distanceTo(eye),
      // Passengers do not show from farther away. Those who ski on grow over
      // the first stretch of the run.
      size =
        Math.max(
          1 - smoothstep(distance, ...PEOPLE),
          zoom * far(distance) * smoothstep(at, 0, 50),
        ) * smoothstep(way.seconds - seconds, 0, way.resting ? 6 : 4);
    if (size <= 0 || !inView(center)) return;
    const candidate = enter(1 - smoothstep(at, 40, 120));
    candidate.board = person.board;
    candidate.color = person.color;
    candidate.grip = smoothstep(at, 0, 8);
    candidate.way = way;
    candidate.at = at;
    candidate.person = person;
    candidate.size = size;
  }
  /** Place a lift rider who made it into the picture. */
  function settle(candidate) {
    const { way, at, person, size } = candidate,
      { side: abeam, whim } = person;
    candidate.turn = track(way, at, abeam, whim, center);
    track(way, at + 0.5, abeam, whim, along);
    track(way, at - 0.5, abeam, whim, side);
    along.sub(side);
    center.y = snow(center.x, center.z);
    // The ramp meets the snow along its middle, a little above the surface.
    const loose = 1 - smoothstep(at, 0, 12);
    let lift = 0;
    if (loose) {
      track(way, 0, abeam, whim, foot);
      lift = (way.start.y - snow(foot.x, foot.z)) * loose;
    }
    stand(candidate, size, lift);
  }
  function tick(now, camera, range, dirty) {
    if (dirty) select(camera, range);
    else if (last === now || !(nearby.length || feeds.length)) return false;
    last = time = now;
    eye = camera.position;
    const was = visible;
    if (meshes) for (const mesh of meshes) mesh.count = 0;
    zoom = 1 - smoothstep(range, 950, RANGE);
    close?.clear();
    count = 0;
    for (const part of nearby) loop(part);
    for (const { feed, since, until } of feeds)
      feed.each(time, since, until, glide);
    if (count && !meshes) {
      meshes = [model(false), model(true), shadows()];
      scene.add(...meshes);
    }
    // Rank after testing the whole frustum, including trails late in the pack.
    ranked.length = count;
    ranked.sort((a, b) => a.rank - b.rank);
    // With too many, the farthest ones shrink away, so that none blinks.
    const edge = count > LIMIT ? Math.sqrt(ranked[LIMIT].rank) : Infinity;
    count = Math.min(count, LIMIT);
    for (let i = 0; i < count; i++) {
      const candidate = ranked[i];
      if (candidate.way) settle(candidate);
      const { board, color, turn, grip, range, rank, pose: frame } = candidate;
      if (edge < Infinity)
        frame.scale(
          up.setScalar(1 - smoothstep(Math.sqrt(rank), 0.8 * edge, edge)),
        );
      pose.copy(frame).scale(up.setScalar(MODEL * grip));
      meshes[2].setMatrixAt(i, pose);
      if (i < HERO && range < 300 ** 2) {
        close ??= figures(scene, "Carver", HERO, true);
        pose.copy(frame).scale(up.setScalar(PERSON));
        close.draw(pose, board, color, turn, 0, 1, grip);
      } else {
        const mesh = meshes[+board];
        pose.copy(frame).scale(up.setScalar(MODEL));
        for (let j = 0; j < 3; j++)
          pose.elements[j + 4] -= 0.26 * turn * pose.elements[j + 8];
        mesh.setMatrixAt(mesh.count, pose);
        mesh.setColorAt(mesh.count++, color);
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
