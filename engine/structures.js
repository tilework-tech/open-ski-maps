import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { compact } from "./compact.js";

// Fold each roof along the longest wall's direction. Split every crossing
// triangle (including the end walls) so even concave outlines stay watertight.
function pitch(p, y, bottom) {
  let longest = 0,
    front = 0,
    nx = 0,
    nz = 0;
  for (let i = 1; i < p.length; i++) {
    const u = p[i][0] - p[i - 1][0],
      v = p[i][1] - p[i - 1][1],
      d = Math.hypot(u, v);
    if (d > longest) {
      longest = d;
      front = i;
      nx = -v / d;
      nz = u / d;
    }
  }
  const cross = p.map(([x, z]) => x * nx + z * nz),
    lo = Math.min(...cross),
    hi = Math.max(...cross),
    mid = (hi + lo) / 2;
  const rise = Math.min(9, (hi - lo) * 0.25);
  const outline = p.map(([x, z]) => new T.Vector2(x, -z));
  const faces = T.ShapeUtils.triangulateShape(outline, []);
  const roof = outline.map(({ x, y: v }) => {
    const d = x * nx - v * nz - mid;
    return {
      x,
      z: -v,
      d,
      y: y + (rise ? rise * (1 - (2 * Math.abs(d)) / (hi - lo)) : 0),
    };
  });
  const out = [];
  function ridge(a, b) {
    const t = a.d / (a.d - b.d);
    return { x: a.x + t * (b.x - a.x), y: y + rise, z: a.z + t * (b.z - a.z) };
  }
  const vertex = (v) => out.push(v.x, v.y, v.z);
  for (const indices of faces) {
    const tri = indices.map((i) => roof[i]);
    if (tri.every((v) => v.d >= 0) || tri.every((v) => v.d <= 0)) {
      tri.forEach(vertex);
      continue;
    }
    for (const sign of [-1, 1]) {
      const face = [];
      tri.forEach((a, j) => {
        const b = tri[(j + 1) % 3];
        if (a.d * sign >= 0) face.push(a);
        if (a.d * b.d < 0) face.push(ridge(a, b));
      });
      for (let j = 2; j < face.length; j++)
        [face[0], face[j - 1], face[j]].forEach(vertex);
    }
  }
  const cap = out.length / 3;
  // No underground floor. Only walls that cross the ridge need a gable.
  if (T.ShapeUtils.isClockWise(outline)) roof.reverse();
  roof.forEach((a, i) => {
    const b = roof[(i + 1) % roof.length];
    out.push(a.x, bottom, a.z, b.x, bottom, b.z);
    vertex(b);
    out.push(a.x, bottom, a.z);
    vertex(b);
    vertex(a);
    if (a.d * b.d < 0) {
      vertex(a);
      vertex(b);
      vertex(ridge(a, b));
    }
  });
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(out, 3));
  geo.addGroup(0, cap, 0);
  geo.addGroup(cap, out.length / 3 - cap, 1);
  geo.computeVertexNormals();
  return { geo, front };
}

/** Buildings and street lamps. `solid` holds what makes up the buildings. */
export function structures(scene, pack) {
  const { height, radius } = pack;
  const labels = [...pack.lodges, ...pack.places];
  const lodges = new T.Group(),
    shells = [],
    windows = [],
    trim = [];
  scene.add(lodges);
  const white = new T.MeshLambertMaterial({ color: 0xe3eff8 }),
    wall = new T.MeshLambertMaterial({ color: 0x874935 }),
    glow = new T.MeshBasicMaterial();
  const lamp = new T.MeshBasicMaterial();
  const bulbs = [];
  for (const { path: p } of pack.roads)
    for (let i = 1; i < p.length; i++) {
      const [x, z] = p[i - 1],
        dx = p[i][0] - x,
        dz = p[i][1] - z,
        d = Math.hypot(dx, dz);
      for (let t = 0; t < d; t += 58) {
        const a = x + (dx * t) / d,
          b = z + (dz * t) / d;
        if (Math.max(Math.abs(a), Math.abs(b)) < radius - 20)
          bulbs.push(
            new T.Matrix4()
              .makeScale(5, 5, 5)
              .setPosition(a, height(a, b) + 6, b),
          );
      }
    }
  const bulbsMesh = new T.InstancedMesh(
    new T.BoxGeometry(),
    lamp,
    bulbs.length,
  );
  bulbs.forEach((m, i) => bulbsMesh.setMatrixAt(i, m));
  bulbsMesh.computeBoundingSphere();
  scene.add(bulbsMesh);
  function pane(x, y, z, w, h, d, yaw, color) {
    const matrix = new T.Matrix4()
      .makeRotationY(yaw)
      .scale(new T.Vector3(w, h, d))
      .setPosition(x, y, z);
    if (color) trim.push({ matrix, color });
    else windows.push(matrix);
  }
  for (const { path: p, height_m: high = 12 } of pack.buildings) {
    const x = p.reduce((s, a) => s + a[0], 0) / p.length,
      z = p.reduce((s, a) => s + a[1], 0) / p.length,
      y = height(x, z) + high;
    const { geo, front } = pitch(p, y, y - high - 12);
    shells.push(geo);
    if (
      !labels.some(
        (l) => l.kind !== "peak" && Math.hypot(l.x - x, l.z - z) < 115,
      )
    )
      continue;
    for (let i = 1; i < p.length; i++) {
      const [x, z] = p[i - 1],
        u = p[i][0] - x,
        v = p[i][1] - z,
        n = Math.floor(Math.hypot(u, v) / 6);
      const yaw = -Math.atan2(v, u),
        width = Math.hypot(u, v),
        timber = 0x452931;
      if (width < 2) continue;
      const bay = (t, dy, w, h, d, color) =>
        pane(x + u * t, y + dy, z + v * t, w, h, d, yaw, color);
      bay(0.5, -high + 1, width, 4, 1.55, 0x665f60);
      bay(0.5, -0.5, width + 1, 1, 1.9, timber);
      for (let j = 0; j < n; j++) {
        const t = (j + 0.5) / n;
        bay(t, -5.1, 4.65, 5.65, 1.48, timber);
        bay(t, -5.1, 3.94, 4.96, 1.7);
        bay(t, -5.1, 0.25, 5, 1.9, timber);
      }
      if (i === front && width >= 10) {
        bay(0.5, -high + 3.4, 4.8, 6.8, 2, timber);
        bay(0.5, -high + 3.2, 3.6, 5.7, 2.2);
        bay(0.5, -high + 0.15, Math.min(width, 21), 1.1, 10, 0x765144);
        bay(0.5, -high + 7.2, 9, 1.1, 9, 0xe5f0ff);
        for (const side of [-1, 1])
          for (const depth of [-3.6, 3.6])
            pane(
              x + u / 2 + (side * 3.6 * u - depth * v) / width,
              y - high + 3.6,
              z + v / 2 + (side * 3.6 * v + depth * u) / width,
              0.53,
              7,
              0.53,
              yaw,
              timber,
            );
      }
    }
  }
  if (shells.length) addBuildings();
  function addBuildings() {
    const merged = mergeGeometries(shells);
    const colors = new Float32Array(merged.attributes.position.count * 3);
    let offset = 0;
    for (const geo of shells) {
      for (const g of geo.groups)
        for (let i = g.start; i < g.start + g.count; i++)
          (g.materialIndex ? wall : white).color.toArray(
            colors,
            (i + offset) * 3,
          );
      offset += geo.attributes.position.count;
      geo.dispose();
    }
    merged.setAttribute("color", new T.BufferAttribute(colors, 3));
    const buildings = new T.Mesh(
      compact(merged),
      new T.MeshLambertMaterial({ vertexColors: true }),
    );
    buildings.castShadow = true;
    const glass = new T.InstancedMesh(
      new T.BoxGeometry(),
      glow,
      windows.length,
    );
    windows.forEach((m, i) => {
      glass.setMatrixAt(i, m);
      glass.setColorAt(
        i,
        new T.Color().setScalar(i % 7 === 0 ? 0.16 : i % 3 === 0 ? 0.52 : 1),
      );
    });
    glass.computeBoundingSphere();
    const beams = new T.InstancedMesh(
      new T.BoxGeometry(),
      new T.MeshLambertMaterial(),
      trim.length,
    );
    trim.forEach(({ matrix, color }, i) => {
      beams.setMatrixAt(i, matrix);
      beams.setColorAt(i, new T.Color(color));
    });
    beams.castShadow = true;
    lodges.add(buildings, glass, beams);
    // The scene update closure outlives the scratch meshes and matrices.
    shells.length = windows.length = trim.length = 0;
  }
  function update(state) {
    lodges.visible = state.layers.places;
    const night = state.style === 3;
    bulbsMesh.visible = night;
    lamp.color.setRGB(5, 1.6, 0.2);
    glow.color.setRGB(
      ...(night
        ? [7.2, 2.35, 0.35]
        : state.style === 1
          ? [0.09, 0.2, 0.28]
          : [4.8, 1.78, 0.31]),
    );
  }
  return { solid: lodges, update };
}
