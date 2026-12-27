// Astra Lift Kit v1. The map freezes moving bar and hood pivots in their riding pose.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { batch } from "./parts.js";
import { tower, terminal, lattice, vintageStation } from "./line.js";
import { tram, tramStation } from "./tram.js";
import { chair, singleChair, hoodPaint } from "./chair.js";
import { gondola } from "./gondola.js";

const assets = new Map();
// One vertex-colored material per model keeps both draw calls and night illumination bounded.
function flatten(model) {
  const meshes = batch(model, []).children;
  const parts = meshes.map(({ geometry, material }) => {
    const color = material.color.clone();
    if (material.transparent) color.multiplyScalar(1.4);
    const n = geometry.attributes.position.count;
    const shades = new T.BufferAttribute(new Float32Array(n * 3), 3);
    for (let j = 0; j < n; j++) shades.setXYZ(j, color.r, color.g, color.b);
    return geometry.setAttribute("color", shades);
  });
  return mergeGeometries(parts);
}

function proxy(kind) {
  const g = new T.Group();
  const iron = 0x242539,
    silver = 0x7c8998,
    snow = 0xe9f6ff;
  function part(color, x, y, z, w, h, d, geo = new T.BoxGeometry()) {
    const mesh = new T.Mesh(geo, new T.MeshBasicMaterial({ color }));
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    g.add(mesh);
  }
  if (kind.startsWith("terminal")) {
    const id = Number(kind.at(-1));
    part(iron, -2.5, 0.95, 0, 17, 1.25, 10.6);
    const roof = new T.CylinderGeometry(
      1,
      1,
      1,
      8,
      1,
      false,
      0,
      Math.PI,
    ).rotateZ(Math.PI / 2);
    part(
      id === 1 ? 0xff8118 : id === 0 ? 0x374760 : silver,
      -2.5,
      1.56,
      0,
      17,
      id === 1 ? 2.83 : 2.3,
      5.3,
      roof,
    );
    part(snow, -2.55, -4.55, 0, 16.8, 0.45, 11.14);
    for (const x of [-8.5, 2.5]) part(iron, x, -8, 0, 1.65, 16, 1.65);
  } else if (kind === "tower") {
    part(iron, 0, -4, 0, 0.88, 8, 0.88);
    part(silver, 0, -0.4, 0, 0.74, 0.52, 6.35);
    for (const s of [-1, 1]) part(iron, 0, -0.27, s * 3, 4.5, 0.59, 0.48);
  } else if (["platter", "tbar", "jbar"].includes(kind)) {
    part(iron, 0, -2, 0, 0.23, 4, 0.23);
    if (kind === "tbar") part(0xe8572b, 0, -4, 0, 0.23, 0.24, 2.3);
    else if (kind === "jbar") part(0xe8572b, 0, -4, 0.52, 0.23, 0.24, 1.22);
    else part(0xd22b34, 0, -4, 0, 1, 0.15, 1);
  } else if (kind === "gondola") {
    part(iron, 0, -0.65, 0, 0.29, 1.4, 0.29);
    part(iron, 0, -3.13, 0, 2.31, 1.12, 2.09);
    part(0x3574a1, 0, -2.08, 0, 2.25, 1.07, 2.03);
    part(silver, 0, -1.4, 0, 2.25, 0.36, 2.03);
    part(snow, 0, -2.7, 0, 2.35, 0.15, 2.13);
  } else {
    const tint = kind.slice(0, -1),
      width = Number(kind.at(-1)) * 0.545 + 0.25;
    part(iron, 0, -0.58, 0, 0.19, 1.16, 0.19);
    part(silver, 0, -1.12, 0, 0.17, 0.18, width);
    for (const s of [-1, 1])
      part(iron, -0.12, -2, s * (width - 0.15) * 0.5, 0.17, 1.72, 0.17);
    const upholstery = tint === "smoke" ? 0x1883ea : iron;
    part(upholstery, 0, -2.72, 0, 0.9, 0.3, width);
    part(upholstery, -0.31, -2.31, 0, 0.32, 0.86, width);
    if (hoodPaint[tint])
      part(
        hoodPaint[tint],
        0.04,
        -2.14,
        0,
        0.85,
        0.89,
        width,
        new T.CylinderGeometry(1, 1, 1, 8).rotateX(Math.PI / 2),
      );
  }
  return g;
}
export function geometry(kind, close) {
  const key = kind + close;
  if (!assets.has(key)) {
    let model;
    if (kind === "chair1") model = singleChair(close);
    else if (kind === "lattice") model = lattice(close);
    else if (["vault", "truss", "unload"].includes(kind))
      model = vintageStation(kind, close);
    else if (kind === "tram") model = tram(close);
    else if (kind === "tramStation") model = tramStation(close);
    else if (!close || ["tbar", "platter", "jbar"].includes(kind))
      model = proxy(kind);
    else if (kind === "gondola") model = gondola();
    else if (hoodPaint[kind.slice(0, -1)])
      model = chair(+kind.at(-1), true, kind.slice(0, -1));
    else if (kind === "tower") model = tower(2);
    else if (kind.startsWith("terminal")) model = terminal(Number(kind.at(-1)));
    else model = chair(Number(kind.at(-1)), false);
    assets.set(key, flatten(model));
  }
  return assets.get(key);
}
