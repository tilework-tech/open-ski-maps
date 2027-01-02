import * as T from "three";
import assert from "node:assert/strict";
import { slugs, load } from "../test/packs.mjs";
import { structures as before } from "../../base/engine/structures.js";
import { structures as after } from "../engine/structures.js";
const run = (fn, pack) => {
  const scene = new T.Scene(),
    update = fn(scene, pack);
  for (const style of [0, 1, 3])
    update({ style, sky: {}, layers: { places: true } });
  update({
    style: 3,
    sky: { diffuse: true },
    layers: { places: true, weather: false },
  });
  const seen = new Set();
  let windows = 0,
    meshes = 0,
    tris = 0;
  scene.traverse((o) => {
    if (!o.isMesh) return;
    meshes++;
    const g = o.geometry;
    g.computeBoundingSphere();
    assert.ok(Number.isFinite(g.boundingSphere.radius));
    for (const a of [
      g.index,
      ...Object.values(g.attributes),
      o.instanceColor,
      o.instanceMatrix,
    ])
      if (a) seen.add(a.array.buffer);
    tris += (Math.min(g.index.count, g.drawRange.count) * (o.count ?? 1)) / 3;
    if (o.isInstancedMesh) windows += o.count;
  });
  return {
    windows,
    meshes,
    tris,
    bytes: [...seen].reduce((n, b) => n + b.byteLength, 0),
  };
};
let maps = 0,
  buildings = 0,
  panes = 0,
  savings = 0;
for (const slug of slugs) {
  const pack = load(slug);
  const a = run(before, pack),
    b = run(after, pack);
  assert.deepEqual(b, { ...a, bytes: a.bytes - 12 * a.windows }, slug);
  buildings += pack.buildings.length;
  maps++;
  panes += b.windows;
  savings += a.bytes - b.bytes;
  if (maps % 50 === 0) console.log(maps);
}
console.log({ maps, buildings, panes, savings });
