import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const paint = (color) => new MeshStandardMaterial({ color });
const red = paint(0xef3e29),
  snow = paint(0xfaf3d6),
  dark = paint(0x152532),
  glass = paint(0x366484),
  alloy = paint(0x95acbf),
  light = paint(0xffba48);

function box(group, paint, x, y, z, w, h, d, r = 0) {
  const geo = r
    ? new RoundedBoxGeometry(w, h, d, 1, r)
    : new BoxGeometry(w, h, d);
  const mesh = new Mesh(geo, paint);
  mesh.position.set(x, y, z);
  group.add(mesh);
  return mesh;
}

// Local origin sits on the track rope. Cabins remain level on both journeys.
export function tram(detail) {
  const g = new Group();
  const radius = detail ? 0.14 : 0;
  box(g, dark, 0, 0, 0, 3.6, 0.23, 0.38);
  for (const s of [-1, 1])
    box(g, alloy, s * 0.62, -0.81, 0, 0.17, 1.94, 0.22).rotation.z = s * 0.59;
  box(g, snow, 0, -1.64, 0, 6.55, 0.31, 3.16, radius);
  box(g, glass, 0, -2.48, 0, 6.38, 1.43, 3.03, radius);
  box(g, snow, 0, -3.24, 0, 6.47, 0.17, 3.12, radius);
  box(g, red, 0, -3.72, 0, 6.48, 0.86, 3.13, radius);
  box(g, dark, 0, -4.17, 0, 6.18, 0.12, 2.98);
  if (!detail) return g;
  for (const s of [-1, 1]) {
    for (const x of [-3, -2, -0.86, 0, 0.86, 2, 3]) {
      box(g, dark, x, -2.48, s * 1.52, 0.086, 1.45, 0.055);
      box(g, alloy, x + 0.02, -2.48, s * 1.553, 0.026, 1.39, 0.014);
    }
    for (const x of [-0.86, 0, 0.86])
      box(g, dark, x, -3.62, s * 1.567, 0.036, 0.96, 0.035);
    box(g, snow, 0, -3.98, s * 1.567, 6.1, 0.063, 0.022);
    box(g, dark, s * 3.19, -2.48, 0, 0.045, 1.45, 0.081);
    for (const z of [-1.18, 1.18]) {
      box(g, light, 3.23 * s, -3.57, z, 0.072, 0.157, 0.244, 0.03);
      box(g, dark, 3.19 * s, -2.49, z, 0.04, 1.4, 0.085);
    }
    for (const x of [0.67, 1.11, 1.55]) {
      const wheel = new Mesh(
        new CylinderGeometry(0.177, 0.177, 0.25, 12),
        alloy,
      );
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(s * x, 0.179, 0);
      g.add(wheel);
    }
  }
  return g;
}

// Two open berths. There is no return bullwheel for these cabins to orbit.
export function tramStation(detail) {
  const g = new Group();
  box(g, dark, 0, 1, 0, 11, 0.86, 11);
  box(g, snow, 0, 1.54, 0, 11.15, 0.27, 11.15);
  box(g, red, 0, 0.61, 0, 11.05, 0.24, 11.05);
  box(g, alloy, 0, -4.5, 0, 11, 0.5, 11);
  for (const s of [-1, 1]) {
    for (const x of [-4, 4]) box(g, dark, x, -6, 5 * s, 0.56, 14, 0.56);
    if (detail) {
      box(g, light, 0, -4.24, 4.69 * s, 11, 0.02, 0.134);
      for (const x of [-3, -2, -1, 0, 1, 2, 3])
        box(g, alloy, x, -1.83, 5 * s, 0.077, 4.95, 0.16);
      box(g, glass, 0, -1.83, 5 * s, 8, 4.85, 0.13);
    }
  }
  return g;
}
