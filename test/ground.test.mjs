import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { groundTiles } from "../engine/ground.js";
import { BUMP, STEPS, prepareTerrain } from "../engine/prepare.js";
import { corners, leaning } from "./fixtures/ground.mjs";
import { folder } from "./packs.mjs";
import { readPack } from "../pipeline/lib/files.mjs";
import { resort } from "./fixtures/resort.mjs";

test("the bounds of a tile hold all of it, and not the far side of the map", () => {
  const { near } = prepareTerrain(resort())(new Uint8Array(1)).land,
    tiles = near.tiles.map((tile) => ({
      sphere: groundTiles([tile])[0].boundingSphere,
      points: [...corners({ ...near, tiles: [tile] })]
        .flat()
        .map(([x, y, z]) => new T.Vector3(x, y, z)),
    }));
  assert.ok(tiles.length > 1);
  for (const { sphere, points } of tiles)
    for (const p of points)
      assert.ok(sphere.center.distanceTo(p) <= sphere.radius + 1e-3);
  // The sphere of the first tile ends before the opposite corner of the map.
  const { center, radius } = tiles[0].sphere,
    reach = Math.max(...tiles.at(-1).points.map((p) => center.distanceTo(p)));
  assert.ok(radius < reach / 2);
});

test("a view over the central slopes can skip the outer valley without dropping any ground", () => {
  const raw = readPack(folder("killington"));
  const { land } = prepareTerrain(raw)(new Uint8Array(1));
  const camera = new T.PerspectiveCamera(36, 1.6, 4, 34000);
  camera.position.set(2370, 1700, -3260);
  camera.lookAt(0, 500, 0);
  camera.updateMatrixWorld();
  const frustum = new T.Frustum().setFromProjectionMatrix(
    new T.Matrix4().multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    ),
  );
  let drawn = 0,
    total = 0;
  for (const g of groundTiles(land.near.tiles)) {
    const triangles = g.index.count / 3;
    total += triangles;
    if (frustum.intersectsSphere(g.boundingSphere)) drawn += triangles;
  }
  // An even mesh of 20 m cells would have 720,000.
  assert.ok(total < 400000, total + " triangles in all");
  assert.ok(drawn > 0 && drawn / total < 0.7, drawn + " triangles in view");
});

test("the relief turns the normals of the mesh into those of the whole elevation grid", () => {
  // Low waves of 50 and 71 m, one of them aslant, which large triangles leave out.
  const height = (x, z) =>
      600 +
      0.2 * x +
      0.5 * Math.sin((x * Math.PI) / 25) +
      0.6 * Math.sin(((z + x) * Math.PI) / 50),
    { land } = prepareTerrain(resort({}, { ground: height }))(
      new Uint8Array(1),
    ),
    size = Math.sqrt(land.relief.length),
    lean = leaning(land.near),
    exact = (x, z) => {
      const rise = (a, b) =>
          1.55 * (height(x - a, z - b) - height(x + a, z + b)),
        [u, v] = [rise(10, 0) / 20, rise(0, 10) / 20],
        long = Math.hypot(u, 1, v);
      return [u / long, v / long];
    };
  let before = 0,
    after = 0,
    n = 0;
  for (let j = 1; j < size - 1; j += 7)
    for (let i = 1; i < size - 1; i += 5) {
      const mesh = lean(i * 10 - 2000, j * 10 - 2000),
        wanted = exact(i * 10 - 2000, j * 10 - 2000),
        bits = land.relief[j * size + i];
      [4, 9].forEach((shift, axis) => {
        const root = (((bits >> shift) & 31) - STEPS - 1) / STEPS,
          flat = mesh[axis];
        before += (flat - wanted[axis]) ** 2;
        after += (flat + BUMP * root * Math.abs(root) - wanted[axis]) ** 2;
        n++;
      });
    }
  const [left, error] = [before, after].map((sum) => Math.sqrt(sum / n));
  // The waves lean by 0.1, and the slope under them by 0.3.
  assert.ok(left > 0.02 && left < 0.04, "the mesh alone is off by " + left);
  assert.ok(error < left / 2, `${error} is left of ${left}`);
});
