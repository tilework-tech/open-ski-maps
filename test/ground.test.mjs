import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { groundTiles } from "../engine/ground.js";
import { BUMP, STEPS, prepareTerrain, buffersOf } from "../engine/prepare.js";
import { folder } from "./packs.mjs";
import { readPack } from "../pipeline/lib/files.mjs";
import { resort } from "./fixtures/resort.mjs";
import { tileData } from "../engine/tiles.js";

const spacing = 20,
  elevation = (i, j) => 90 * Math.sin(i * 0.7) + 60 * Math.cos(j * 1.1) + i * j;
/** The corners of a tile as the ground shader places them. */
function placed({ index, boundingSphere, attributes }) {
  const { corner, cell, level, tilt } = attributes,
    g = new T.BufferGeometry(),
    position = [],
    normal = [];
  for (let i = 0; i < level.count; i++) {
    const [x, z] = [tilt.getX(i), tilt.getY(i)];
    position.push(
      (corner.getX(0) + cell.getX(i)) * spacing,
      level.getX(i),
      (corner.getY(0) + cell.getY(i)) * spacing,
    );
    normal.push(x, Math.sqrt(1 - x * x - z * z), z);
  }
  g.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  g.setAttribute("normal", new T.Float32BufferAttribute(normal, 3));
  g.setIndex(index);
  g.boundingSphere = boundingSphere;
  return g;
}
const ground = (options) =>
  groundTiles(tileData({ spacing, elevation, ...options })).map(placed);
/** The same ground as one three.js plane. */
function whole(n, keep = () => true) {
  const g = new T.PlaneGeometry(n * spacing, n * spacing, n, n);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) p.setY(j * (n + 1) + i, elevation(i, j));
  const index = [];
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++)
      if (keep(i, j))
        index.push(
          ...g.index.array.slice((j * n + i) * 6, (j * n + i + 1) * 6),
        );
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
/** Every triangle by its rounded corners, with the normals there. */
function triangles(list) {
  const out = new Map();
  for (const { index, attributes } of list)
    for (let t = 0; t < index.count; t += 3) {
      const corners = [0, 1, 2].map((c) => {
        const at = index.getX(t + c),
          read = (name) =>
            new T.Vector3().fromBufferAttribute(attributes[name], at);
        const place = read("position")
          .toArray()
          .map((v) => (v + 0).toFixed(3))
          .join(" ")
          .replaceAll("-0.000", "0.000");
        return [place, read("normal")];
      });
      // The same triangle may start at any of its corners.
      const places = corners.map(([place]) => place),
        first = places.indexOf([...places].sort()[0]),
        turned = [0, 1, 2].map((c) => corners[(first + c) % 3]);
      const key = turned.map(([place]) => place).join(", ");
      assert.ok(!out.has(key), "drawn twice: " + key);
      out.set(
        key,
        turned.map(([, normal]) => normal),
      );
    }
  return out;
}
function same(tiles, mesh) {
  const [a, b] = [triangles(tiles), triangles([mesh])];
  assert.deepEqual([...a.keys()].sort(), [...b.keys()].sort());
  for (const [key, normals] of b)
    a.get(key).forEach((normal, c) =>
      assert.ok(normal.distanceTo(normals[c]) < 1e-4, "shading at " + key),
    );
}

test("tiles cover the ground with the same surface and shading as one mesh", () => {
  const tiles = ground({ n: 12, tile: [4, 4] });
  assert.ok(tiles.length > 1);
  same(tiles, whole(12));
});
test("a hole for detailed terrain keeps its rim shading", () => {
  const solid = (i, j) => i < 3 || i > 8 || j < 3 || j > 8;
  same(ground({ n: 12, tile: [6, 6], solid }), whole(12, solid));
});
test("a grid that does not divide into whole tiles loses nothing", () => {
  same(ground({ n: 11, tile: [4, 3] }), whole(11));
  same(ground({ n: 3, tile: [200, 200] }), whole(3));
});
test("the bounds of a tile hold all of it, and not the far side of the map", () => {
  const tiles = ground({ n: 11, tile: [4, 3] });
  const corners = tiles.map((g) =>
    Array.from(g.index.array, (i) =>
      new T.Vector3().fromBufferAttribute(g.attributes.position, i),
    ),
  );
  tiles.forEach(({ boundingSphere: { center, radius } }, k) => {
    for (const p of corners[k])
      assert.ok(center.distanceTo(p) <= radius + 1e-3);
  });
  // The sphere of the first tile ends before the opposite corner of the map.
  const { center, radius } = tiles[0].boundingSphere;
  assert.ok(corners.at(-1).every((p) => center.distanceTo(p) > radius));
});

test("a distant valley shares its grid around the central opening", () => {
  const { land } = prepareTerrain(readPack(folder("vail")))(new Uint8Array(1));
  const bytes = buffersOf(land.far).reduce(
    (sum, buffer) => sum + buffer.byteLength,
    0,
  );
  assert.ok(bytes < 1.3e6, bytes + " B of distant geometry");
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
  assert.equal(total, 2 * ((raw.mountain.terrain.dem.size - 1) / 2) ** 2);
  assert.ok(drawn > 0 && drawn / total < 0.7, drawn + " triangles in view");
});

test("the relief turns the normals of the mesh into those of the whole elevation grid", () => {
  // Waves of 50 and 71 m, one of them aslant, which a mesh of 20 m cells draws badly.
  const height = (x, z) =>
      600 +
      0.2 * x +
      4 * Math.sin((x * Math.PI) / 25) +
      5 * Math.sin(((z + x) * Math.PI) / 50),
    { land } = prepareTerrain(resort({}, { ground: height }))(
      new Uint8Array(1),
    ),
    size = Math.sqrt(land.relief.length),
    mesh = new Map();
  for (const { tilt, cell, corner } of land.near.tiles)
    for (let k = 0; k < tilt.length; k += 2)
      mesh.set([corner[0] + cell[k], corner[1] + cell[k + 1]].join(), [
        tilt[k] / 32767,
        tilt[k + 1] / 32767,
      ]);
  const mid = (size - 1) / 4,
    corner = (i, j) => mesh.get([i - mid, j - mid].join()),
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
      // The ends of the mesh edge through this place, or one corner twice.
      const a = corner(Math.floor(i / 2), Math.ceil(j / 2)),
        b = corner(Math.ceil(i / 2), Math.floor(j / 2)),
        wanted = exact(i * 10 - 2000, j * 10 - 2000),
        bits = land.relief[j * size + i];
      [4, 9].forEach((shift, axis) => {
        const root = (((bits >> shift) & 31) - STEPS - 1) / STEPS,
          flat = (a[axis] + b[axis]) / 2;
        before += (flat - wanted[axis]) ** 2;
        after += (flat + BUMP * root * Math.abs(root) - wanted[axis]) ** 2;
        n++;
      });
    }
  const [left, error] = [before, after].map((sum) => Math.sqrt(sum / n));
  assert.ok(left > 0.05, "the mesh alone is off by " + left);
  assert.ok(error < left / 3, `${error} is left of ${left}`);
});
