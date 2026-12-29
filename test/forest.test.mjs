// How many trees the forest draws from a given eye.
import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { forest } from "../engine/forest.js";
import { arrange } from "../engine/prepare.js";

// A wood 12 km across, wider than the distance at which it starts to thin.
const points = [];
for (let x = -6000; x < 6000; x += 90)
  for (let z = -6000; z < 6000; z += 90) points.push([x, 40, z, 12]);
const wood = forest(arrange(points), { getExtension: () => null });
const focus = new T.Vector3(1800, 150, -900);
/** Clusters of trees in each block, seen from a heading around the focus. */
function drawn(heading, distance, tilt = 0.5) {
  const eye = new T.Vector3(
    Math.cos(heading) * Math.cos(tilt),
    Math.sin(tilt),
    Math.sin(heading) * Math.cos(tilt),
  )
    .multiplyScalar(distance)
    .add(focus);
  wood.thin(eye, focus);
  return wood.group.children.map((block) => block.geometry.instanceCount);
}
const sum = (list) => list.reduce((a, b) => a + b, 0);

test("turning around a point keeps every tree of every block", () => {
  // Halves catch rounding, and many distances catch blocks about to lose trees.
  const distances = [900, 3500, 9000];
  for (let d = 4000.5; d < 7400; d += 25) distances.push(d);
  for (const distance of distances) {
    const start = drawn(0, distance);
    for (let degrees = 15; degrees <= 360; degrees += 15)
      assert.deepEqual(
        drawn((degrees * Math.PI) / 180, distance),
        start,
        `${degrees}° at ${distance} m`,
      );
    assert.deepEqual(drawn(1, distance, 1.2), start, "also when tilting");
  }
});
test("the forest still thins far from the focus, and as the eye backs away", () => {
  const [near, middle, far] = [900, 5600, 9000].map((d) => sum(drawn(0, d)));
  assert.ok(near > middle && middle > far, [near, middle, far].join());
  assert.ok(far < 0.45 * (points.length / 16), "most distant trees are gone");
  const blocks = wood.group.children,
    shown = drawn(0, 900);
  const share = (at) => {
    const i = blocks.findIndex(({ geometry: { boundingSphere: b } }) =>
      b.containsPoint(new T.Vector3(...at)),
    );
    return shown[i] / Math.ceil(blocks[i].userData.trees / 16);
  };
  assert.equal(share([1800, 40, -900]), 1, "full at the focus");
  assert.ok(share([-5500, 40, 5500]) < 0.6, "thin across the valley");
});

test("an overview saves triangles per tree without losing a stand or thinning the focus", () => {
  const cost = (range) => {
    const counts = drawn(0, range);
    const triangles = sum(
      wood.group.children.map(
        ({ geometry }, i) => (counts[i] * geometry.drawRange.count) / 3,
      ),
    );
    return { counts, perTree: triangles / (16 * sum(counts)) };
  };
  const mid = cost(1600),
    far = cost(4000);
  assert.ok(far.perTree <= 8, "at most eight triangles per distant tree");
  assert.ok(mid.perTree > far.perTree, "closer trees keep their detail");
  const block = wood.group.children.findIndex(
    ({ geometry: { boundingSphere: b } }) =>
      b.containsPoint(new T.Vector3(1800, 40, -900)),
  );
  assert.equal(far.counts[block], mid.counts[block]);
  assert.ok(far.counts.every((n) => n > 0));
});

test("the shadow pass sees a tier change even when every tree is still present", () => {
  const stand = forest(arrange([[0, 0, 0, 12]]), { getExtension: () => null });
  const key = (distance) =>
    stand.thin(new T.Vector3(0, distance, 0), new T.Vector3());
  assert.notEqual(key(800), key(1100));
  assert.notEqual(key(2400), key(2600));
});

test("a dense forest needs less than 1.25 bytes of instance data per tree", () => {
  const attributes = new Set(
    wood.group.children.flatMap(({ geometry }) =>
      Object.values(geometry.attributes).filter(
        (a) => a.isInstancedBufferAttribute,
      ),
    ),
  );
  const bytes = sum([...attributes].map((a) => a.array.byteLength));
  assert.ok(
    bytes < points.length * 1.25,
    bytes + " B for " + points.length + " trees",
  );
});
