// What a pointer finds on the 3D lifts, against the models that they draw.
import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { createLifts } from "../engine/lifts.js";

const WIDTH = 1400,
  HEIGHT = 900;
const lift = (archetype, extra = {}) => ({
  type: "lift",
  id: archetype,
  name: "Anything",
  archetype,
  seats: 4,
  path: [
    [0, 0],
    [200, 0],
    [400, 0],
  ],
  ...extra,
});
const flat = () => 0;
/** Lifts on a ground, seen from `eye`, with a way to point at a place on them. */
function scene(features, { eye, at, ground = flat, time = 0 }) {
  const lifts = createLifts(new T.Scene(), features, ground, { brand: "Test" }),
    camera = new T.PerspectiveCamera(36, WIDTH / HEIGHT, 4, 34000);
  camera.position.set(...eye);
  camera.lookAt(...at);
  camera.updateMatrixWorld();
  const tick = (ms) => lifts.tick(ms, camera);
  tick(0);
  if (time) tick(time);
  /** Meters along a ray to the ground, in small steps. */
  function land(from, way) {
    const p = new T.Vector3();
    if (ground === flat) return way.y < 0 ? -from.y / way.y : Infinity;
    for (let t = 1; t < 9000; t += 1) {
      p.copy(from).addScaledVector(way, t);
      if (p.y < ground(p.x, p.z)) return t;
    }
    return Infinity;
  }
  const on = (x, y, z) => {
    const p = new T.Vector3(x, y, z).project(camera);
    return [((1 + p.x) / 2) * WIDTH, ((1 - p.y) / 2) * HEIGHT, p.z];
  };
  const pointer = (x, y, reach = 8) =>
    lifts.pick({
      camera,
      x,
      y,
      width: WIDTH,
      height: HEIGHT,
      reach,
      ground: land,
    });
  return {
    lifts,
    camera,
    tick,
    on,
    pointer,
    to: (...place) => pointer(...on(...place).slice(0, 2)),
  };
}
/** The height of a cable above `x`, for a lift that runs along the x axis. */
function level({ lifts }, x) {
  const { points } = lifts.paths[0],
    i = points.findIndex((p) => p.x > x),
    [a, b] = points.slice(i - 1);
  return a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
}
/** Middles of the triangles of drawn models with a name like `kind`, on the map. */
function drawn(group, kind) {
  const out = [],
    frame = new T.Matrix4();
  group.traverseVisible((mesh) => {
    if (!mesh.isInstancedMesh || !kind.test(mesh.name)) return;
    const { position } = mesh.geometry.attributes,
      index = mesh.geometry.index?.array ?? [...Array(position.count).keys()];
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, frame);
      // The last row holds how much of a model is gone.
      frame.elements[3] = frame.elements[7] = frame.elements[11] = 0;
      for (let k = 0; k < index.length; k += 3 * Math.ceil(index.length / 300))
        out.push(
          [0, 1, 2]
            .reduce(
              (sum, j) =>
                sum.add(
                  new T.Vector3().fromBufferAttribute(position, index[k + j]),
                ),
              new T.Vector3(),
            )
            .divideScalar(3)
            .applyMatrix4(frame),
        );
    }
  });
  return out;
}

for (const [archetype, station] of [
  ["quad", "terminal-plain"],
  ["gondola", "terminal-flat"],
  ["bubble-6", "terminal-dome"],
  ["single", "vault|truss"],
  ["tram", "terminal-flat"],
])
  test(`every drawn part of a ${archetype} close up is that lift`, () => {
    const f = lift(archetype),
      parts = {
        station,
        tower: "^tower|^lattice",
        landing: "^terminal (base|top)",
        carrier: "^(chair|bubble|gondola|tram)",
      },
      seen = {};
    for (const [at, eye] of [
      [
        [0, 10, 0],
        [-70, 60, 110],
      ],
      [
        [200, 15, 0],
        [150, 50, 100],
      ],
      [
        [400, 10, 0],
        [470, 60, 110],
      ],
    ]) {
      const { lifts, on, pointer } = scene([f], { eye, at });
      for (const [part, kind] of Object.entries(parts))
        for (const place of drawn(lifts.group, new RegExp(kind))) {
          const [x, y, z] = on(...place);
          if (place.y < 1 || x < 0 || y < 0 || x > WIDTH || y > HEIGHT || z > 1)
            continue;
          seen[part] = (seen[part] ?? 0) + 1;
          const found = pointer(x, y),
            where = `${part} at ${place.toArray().map(Math.round)} from ${eye}`;
          assert.equal(found?.lift, f, where);
          assert.ok(found.direct, "directly, " + where);
        }
    }
    for (const part of Object.keys(parts))
      // A tram has no landing.
      if (archetype !== "tram" || part !== "landing")
        assert.ok(seen[part] > 20, `${seen[part]} places on a ${part}`);
  });

test("the snow ramp up to a deck is that lift, and the snow beside it is not", () => {
  const f = lift("quad"),
    s = scene([f], { eye: [-120, 90, 90], at: [-30, 5, 10] }),
    way = s.lifts.ways.find((w) => !w.top),
    { x, z } = way.place((way.edge + way.foot) / 2, 0, {}),
    y = way.rise((way.edge + way.foot) / 2, x, z);
  assert.ok(y > 3, "on the slope of the ramp");
  const found = s.to(x, y, z);
  assert.equal(found?.lift, f);
  assert.ok(found.direct);
  assert.equal(s.to(x, 0, z + 60), null);
});

test("the air beside a mast, below its crossarm, is not the tower", () => {
  const f = lift("quad"),
    s = scene([f], { eye: [200, 40, 120], at: [200, 15, 0] });
  assert.equal(s.to(200, 9, 0)?.lift, f);
  assert.equal(s.to(212, 9, 0), null);
});

test("a station answers to an eye close under its roof", () => {
  const f = lift("quad"),
    s = scene([f], { eye: [3, 28, 12], at: [60, 26, 0] }),
    walls = drawn(s.lifts.group, /^terminal-/)
      .map((p) => [p, ...s.on(...p)])
      .filter(
        ([p, x, y, z]) =>
          p.x > 20 && z < 1 && x > 0 && y > 0 && x < WIDTH && y < HEIGHT,
      );
  assert.ok(walls.length > 20);
  for (const [p, x, y] of walls)
    assert.equal(s.pointer(x, y)?.lift, f, "at " + p.toArray().map(Math.round));
});

test("nothing is closer to a pointer on a hood than the hood", () => {
  const f = lift("bubble-6"),
    s = scene([f], { eye: [150, 30, 70], at: [110, 15, 0] }),
    hoods = drawn(s.lifts.group, /^bubble-6 Hood/)
      .map((p) => s.on(...p))
      .filter(
        ([x, y, z]) => z < 1 && x > 0 && y > 0 && x < WIDTH && y < HEIGHT,
      );
  assert.ok(hoods.length > 20);
  for (const [x, y] of hoods) assert.equal(s.pointer(x, y).apart, 0);
});

test("each of the two cables answers up close, and the air between them does not", () => {
  // High over the ground, so that no carrier hangs in the way of the gap.
  const f = lift("quad"),
    s = scene([f], { eye: [110, 110, 1], at: [110, 20, 0] }),
    y = level(s, 110);
  for (const lane of [10.8, -10.8]) assert.equal(s.to(110, y, lane)?.lift, f);
  assert.equal(s.to(110, y, 4), null);
});

test("a cable that runs on behind the eye still answers ahead of it", () => {
  const f = lift("quad", {
      path: [
        [-400, 0],
        [400, 0],
      ],
      skipTowers: [0, 1],
    }),
    { points } = createLifts(new T.Scene(), [f], flat).paths[0],
    // One straight piece of cable, and an eye just over its middle.
    i = points.findIndex((p) => p.x >= 0),
    along = (k) => points[i].clone().lerp(points[i + 1], k),
    { x, y } = along(0.5),
    end = along(1),
    s = scene([f], { eye: [x, y + 2, 10.8], at: [end.x, end.y, 10.8] });
  for (const k of [0.85, 0.9, 0.95]) {
    const p = along(k);
    assert.equal(s.to(p.x, p.y, 10.8)?.lift, f, p.x - x + " m ahead");
  }
});

test("a carpet answers over its whole width, and the snow beside it does not", () => {
  const f = lift("carpet"),
    s = scene([f], { eye: [200, 60, 60], at: [200, 0, 0] });
  for (const z of [-2.5, 0, 2.5]) assert.equal(s.to(190, 3, z)?.lift, f);
  assert.equal(s.to(190, 0, 12), null);
  // From low down, a carpet covers less of the snow before it than behind it.
  const low = scene([f], { eye: [200, 22, 150], at: [200, 0, 0] });
  assert.equal(low.to(190, 2, 0)?.lift, f);
  assert.equal(low.to(190, 0, 10), null);
});

test("a carrier answers where it is now, and not where it was", () => {
  const f = lift("gondola"),
    s = scene([f], { eye: [110, 30, 150], at: [110, 10, 0] });
  const cabins = () =>
    drawn(s.lifts.group, /^gondola/)
      // Well below the cables, in the middle of the picture.
      .filter((p) => Math.abs(p.x - 110) < 45 && p.y < level(s, p.x) - 5)
      .map((p) => p.toArray());
  const then = cabins();
  assert.ok(then.length > 20);
  for (const p of then) assert.equal(s.to(...p)?.lift, f);
  s.tick(1000);
  const now = cabins();
  assert.ok(now.length);
  for (const p of now) assert.equal(s.to(...p)?.lift, f);
  const left = then.filter((p) =>
    now.every((q) => {
      const [x, y] = s.on(...p),
        [u, v] = s.on(...q);
      return Math.hypot(x - u, y - v) > 25;
    }),
  );
  assert.ok(left.length > 20, left.length + " places that a cabin has left");
  for (const p of left) assert.equal(s.to(...p), null);
});

test("a ridge hides the lift behind it, but not one on the near side or from above", () => {
  const f = lift("quad"),
    ground = (x, z) => 120 * Math.exp(-(((z - 150) / 40) ** 2));
  const behind = scene([f], { eye: [200, 60, 600], at: [200, 20, 0], ground }),
    above = scene([f], { eye: [200, 600, 500], at: [200, 20, 0], ground });
  const front = scene([f], { eye: [200, 60, -400], at: [200, 20, 0], ground });
  const places = [
    [0, 32, 0],
    [200, 31, 9],
    [110, level(above, 110), 10.8],
    [110, level(above, 110), -10.8],
  ];
  for (const p of places) {
    assert.equal(behind.to(...p), null, "behind the ridge at " + p);
    assert.equal(front.to(...p)?.lift, f, "before the ridge at " + p);
    assert.equal(above.to(...p)?.lift, f, "from above at " + p);
  }
});

test("where two lifts overlap, the nearer one answers", () => {
  const near = lift("quad", {
      id: "near",
      path: [
        [0, 0],
        [400, 0],
      ],
    }),
    far = lift("quad", {
      id: "far",
      path: [
        [0, -90],
        [400, -90],
      ],
    });
  for (const features of [
    [near, far],
    [far, near],
  ]) {
    const s = scene(features, { eye: [0, 50, 160], at: [0, 20, 0] });
    assert.equal(s.to(0, 25, 19)?.lift, near);
  }
});

test("lifts that the map hides do not answer", () => {
  const s = scene([lift("quad")], { eye: [-70, 60, 110], at: [0, 10, 0] });
  assert.ok(s.to(0, 32, 0));
  s.lifts.update({ visible: false });
  assert.equal(s.to(0, 32, 0), null);
});

test("from far away a lift answers within reach of its line, and says how far off", () => {
  const f = lift("quad", {
      path: [
        [-600, 0],
        [600, 0],
      ],
      skipTowers: [0, 1],
    }),
    s = scene([f], { eye: [0, 2600, 2400], at: [0, 0, 0] }),
    [x, y] = s.on(13, 21, 0);
  // Above the line on the picture, where no chair hangs.
  const beside = (pixels, reach) => s.pointer(x, y - pixels, reach);
  assert.equal(beside(0)?.lift, f);
  assert.ok(beside(7).apart > 2 && beside(7).apart < 8);
  assert.equal(beside(7).direct, false);
  assert.ok(beside(3).apart < beside(7).apart);
  assert.equal(beside(18), null);
  // A finger needs more room.
  assert.equal(beside(15, 13)?.lift, f);
});

test("a tower answers before the open sky", () => {
  const f = lift("quad"),
    s = scene([f], { eye: [200, 5, 120], at: [200, 30, 0] });
  assert.equal(s.to(200, 31, 9)?.lift, f);
});
