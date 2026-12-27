import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { groundTiles } from "../engine/ground.js";
import { tileData } from "../engine/tiles.js";

const spacing = 20,
  elevation = (i, j) => 90 * Math.sin(i * 0.7) + 60 * Math.cos(j * 1.1) + i * j;
const ground = (options) =>
  groundTiles(tileData({ spacing, elevation, ...options }));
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
// Every triangle as its rounded corner positions and normals.
const triangles = (list) =>
  list
    .flatMap((g) => {
      const corners = Array.from(g.index.array, (k) =>
        ["position", "normal"].flatMap((name) =>
          [0, 1, 2].map((c) =>
            (g.attributes[name].getComponent(k, c) + 0).toFixed(3),
          ),
        ),
      );
      return Array.from({ length: corners.length / 3 }, (_, t) => {
        // The same triangle may start at any of its corners.
        const three = corners
          .slice(t * 3, t * 3 + 3)
          .map((c) => c.join(" ").replaceAll("-0.000", "0.000"));
        const first = three.indexOf([...three].sort()[0]);
        return [0, 1, 2].map((i) => three[(first + i) % 3]).join(" ");
      });
    })
    .sort();

test("tiles cover the ground with the same surface and shading as one mesh", () => {
  const tiles = ground({ n: 12, tile: [4, 4] });
  assert.ok(tiles.length > 1);
  assert.deepEqual(triangles(tiles), triangles([whole(12)]));
});
test("a hole for detailed terrain keeps its rim shading", () => {
  const solid = (i, j) => i < 3 || i > 8 || j < 3 || j > 8;
  assert.deepEqual(
    triangles(ground({ n: 12, tile: [6, 6], solid })),
    triangles([whole(12, solid)]),
  );
});
test("a grid that does not divide into whole tiles loses nothing", () => {
  assert.deepEqual(
    triangles(ground({ n: 11, tile: [4, 3] })),
    triangles([whole(11)]),
  );
  assert.deepEqual(
    triangles(ground({ n: 3, tile: [200, 200] })),
    triangles([whole(3)]),
  );
});
