import { course } from "./navigation.js";
import * as T from "three";
import { compact } from "./compact.js";
import { upload } from "./instances.js";

// A faceted snow surface with ice-blue dye at the lip. Coordinates are meters.
const snow = 0xf5fbff,
  ice = 0xabc8e4,
  dye = 0x2683bb,
  steel = 0x243553,
  orange = 0xf46735;
function model() {
  const positions = [],
    colors = [],
    tint = new T.Color();
  function quad(a, b, c, d, color) {
    tint.setHex(color);
    for (const point of [a, b, c, a, c, d]) {
      positions.push(...point);
      colors.push(tint.r, tint.g, tint.b);
    }
  }
  // Join neighboring cross sections. Each color belongs to one strip.
  function join(a, b, paint) {
    for (let i = 0; i < paint.length; i++)
      quad(a[i], b[i], b[i + 1], a[i + 1], paint[i]);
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
    join(...ends, [color, lid, color]);
    quad(...ends[0], color);
    quad(...ends[1].reverse(), color);
  }
  function finish() {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
    g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    g.computeVertexNormals();
    return compact(g);
  }
  return { join, block, finish };
}

// Local +Z points down the run. The takeoff and landing have separate profiles.
function obstacle(kind) {
  const { join, block, finish } = model();
  if (kind === "jump") {
    let last;
    for (const [z, h, w, color] of [
      [-13, 0, 5, snow],
      [-6, 1, 4, snow],
      [-2, 2.5, 4, snow],
      [0, 3.9, 4, snow],
      [0.45, 4, 4, dye],
      [1, 2.1, 4, ice],
      [6, 2.1, 5, snow],
      [6.5, 2.1, 5, dye],
      [14, 0, 6, snow],
    ]) {
      const section = [
        [-w - 1, -1, z],
        [-w, h, z],
        [w, h, z],
        [w + 1, -1, z],
      ];
      if (last) join(last, section, [ice, color, ice]);
      last = section;
    }
    for (const x of [-4, 4]) {
      block(x, 0, 0.17, 0.17, 3, 5.4, steel);
      block(x, 0, 0.2, 0.2, 4.65, 5.45, orange);
      block(x * 1.2, 0, 1.6, 0.09, 4.55, 5.4, orange);
    }
  } else if (kind === "box") {
    block(0, 0, 2.3, 10, -0.8, 1.25, steel);
    block(0, 0, 2.35, 10, 0.45, 1.15, orange);
    block(0, 0, 2.4, 10, 1.25, 1.45, steel, snow);
    for (const x of [-1.14, 1.14]) block(x, 0, 0.14, 10, 1.4, 1.5, dye);
  } else {
    for (const z of [-4, 0, 4]) block(0, z, 0.32, 0.38, -0.7, 1.5, steel);
    block(0, 0, 0.46, 11, 1.4, 1.88, orange, 0xffac46);
  }
  return finish();
}

// Follow the mapped centerline through bends. Drape the cross sections over
// the rendered triangles so the deck meets the hill even on a side slope.
function trough(line, height) {
  const { join, finish } = model(),
    steps = Math.min(256, Math.ceil(line.length / 4));
  const profile = [
    [-15, -1],
    [-11, 5.5],
    [-10, 5.5],
    [-9.55, 5.5],
    [-9, 3.1],
    [-8, 1.55],
    [-6.5, 0.65],
    [-4, 0.28],
    [4, 0.28],
    [6.5, 0.65],
    [8, 1.55],
    [9, 3.1],
    [9.55, 5.5],
    [10, 5.5],
    [11, 5.5],
    [15, -1],
  ];
  const paint = [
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
  ];
  let last;
  for (let i = 0; i <= steps; i++) {
    const d = (i * line.length) / steps,
      { x, z, dx, dz } = line.at(d);
    const fade = Math.min(1, d / 12, (line.length - d) / 12);
    const cross = profile.map(([w, h]) => {
      const a = x + w * dz,
        b = z - w * dx;
      return [a, height(a, b) + (h + 0.3) * fade - 0.3, b];
    });
    if (last) join(last, cross, paint);
    last = cross;
  }
  return finish();
}

/** Build once per mount. World disposal owns every mesh, buffer and material. */
export function parks(scene, { trails, lifts, ops }, height) {
  const runs = trails.filter((t) => t.park && !t.area && !t.retired);
  if (!runs.length) return () => {};
  const material = new T.MeshLambertMaterial({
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
      const mesh = new T.Mesh(trough(line, height), material);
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
      material,
      batch.items.length,
    );
    mesh.frustumCulled = mesh.visible = false;
    scene.add(mesh);
    batch.mesh = mesh;
    batch.placed = [];
  }
  let version, day;
  const open = new Map();
  return (eye, range, previous, pins = []) => {
    if (version !== ops.version || day !== previous) {
      version = ops.version;
      day = previous;
      open.clear();
      for (const f of runs) {
        if (ops.live && ops.reported(f, previous) && !ops.closed(f, previous))
          open.set(f, ops.parkCounts(f, previous) ?? {});
      }
    }
    const near = range < 850 && open.size > 0;

    for (const { mesh, run } of pipes)
      mesh.visible =
        near &&
        open.has(run) &&
        mesh.geometry.boundingSphere.distanceToPoint(eye) < 1050;
    for (const [kind, { mesh, items, placed }] of batches) {
      let count = 0,
        changed = false;
      if (near)
        for (const { run, center, transform } of items) {
          const counts = open.get(run);
          if (
            !counts ||
            counts.total === 0 ||
            (kind === "jump" ? counts.jumps === 0 : counts.jibs === 0) ||
            (kind === "rail" && counts.rails === 0)
          )
            continue;
          if (
            center.distanceToSquared(eye) >= 1050 ** 2 ||
            pins.some(
              ({ x, z }) => (center.x - x) ** 2 + (center.z - z) ** 2 < 18 ** 2,
            )
          )
            continue;

          if (placed[count] !== transform) {
            mesh.setMatrixAt(count, transform);
            placed[count] = transform;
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
