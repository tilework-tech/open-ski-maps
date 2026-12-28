// Models are stored small, and must still look the same.
import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { compact } from "../engine/compact.js";

/** Loose triangles with a color each, like the lift kit makes them. */
function painted(shape, hex, bright = 1) {
  const g = shape.toNonIndexed(),
    n = g.attributes.position.count,
    { r, g: green, b } = new T.Color(hex).multiplyScalar(bright);
  g.deleteAttribute("uv");
  g.setAttribute(
    "color",
    new T.Float32BufferAttribute(
      Array.from({ length: n }, () => [r, green, b]).flat(),
      3,
    ),
  );
  return g;
}
const kit = () =>
  mergeGeometries([
    painted(new T.TorusGeometry(3, 1, 12, 48), 0x242539),
    painted(new T.BoxGeometry(17, 0.01, 5).translate(-900, 40, 0.3), 0xe9f6ff),
    // Glass is brighter than white.
    painted(new T.SphereGeometry(0.2, 16, 12), 0xffffff, 1.4),
  ]);
const corners = (g) =>
  g.index
    ? Array.from(g.index.array)
    : Array.from({ length: g.attributes.position.count }, (_, i) => i);
const size = (g) =>
  [g.index, ...Object.values(g.attributes)].reduce(
    (sum, a) => sum + (a?.array.byteLength ?? 0),
    0,
  );

test("a compact model keeps every triangle, side and color in order", () => {
  const before = kit(),
    after = compact(kit()),
    a = corners(before),
    b = corners(after);
  assert.equal(b.length, a.length);
  const far = { position: 0, normal: 0.008, color: 0.001 };
  for (const [name, limit] of Object.entries(far))
    a.forEach((from, i) => {
      for (const get of ["getX", "getY", "getZ"]) {
        const [x, y] = [
          before.attributes[name][get](from),
          after.attributes[name][get](b[i]),
        ];
        assert.ok(Math.abs(x - y) <= limit, `${name} ${x} became ${y}`);
      }
    });
});
test("a compact model takes less than half the memory", () => {
  assert.ok(size(compact(kit())) < size(kit()) / 2);
});
test("a model with more corners than 16 bits can count keeps them apart", () => {
  const n = 70002,
    g = new T.BufferGeometry();
  const at = (f) =>
    new T.Float32BufferAttribute(Array.from({ length: n }, f).flat(), 3);
  g.setAttribute(
    "position",
    at((_, i) => [i, -i, i / 7]),
  );
  g.setAttribute(
    "normal",
    at(() => [0, 1, 0]),
  );
  g.setAttribute(
    "color",
    at(() => [1, 0, 0.5]),
  );
  const small = compact(g);
  for (const i of [0, 65535, 65536, n - 1])
    assert.equal(small.attributes.position.getX(small.index.getX(i)), i);
});
