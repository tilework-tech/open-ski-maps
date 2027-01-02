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
    far = cost(4200);
  assert.ok(far.perTree <= 8, "at most eight triangles per distant tree");
  assert.ok(mid.perTree > far.perTree, "closer trees keep their detail");
  const block = wood.group.children.findIndex(
    ({ geometry: { boundingSphere: b } }) =>
      b.containsPoint(new T.Vector3(1800, 40, -900)),
  );
  assert.equal(far.counts[block], mid.counts[block]);
  assert.ok(far.counts.every((n) => n > 0));
});

test("a dense forest needs less than half a byte of instance data per tree", () => {
  const attributes = new Set(
    wood.group.children.flatMap(({ geometry }) =>
      Object.values(geometry.attributes).filter(
        (a) => a.isInstancedBufferAttribute,
      ),
    ),
  );
  const bytes = sum([...attributes].map((a) => a.array.byteLength));
  assert.ok(
    bytes < points.length * 0.5,
    bytes + " B for " + points.length + " trees",
  );
});

test("three-tier crowns reach slopes over two kilometres from the focus", () => {
  const grove = forest(
    arrange([
      [2300, 0, 0, 30],
      [3200, 0, 0, 30],
    ]),
    {
      getExtension: () => null,
    },
  );
  function triangles(range) {
    grove.thin(new T.Vector3(0, range, 0), new T.Vector3());
    return grove.group.children.map(
      ({ geometry }) => geometry.drawRange.count / (3 * 16),
    );
  }
  assert.deepEqual(triangles(1800), [15, 10]);
  // The tree 3.2 km from the focus counts as farther from the eye.
  assert.deepEqual(triangles(3200), [10, 7]);
  assert.deepEqual(triangles(4250), [7, 7]);
});

test("boughs reach the trail under a high camera and clear on zoom out", () => {
  const grove = forest(
    arrange([
      [0, 0, 0, 30],
      [120, 0, 0, 30],
    ]),
    {
      getExtension: () => null,
    },
  );
  const visit = (x, height) => {
    grove.thin(new T.Vector3(x, height, 0), new T.Vector3(x, 0, 0));
    return sum(grove.hero.children.map((o) => o.geometry.instanceCount));
  };
  for (const range of [900, 500, 350, 200]) assert.equal(visit(0, range), 2);
  assert.equal(visit(0, 1800), 0);
  assert.equal(visit(1200, 900), 0);
  assert.equal(visit(0, 900), 2);
});

test("the forest thins a little at a time, never a tenth of it at once", () => {
  let last = sum(drawn(0, 4000));
  for (let d = 4100; d <= 9000; d += 100) {
    const now = sum(drawn(0, d));
    assert.ok(now <= last, "fewer trees at " + d);
    assert.ok(last - now < 0.1 * last, `${last - now} clusters left at ${d}`);
    last = now;
  }
});

test("the lowest boughs stay clear of the roots at every distance", () => {
  for (const distance of [1200, 3000, 5000]) {
    drawn(0, distance);
    const g = wood.group.children.reduce((a, b) =>
      focus.distanceTo(a.geometry.boundingSphere.center) <
      focus.distanceTo(b.geometry.boundingSphere.center)
        ? a
        : b,
    ).geometry;
    // Far away, a tree has the shape without its detail.
    const p = g.attributes[distance > 4500 ? "bend" : "position"];
    const { start, count } = g.drawRange;
    let bottom = Infinity,
      top = 0,
      radius = 0;
    for (const i of g.index.array.subarray(start, start + count)) {
      const r = Math.hypot(p.getX(i), p.getZ(i));
      if (r > 0.1) bottom = Math.min(bottom, p.getY(i));
      top = Math.max(top, p.getY(i));
      radius = Math.max(radius, r);
    }
    assert.ok(bottom > 0.14 && bottom < 0.3, distance + " m");
    assert.ok(top >= 0.98 && top <= 1.04);
    assert.ok(radius > 0.24 && radius < 0.34);
  }
});
test("nearby trees leave room for the rest of a large map", () => {
  const meshes = wood.hero.children.map((o) => o.geometry);
  const arrays = new Set(
    meshes.flatMap((g) =>
      [...Object.values(g.attributes), g.index]
        .filter(Boolean)
        .map((a) => a.array),
    ),
  );
  assert.ok(sum([...arrays].map((a) => a.byteLength)) < 36000);
  for (const g of meshes)
    assert.ok((g.index ?? g.attributes.position).count / 3 <= 180);
});

test("a close evergreen has a low, broad skirt and wraps light around its crown", () => {
  const {
    position: p,
    normal,
    member,
  } = wood.hero.children[0].geometry.attributes;
  const tips = [];
  for (let i = 0; i < p.count; i++) {
    const point = new T.Vector3().fromBufferAttribute(p, i);
    const out = point.clone().setY(0);
    if (member.getY(i) !== 1 || out.length() < 0.12) continue;
    const n = new T.Vector3().fromBufferAttribute(normal, i);
    assert.ok(
      Math.abs(n.length() - 1) < 0.01 && n.dot(out.normalize()) > 0.72,
      "crown faces outward at " + point.toArray(),
    );
    tips.push(point);
  }
  assert.ok(
    tips.some((p) => p.y < 0.11 && Math.hypot(p.x, p.z) > 0.2),
    "skirt reaches the snow",
  );
  assert.ok(
    tips.some((p) => p.y > 0.55),
    "boughs continue up the tree",
  );
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    assert.ok(
      tips.some(
        (p) => p.y < 0.17 && p.x * Math.sin(a) + p.z * Math.cos(a) > 0.17,
      ),
      "grounded from every heading",
    );
  }
});

test("a birch branch supports the snow even when viewed edge on", () => {
  const g = wood.hero.children[1].geometry;
  const { position: p, member } = (g.index ? g.toNonIndexed() : g).attributes;
  // Project the lowest fork from every azimuth. A flat fin vanishes edge on.
  const fork = [];
  for (let i = 0; i < p.count; i++) {
    if (member.getY(i) !== 2) continue;
    const j = i % 3 === 2 ? i - 2 : i + 1;
    const a = new T.Vector3().fromBufferAttribute(p, i);
    const b = new T.Vector3().fromBufferAttribute(p, j);
    if ((a.y - 0.335) * (b.y - 0.335) < 0) {
      a.lerp(b, (0.335 - a.y) / (b.y - a.y));
      fork.push([a.x, a.z]);
    }
  }
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 16;
    const span = fork.map(([x, z]) => x * Math.sin(a) + z * Math.cos(a));
    assert.ok(
      Math.max(...span) - Math.min(...span) > 0.01,
      "branch visible at " + a,
    );
  }
});

test("equal-depth trees keep boughs across the full width of a desktop view", () => {
  const camera = new T.PerspectiveCamera(36, 1, 1, 5000),
    center = new T.Vector3(0, 15, 0);
  camera.position.set(0, 615, 450);
  camera.lookAt(center);
  camera.updateMatrixWorld();
  for (const [width, height] of [
    [1440, 900],
    [1920, 1080],
    [2560, 1080],
  ]) {
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    const edge = 0.94 * camera.aspect * 750 * Math.tan(Math.PI / 10);
    const grove = forest(arrange([-edge, 0, edge].map((x) => [x, 0, 0, 30])), {
      getExtension: () => null,
    });
    grove.thin(camera.position, center, 0, camera);
    assert.equal(
      sum(grove.hero.children.map((mesh) => mesh.geometry.instanceCount)),
      3,
      width + " px, left, center and right crowns",
    );
    grove.dispose();
  }
});

test("a shallow overview clears foreground boughs before the underlying stands thin", () => {
  const camera = new T.PerspectiveCamera(36, 16 / 9, 1, 8000);
  const grove = forest(arrange([[0, 0, -450, 30]]), {
    getExtension: () => null,
  });
  camera.position.y = 30;
  camera.updateMatrixWorld();
  for (const [range, expected] of [
    [800, 1],
    [5000, 0],
    [800, 1],
  ]) {
    grove.thin(camera.position, new T.Vector3(0, 30, -range), 0, camera);
    assert.equal(
      sum(grove.hero.children.map((mesh) => mesh.geometry.instanceCount)),
      expected,
    );
  }
  grove.dispose();
});

test("overlapping needles keep a small raster footprint even before alpha testing", () => {
  // Summed area over all triangles bounds projected coverage at any heading,
  // including the transparent margins and every hidden layer of the crown.
  for (const [kind, limit] of [3.2, 1.1].entries()) {
    const { position, member } =
      wood.hero.children[kind].geometry.toNonIndexed().attributes;
    let area = 0;
    for (let i = 0; i < position.count; i += 3) {
      if (member.getY(i) !== 1) continue;
      area += new T.Triangle(
        ...[0, 1, 2].map((j) =>
          new T.Vector3().fromBufferAttribute(position, i + j),
        ),
      ).getArea();
    }
    assert.ok(
      area > limit * 0.7 && area < limit,
      area + " square meters of outer boughs per meter-high tree",
    );
  }
});

test("a spruce tapers to one leader viewed from any side", () => {
  const { position } = wood.hero.children[0].geometry.toNonIndexed().attributes;
  const top = [];
  // Intersect the crown with a horizontal plane just below the highest bud.
  for (let i = 0; i < position.count; i++) {
    const a = new T.Vector3().fromBufferAttribute(position, i);
    const b = new T.Vector3().fromBufferAttribute(
      position,
      i % 3 === 2 ? i - 2 : i + 1,
    );
    if (a.y < 1 && b.y >= 1) top.push(a.lerp(b, (1 - a.y) / (b.y - a.y)));
  }
  const span = Math.max(...top.flatMap((a) => top.map((b) => a.distanceTo(b))));
  assert.ok(span > 0 && span < 0.025, "tip width " + span);
});
