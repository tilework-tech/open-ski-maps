import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { compact } from "./compact.js";

export function structures(scene, pack) {
  const { height, radius } = pack;
  const labels = [...pack.lodges, ...pack.places];
  const lodges = new T.Group(),
    shells = [],
    windows = [];
  scene.add(lodges);
  const white = new T.MeshLambertMaterial({ color: 0xffecd2 }),
    wall = new T.MeshLambertMaterial({ color: 0x935548 }),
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
  function pane(x, y, z, w, h, d, yaw) {
    windows.push(
      new T.Matrix4()
        .makeRotationY(yaw)
        .scale(new T.Vector3(w, h, d))
        .setPosition(x, y, z),
    );
  }
  for (const { path: p, height_m: high = 12 } of pack.buildings) {
    const shape = new T.Shape(p.map(([x, z]) => new T.Vector2(x, -z)));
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
        (l) => l.kind !== "peak" && Math.hypot(l.x - x, l.z - z) < 115,
      )
    )
      continue;
    for (let i = 1; i < p.length; i++) {
      const [x, z] = p[i - 1],
        u = p[i][0] - x,
        v = p[i][1] - z,
        n = Math.floor(Math.hypot(u, v) / 6);
      for (let j = 0; j < n; j++)
        pane(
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
    windows.forEach((m, i) => glass.setMatrixAt(i, m));
    glass.computeBoundingSphere();
    lodges.add(buildings, glass);
  }
  return (state) => {
    lodges.visible = state.layers.places;
    const night = state.style === 3;
    bulbsMesh.visible = night;
    lamp.color.setRGB(5, 1.6, 0.2);
    glow.color.setRGB(
      ...(night
        ? [11, 3.7, 0.44]
        : state.style === 1
          ? [0.09, 0.2, 0.28]
          : [6, 2.5, 0.42]),
    );
  };
}
