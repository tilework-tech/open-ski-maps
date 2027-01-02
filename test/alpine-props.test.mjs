import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { structures } from "../engine/structures.js";
import { parks } from "../engine/parks.js";
import { snowcats } from "../engine/snowcats.js";
import { approaches } from "../engine/approach.js";
import { corral } from "../engine/corral.js";
import { createPack } from "../engine/pack.js";
import { resort } from "./fixtures/resort.mjs";
import { load } from "./packs.mjs";

function bytes(scene) {
  const buffers = new Set();
  scene.traverse((o) => {
    if (!o.isMesh) return;
    for (const a of [
      ...Object.values(o.geometry.attributes),
      o.geometry.index,
      o.instanceColor,
      o.instanceMatrix,
    ])
      if (a) buffers.add(a.array.buffer);
  });
  return [...buffers].reduce((sum, b) => sum + b.byteLength, 0);
}

test("dense village leaves room for terrain and lift models", () => {
  const scene = new T.Scene();
  structures(scene, load("steamboat"));
  assert.ok(bytes(scene) < 5_500_000, bytes(scene) + " bytes");
});

test("snow projects beyond both gables and stone reaches the downhill corner", () => {
  const scene = new T.Scene();
  const path = [
    [-30, -12],
    [30, -12],
    [30, 12],
    [-30, 12],
    [-30, -12],
  ];
  structures(scene, {
    roads: [],
    lodges: [],
    places: [],
    height: (x, z) => x + 0.35 * z,
    buildings: [{ path }],
  })({ layers: { places: true }, style: 1 });
  scene.updateMatrixWorld();
  const hits = (point, direction) =>
    new T.Raycaster(
      new T.Vector3(...point),
      new T.Vector3(...direction),
    ).intersectObjects(scene.children);
  for (const side of [-1, 1])
    assert.ok(hits([side * 30.35, 70, 0], [0, -1, 0]).length);
  for (const z of [-11.9, 0, 11.9])
    assert.ok(
      hits([-40, -29 + 0.35 * z, z], [1, 0, 0]).some(
        (h) => Math.abs(h.point.x + 30) < 0.01,
      ),
    );
});

for (const kind of ["jump", "rail", "box", "pipe"])
  test(
    kind + " fades through the old zoom cutoff and disappears at distance",
    () => {
      const scene = new T.Scene(),
        pack = createPack(resort());
      const halfpipe = kind === "pipe";
      pack.trails = [
        {
          type: "trail",
          park: true,
          halfpipe,
          id: "run",
          path: [
            [0, 0],
            [0, 150],
          ],
        },
      ];
      pack.lifts = [];
      pack.ops.use({
        fetchedAt: new Date().toISOString(),
        today: {
          lifts: {},
          closedTrails: [],
          unreportedTrails: [],
          openParks: ["run"],
        },
      });
      const draw = parks(scene, pack, () => 0);
      // Exclude the other obstacles with existing pin clearances.
      const positions = { jump: 25, rail: 75, box: 125, pipe: 75 };
      const pins = [25, 75, 125]
        .filter((z) => z !== positions[kind])
        .map((z) => ({ x: 0, z }));
      const visibility = (d, x = 0) => {
        draw(new T.Vector3(x, 20, positions[kind]), d, false, pins);
        let alpha = 0;
        scene.traverseVisible((o) => {
          if (o.isMesh) {
            const matrix = new T.Matrix4();
            if (o.isInstancedMesh) o.getMatrixAt(0, matrix);
            const opacity = o.material.transparent ? o.material.opacity : 1;
            alpha = Math.max(
              alpha,
              opacity * new T.Vector3().setFromMatrixScale(matrix).y,
            );
          }
        });
        return alpha;
      };
      assert.equal(visibility(200), 1);
      for (const sample of [(d) => visibility(d), (x) => visibility(200, x)]) {
        let previous = sample(400);
        for (let d = 405; d <= 1800; d += 5) {
          const next = sample(d);
          assert.ok(next <= previous && previous - next < 0.04, "step at " + d);
          previous = next;
        }
        assert.equal(previous, 0);
      }
    },
  );

test("a groomer banks across a side slope so both tracks meet the snow", () => {
  const scene = new T.Scene(),
    fleet = snowcats(scene, (_, z) => 0.3 * z);
  fleet.update(
    [
      {
        path: [
          [0, 0],
          [200, 0],
        ],
      },
    ],
    true,
  );
  fleet.tick(0);
  const clearance = [Infinity, Infinity],
    p = new T.Vector3(),
    m = new T.Matrix4();
  scene.traverseVisible((o) => {
    if (!o.isMesh) return;
    o.getMatrixAt(0, m);
    const a = o.geometry.attributes.position;
    for (let i = 0; i < a.count; i++) {
      p.fromBufferAttribute(a, i);
      if (Math.abs(p.x) > 2 || Math.abs(p.z) < 1.2 || Math.abs(p.z) > 2.4)
        continue;
      const side = +(p.z > 0);
      p.applyMatrix4(m);
      p.y -= 0.3 * p.z;
      clearance[side] = Math.min(clearance[side], p.y);
    }
  });
  for (const y of clearance) assert.ok(y > -0.25 && y < 0.4, y);
  assert.ok(bytes(scene) < 100000);
});

test("the lift maze flanks a reported queue and fades with the skiers", () => {
  const group = new T.Group(),
    lift = { seats: 4 },
    // The line waits to the west, away from the lift.
    [way] = approaches(
      [
        {
          lift,
          x: 0,
          z: 0,
          ux: -1,
          uz: 0,
          wx: 0,
          wz: 1,
          ahead: 46,
          queue: true,
        },
      ],
      {},
      () => 0,
    ),
    path = {
      points: [new T.Vector3(), new T.Vector3(100, 10, 0)],
      lift,
      way,
      minutes: 8,
      open: true,
      hour: 10,
    };
  const q = corral(group, [path], () => 0, new Set());
  function bounds(distance, name) {
    q.update(new T.Vector3(distance, 0, 0), 0);
    const box = new T.Box3();
    group.traverseVisible((o) => {
      if (o.isMesh && o.count && o.name === name) {
        o.computeBoundingBox();
        box.union(o.boundingBox);
      }
    });
    return box.getSize(new T.Vector3());
  }
  const fence = "Corral fence";
  assert.ok(bounds(60, fence).z > 12.8);
  for (const model of [fence, "Corral jackets"]) {
    const near = bounds(750, model);
    assert.ok(near.y > 1);
    let last = 1;
    for (let d = 755; d < 1100; d += 5) {
      const size = bounds(d, model);
      const ratio = size.y / near.y;
      assert.ok(
        ratio > 0 && ratio < last && last - ratio < 0.03,
        "fade at " + d,
      );
      last = ratio;
    }
    assert.equal(bounds(1101, model).y, 0);
  }
  path.minutes = 0;
  assert.equal(bounds(60, fence).z, 0);
});
