import { course } from "./navigation.js";
import * as T from "three";
import { compact } from "./compact.js";
import { upload } from "./instances.js";
import { caster } from "./shades.js";

// A faceted snow surface with ice-blue dye at the lip. Coordinates are meters.
const snow = 0xf5fbff,
  alloy = 0x95bad2,
  snowTint = 0xd7eafb,
  ice = 0xabc8e4,
  dye = 0x2683bb,
  steel = 0x243553,
  orange = 0xf46735;
function model() {
  const positions = [],
    colors = [],
    tint = new T.Color();
  const indices = [],
    shared = new Map();
  function quad(a, b, c, d, color, smooth = false) {
    tint.setHex(color);
    for (const point of [a, b, c, a, c, d]) {
      // Adjacent cross sections share both position and lighting on snow.
      // Keep separate normals at a lip, paint break or metal corner.
      const prior = smooth && shared.get(point);
      if (prior && prior.color === color) {
        indices.push(prior.index);
        continue;
      }
      const index = positions.length / 3;
      indices.push(index);
      if (smooth) shared.set(point, { color, index });
      positions.push(...point);
      colors.push(tint.r, tint.g, tint.b);
    }
  }
  // Join neighboring cross sections. Each color belongs to one strip.
  function join(a, b, paint, smooth = true) {
    for (let i = 0; i < paint.length; i++)
      quad(a[i], b[i], b[i + 1], a[i + 1], paint[i], smooth);
  }
  function block(x, z, width, length, base, top, color, lid = color) {
    const ends = [z - length / 2, z + length / 2].map((at) =>
      [
        [-1, base],
        [-1, top],
        [1, top],
        [1, base],
      ].map(([side, y]) => [x + (side * width) / 2, y, at]),
    );
    join(...ends, [color, lid, color], false);
    quad(...ends[0], color);
    quad(...ends[1].reverse(), color);
  }
  function finish() {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
    g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    return compact(g);
  }
  return { join, block, quad, finish };
}

// Local +Z points down the run. The takeoff and landing have separate profiles.
function obstacle(kind) {
  const { join, block, quad, finish } = model();
  if (kind === "jump") {
    let last;
    // Round the shoulders into the run. The two dyed breaks remain crisp.
    for (const [z, h, w, color] of [
      [-15, -0.7, 5, snow],
      [-12, 0.08, 4.85, snow],
      [-9, 0.39, 4.62, snow],
      [-6, 1, 4.4, snow],
      [-4, 1.65, 4.18, snow],
      [-2, 2.55, 4, snow],
      [-0.5, 3.55, 4, snow],
      [0, 3.95, 4, snow],
      [0.32, 4, 4, dye],
      [0.62, 3.76, 4, ice],
      [1.1, 2.55, 4.1, ice],
      [1.68, 2.16, 4.25, snowTint],
      [2.5, 2.1, 4.48, snow],
      [5.8, 2.1, 5, snow],
      [6.12, 2.07, 5, dye],
      [7.5, 1.91, 5.2, snow],
      [10, 1.18, 5.54, snow],
      [12, 0.47, 5.82, snow],
      [14, 0.05, 6, snow],
      [16, -0.68, 6, snow],
    ]) {
      const shoulder = Math.max(0.6, h * 0.68);
      const section = [
        [-w - shoulder - 1, -1, z],
        [-w - shoulder, Math.min(h - 0.36, h * 0.18), z],
        [-w - 0.48, h - 0.29, z],
        [-w, h, z],
        [w, h, z],
        [w + 0.48, h - 0.29, z],
        [w + shoulder, Math.min(h - 0.36, h * 0.18), z],
        [w + shoulder + 1, -1, z],
      ];
      if (last)
        join(last, section, [
          snowTint,
          ice,
          snowTint,
          color,
          snowTint,
          ice,
          snowTint,
        ]);
      last = section;
    }
    for (const side of [-1, 1]) {
      const x = side * 4.18;
      block(x, 0, 0.115, 0.115, 2.4, 5.82, steel);
      block(x, 0, 0.15, 0.15, 5.78, 5.92, orange);
      const flag = (u, v) => [x + side * u, 5.7 - v - u * 0.1, -0.12 * u];
      quad(flag(0, 0), flag(1.65, 0), flag(1.27, 0.44), flag(0, 0.44), orange);
      quad(
        flag(0, 0.44),
        flag(1.27, 0.44),
        flag(1.39, 0.58),
        flag(0, 0.58),
        snow,
      );
      quad(
        flag(0, 0.58),
        flag(1.39, 0.58),
        flag(1.65, 0.85),
        flag(0, 0.85),
        orange,
      );
    }
  } else {
    // A tapered snow pad buries the feet, with a small entry ramp.
    let last;
    const w = kind === "box" ? 1.39 : 0.73;
    for (const [z, y] of [
      [-9, -0.45],
      [-7, 0.31],
      [-5.4, 0.84],
      [-4.8, 0.76],
      [-3, 0.24],
      [4, 0.21],
      [7, -0.6],
    ]) {
      const row = [
        [-w - 1.3, -1, z],
        [-w, y, z],
        [w, y, z],
        [w + 1.3, -1, z],
      ];
      if (last) join(last, row, [snowTint, snow, snowTint]);
      last = row;
    }
    if (kind === "box") {
      block(0, 0, 2.27, 10, -1.2, 1.31, steel);
      for (const side of [-1, 1]) {
        const x = 1.14 * side;
        block(x, 0, 0.055, 9.78, 0.48, 1.14, orange);
        block(x, 0, 0.14, 10.1, 1.28, 1.47, alloy, snow);
        for (const z of [-4, -2, 0, 2, 4])
          block(x, z, 0.14, 0.13, 0.4, 1.25, steel);
      }
      block(0, 0, 2.16, 10, 1.3, 1.46, steel, 0xe7f4fa);
    } else {
      for (const z of [-4.5, 0, 4.5]) {
        block(0, z, 0.27, 0.33, -1, 1.63, steel);
        block(0, z, 0.58, 0.56, 0.22, 0.37, alloy);
        block(0, z, 0.32, 0.39, 1.16, 1.44, orange);
      }
      block(0, 0, 0.38, 11, 1.52, 1.78, orange);
      block(0, 0, 0.43, 11.05, 1.78, 1.92, alloy, snow);
      for (const z of [-5.4, 5.4]) block(0, z, 0.42, 0.21, 1.51, 1.79, steel);
    }
  }
  return finish();
}

// Follow the mapped centerline through bends. Drape the cross sections over
// the rendered triangles so the deck meets the hill even on a side slope.
function trough(line, height) {
  const { join, finish } = model(),
    steps = Math.min(256, Math.ceil(line.length / 4));
  const profile = [
    [-16, -1],
    [-14, 0.58],
    [-11.9, 4.98],
    [-11, 5.5],
    [-10, 5.5],
    [-9.55, 5.5],
    [-9, 3.1],
    [-8, 1.55],
    [-6.5, 0.65],
    [-4, 0.55],
    [4, 0.55],
    [6.5, 0.65],
    [8, 1.55],
    [9, 3.1],
    [9.55, 5.5],
    [10, 5.5],
    [11, 5.5],
    [11.9, 4.98],
    [14, 0.58],
    [16, -1],
  ];
  const paint = [
    snowTint,
    ice,
    ice,
    snow,
    dye,
    ice,
    ice,
    0xd0e5ff,
    snow,
    snow,
    snow,
    0xd0e5ff,
    ice,
    ice,
    dye,
    snow,
    ice,
    ice,
    snowTint,
  ];
  let last;
  for (let i = 0; i <= steps; i++) {
    const d = (i * line.length) / steps,
      center = line.at(d);
    const fade = T.MathUtils.smoothstep(Math.min(d, line.length - d), 0, 18);
    const span = Math.min(12, d, line.length - d);
    const a = line.at(d - span),
      b = line.at(d + span);
    const x = (a.x + 2 * center.x + b.x) / 4,
      z = (a.z + 2 * center.z + b.z) / 4;
    const norm = Math.hypot(b.x - a.x, b.z - a.z);
    const cross = profile.map(([w, h]) => {
      const u = x + w * (norm ? (b.z - a.z) / norm : center.dz),
        v = z - w * (norm ? (b.x - a.x) / norm : center.dx);
      return [u, height(u, v) + (h + 0.3) * fade - 0.3, v];
    });
    if (last) join(last, cross, paint);
    last = cross;
  }
  return finish();
}

/**
 * Build once per mount. World disposal owns every mesh, buffer and material.
 * `casters` gets models that only cast shadows. They show what is open and not
 * what is near, so that no shadow depends on the view.
 */
export function parks(
  scene,
  { trails, lifts, ops },
  height,
  { casters, relight } = {},
) {
  const runs = trails.filter((t) => t.park && !t.area && !t.retired);
  if (!runs.length) return () => {};
  const material = () =>
    new T.MeshLambertMaterial({
      transparent: true,
      forceSinglePass: true,
      vertexColors: true,
      side: T.DoubleSide,
    });
  const towers = lifts.flatMap((l) => l.path);
  const pipes = [],
    batches = new Map();
  for (const run of runs) {
    const line = course(run.path, height);
    if (!line) continue;
    if (run.halfpipe) {
      const mesh = new T.Mesh(trough(line, height), material());
      mesh.geometry.computeBoundingSphere();
      mesh.visible = false;
      scene.add(mesh);
      pipes.push({ mesh, run });
      continue;
    }
    const n = Math.min(20, Math.floor(line.length / 46));
    for (let i = 0; i < n; i++) {
      const kind = ["jump", "rail", "box"][i % 3];
      // Keep the model inside its stretch of trail and clear of lift supports.
      const middle = ((i + 0.5) * line.length) / n;
      const clearance = kind === "jump" ? 18 : 10;
      const spot = [0, -8, 8]
        .map((d) => line.at(middle + d))
        .find(
          ({ x, z }) =>
            !towers.some(([a, b]) => Math.hypot(x - a, z - b) < clearance),
        );
      if (!spot) continue;
      const { x, z, dx, dz } = spot;
      if (!batches.has(kind)) batches.set(kind, { items: [] });
      const slope = (u, v) =>
        (height(x + u * 4, z + v * 4) - height(x - u * 4, z - v * 4)) / 8;
      const center = new T.Vector3(x, height(x, z) + 0.15, z);
      const transform = new T.Matrix4()
        .makeBasis(
          new T.Vector3(dz, slope(dz, -dx), -dx),
          new T.Vector3(0, 1, 0),
          new T.Vector3(dx, slope(dx, dz), dz),
        )
        .setPosition(center);
      batches.get(kind).items.push({ run, center, transform });
    }
  }
  for (const [kind, batch] of batches) {
    const mesh = new T.InstancedMesh(
      obstacle(kind),
      material(),
      batch.items.length,
    );
    mesh.frustumCulled = mesh.visible = false;
    scene.add(mesh);
    if (kind === "jump") mesh.name = "takeoff";
    batch.mesh = mesh;
    batch.placed = [];
  }
  const shrink = new T.Matrix4(),
    size = new T.Vector3(),
    shadows = new Map();
  if (casters) {
    for (const { mesh, run } of pipes)
      shadows.set(
        run,
        caster(mesh.geometry, [new T.Matrix4()], "halfpipe shadow"),
      );
    for (const [kind, { mesh, items }] of batches)
      shadows.set(
        kind,
        caster(
          mesh.geometry,
          items.map((item) => item.transform),
          kind + " shadows",
        ),
      );
    for (const mesh of shadows.values()) {
      mesh.count = 0;
      mesh.visible = false;
      casters.add(mesh);
    }
  }
  let version, day, pinned;
  const open = new Map();
  /** Whether a feature is there: reported, and not where a pin has a real one. */
  function stands(kind, run, center, pins) {
    const counts = open.get(run);
    return (
      !!counts &&
      counts.total !== 0 &&
      (kind === "jump" ? counts.jumps !== 0 : counts.jibs !== 0) &&
      (kind !== "rail" || counts.rails !== 0) &&
      !pins.some(
        ({ x, z }) => (center.x - x) ** 2 + (center.z - z) ** 2 < 18 ** 2,
      )
    );
  }
  /** Cast shade for what is there. Returns whether any changed. */
  function shaded(pins) {
    let changed = false;
    for (const [key, mesh] of shadows) {
      const batch = batches.get(key),
        shown = batch
          ? batch.items.filter(({ run, center }) =>
              stands(key, run, center, pins),
            )
          : null,
        now = shown?.map(({ transform }) => transform) ?? [],
        count = batch ? now.length : +open.has(key);
      if (
        count === mesh.count &&
        now.every((transform, i) => mesh.userData.cast?.[i] === transform)
      )
        continue;
      now.forEach((transform, i) => mesh.setMatrixAt(i, transform));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.userData.cast = now;
      mesh.count = count;
      mesh.visible = count > 0;
      changed = true;
    }
    return changed;
  }
  return (eye, range, previous, pins = []) => {
    if (version !== ops.version || day !== previous) {
      version = ops.version;
      day = previous;
      open.clear();
      for (const f of runs) {
        if (ops.live && ops.reported(f, previous) && !ops.closed(f, previous))
          open.set(f, ops.parkCounts(f, previous) ?? {});
      }
      pinned = null;
    }
    if (casters && pinned !== pins) {
      pinned = pins;
      if (shaded(pins)) relight();
    }
    const fade = 1 - T.MathUtils.smoothstep(range, 640, 1100);
    const near = fade > 0 && open.size > 0;
    const proximity = (d) => 1 - T.MathUtils.smoothstep(d, 760, 1220);
    for (const { mesh, run } of pipes) {
      mesh.material.opacity =
        fade * proximity(mesh.geometry.boundingSphere.distanceToPoint(eye));
      mesh.visible = near && open.has(run) && mesh.material.opacity > 0;
    }
    for (const [kind, { mesh, items, placed }] of batches) {
      mesh.material.opacity = fade;
      let count = 0,
        changed = false;
      if (near)
        for (const { run, center, transform } of items) {
          const scale = proximity(center.distanceTo(eye));
          if (!scale || !stands(kind, run, center, pins)) continue;

          if (scale < 1 || placed[count] !== transform) {
            mesh.setMatrixAt(
              count,
              scale === 1
                ? transform
                : shrink.copy(transform).scale(size.setScalar(scale)),
            );
            placed[count] = scale === 1 ? transform : null;
            changed = true;
          }
          count++;
        }
      mesh.count = count;
      mesh.visible = mesh.count > 0;
      if (changed) upload(mesh);
    }
  };
}
