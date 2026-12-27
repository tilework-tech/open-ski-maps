import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { height, osm, labels } from "./data";
export function structures(scene) {
  const lodges = new T.Group(),
    shells = [],
    windows = [];
  scene.add(lodges);
  const white = new T.MeshLambertMaterial({ color: 0xffecd2 }),
    wall = new T.MeshLambertMaterial({ color: 0x935548 }),
    glow = new T.MeshBasicMaterial();
  const lamp = new T.MeshBasicMaterial();
  const bulbs = [];
  for (const { p } of osm.roads)
    for (let i = 1; i < p.length; i++) {
      const [x, z] = p[i - 1],
        dx = p[i][0] - x,
        dz = p[i][1] - z,
        d = Math.hypot(dx, dz);
      for (let t = 0; t < d; t += 58) {
        const a = x + (dx * t) / d,
          b = z + (dz * t) / d;
        if (Math.max(Math.abs(a), Math.abs(b)) < 5980)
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
  function box(parent, mat, x, y, z, w, h, d, yaw) {
    windows.push(
      new T.Matrix4()
        .makeRotationY(yaw)
        .scale(new T.Vector3(w, h, d))
        .setPosition(x, y, z),
    );
  }
  for (const { p, name } of osm.buildings) {
    const shape = new T.Shape(p.map(([x, z]) => new T.Vector2(x, -z)));
    const high = name.includes("Lodge") ? 22 : 12;
    const x = p.reduce((s, a) => s + a[0], 0) / p.length,
      z = p.reduce((s, a) => s + a[1], 0) / p.length,
      y = height(x, z) + high;
    const geo = new T.ExtrudeGeometry(shape, {
      depth: high + 12,
      bevelEnabled: false,
    });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, y - high - 12, 0);
    shells.push(geo);
    if (
      !labels.some(
        (l) => (l.base ?? !l.peak) && Math.hypot(l.x - x, l.z - z) < 115,
      )
    )
      continue;
    for (let i = 1; i < p.length; i++) {
      const [x, z] = p[i - 1],
        u = p[i][0] - x,
        v = p[i][1] - z,
        n = Math.floor(Math.hypot(u, v) / 6);
      for (let j = 0; j < n; j++)
        box(
          lodges,
          glow,
          x + (u * (j + 0.5)) / n,
          y - 6,
          z + (v * (j + 0.5)) / n,
          3.8,
          5,
          1.6,
          -Math.atan2(v, u),
        );
    }
  }
  if (!shells.length)
    return (state) => {
      bulbsMesh.visible = state.style === 3;
    };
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
    merged,
    new T.MeshLambertMaterial({ vertexColors: true }),
  );
  buildings.castShadow = true;
  const glass = new T.InstancedMesh(new T.BoxGeometry(), glow, windows.length);
  windows.forEach((m, i) => glass.setMatrixAt(i, m));
  glass.computeBoundingSphere();
  lodges.add(buildings, glass);
  return (state) => {
    lodges.visible = state.layers[4];
    const night = state.style === 3;
    bulbsMesh.visible = night;
    lamp.color.setRGB(5, 1.6, 0.2);
    glow.color.setRGB(
      ...(night
        ? [11, 3.7, 0.44]
        : [1, 4, 5, 6, 7].includes(state.style)
          ? [0.09, 0.2, 0.28]
          : [6, 2.5, 0.42]),
    );
  };
}
