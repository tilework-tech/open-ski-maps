import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { createLifts } from "../engine/lifts.js";
import { skiers } from "../engine/skiers.js";
import { operations } from "../engine/operations.js";
import { forest } from "../engine/forest.js";
import { arrange } from "../engine/prepare.js";

function poses(group, name) {
  const out = [];
  group.traverseVisible((mesh) => {
    if (!mesh.isInstancedMesh || !name.test(mesh.name)) return;
    for (let i = 0; i < mesh.count; i++) {
      const m = new T.Matrix4();
      mesh.getMatrixAt(i, m);
      out.push(new T.Vector3().setFromMatrixPosition(m));
    }
  });
  return out;
}
function line(archetype = "quad", seats = 4) {
  const f = {
    type: "lift",
    name: "Test",
    id: "line",
    archetype,
    seats,
    path: [
      [0, 0],
      [160, 0],
      [330, 0],
    ],
  };
  const camera = { position: new T.Vector3(155, 20, 40) },
    lifts = createLifts(new T.Scene(), [f], () => 0);
  const see = (name) => poses(lifts.group, name);
  const show = (hour = 11, wait = null, open = true) => {
    lifts.update({
      hour,
      closed: () => !open,
      reported: () => true,
      wait: () => wait,
    });
  };
  show();
  const step = (t) => lifts.tick(t, camera);
  return { show, step, see, lifts };
}
test("ambient groups vary by time and role, real waits replace them and closure clears everyone", () => {
  const count = (l, h, w = null, open = true) => {
    l.show(h, w, open);
    l.step(0);
    return l.see(/^Corral jackets$/).length;
  };
  const fast = line("six", 6),
    small = line("double", 2);
  assert.ok(count(fast, 11) > count(small, 11));
  assert.ok(count(small, 11) > count(small, 17));
  assert.ok(count(fast, 9) > count(fast, 20));
  const noon = count(fast, 12);
  fast.lifts.update({ night: true, hour: 12, reported: () => true });
  fast.step(0);
  assert.ok(fast.see(/^Corral jackets$/).length < noon);
  assert.ok(Math.abs(count(fast, 11) - count(fast, 11.05)) <= 1);
  assert.equal(count(fast, 10, 0), 0);
  assert.equal(count(small, 10, 3), count(fast, 17, 3));
  assert.ok(count(small, 10, 10) > count(fast, 10, 3));
  assert.equal(count(fast, 11, 8, false), 0);
  assert.equal(fast.see(/^Passenger/).length, 0);
});
for (const vehicle of ["quad", "gondola"])
  test(vehicle + " boards, carries and releases on the uphill leg only", () => {
    const { step, show, see } = line(vehicle);
    let incoming = false,
      riding = false,
      departed = false;
    for (let t = 0; t < 36000; t += 125) {
      step(t);
      const people = see(/^Passenger torso/);
      incoming ||= people.some((p) => p.x < 0 && p.z > 5);
      departed ||= people.some((p) => p.x > 337 && p.z > 5);
      const seats = see(/^(chair-4|gondola) detail$/);
      const midway = people.filter((p) => p.x > 55 && p.x < 270);
      for (const p of midway) {
        assert.ok(p.z > 5 && p.z < 16);
        assert.ok(
          seats.some(
            (s) =>
              Math.abs(s.x - p.x) < 3 &&
              Math.abs(s.z - p.z) < 5 &&
              s.y - p.y > 6 &&
              s.y - p.y < 12,
          ),
        );
        riding = true;
      }
    }
    assert.ok(
      incoming && riding && departed,
      JSON.stringify({ incoming, riding, departed }),
    );
    const frozen = see(/^Passenger/);
    step(35875);
    assert.deepEqual(see(/^Passenger/), frozen);
    show(11, null, false);
    step(35875);
    assert.deepEqual(see(/^Passenger/), []);
    show();
    step(35875);
    assert.ok(see(/^Passenger/).length);
  });
test("detailed riders are the closest visible carvers, with snow spray and both types of equipment", () => {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(85, 2, 1, 5000);
  const trails = Array.from({ length: 22 }, (_, i) => ({
    id: String(i),
    type: "trail",
    path: [
      [-420, 10 * i],
      [420, 10 * i],
    ],
  }));
  const state = { layers: { trails: true } },
    layer = skiers(
      scene,
      { trails, ops: operations() },
      (x) => -x * 0.1,
      state,
    );
  function draw(x, y) {
    camera.position.set(x, y, 100);
    camera.lookAt(x, 0, 100);
    camera.updateMatrixWorld();
    layer.tick(3500, camera, y, true);
    return poses(scene, /^Carver torso/);
  }
  const near = draw(0, 185);
  assert.ok(near.length >= 15 && near.length <= 35);
  assert.ok(poses(scene, /^Carver spray/).length);
  for (const name of [/^Carver skis/, /^Carver board/])
    assert.ok(poses(scene, name).length);
  const distant = poses(scene, /^Silhouette/);
  assert.ok(distant.length);
  assert.ok(
    Math.max(...near.map((p) => p.distanceTo(camera.position))) <=
      Math.min(...distant.map((p) => p.distanceTo(camera.position))) + 4,
  );
  assert.deepEqual(draw(0, 360), []);
  assert.ok(poses(scene, /^Silhouette/).length);
  assert.deepEqual(draw(0, 1500), []);
  assert.equal(layer.visible, false);
});
test("a close orbit swaps detailed trees even at constant range", () => {
  const grove = forest(
    arrange([
      [650, 0, 0, 30],
      [700, 0, 0, 40],
      [-650, 0, 0, 35],
    ]),
    { getExtension: () => null },
  );
  const count = (x) => {
    grove.thin(new T.Vector3(x, 25, 0), new T.Vector3());
    return grove.hero.children.reduce(
      (n, { geometry }) => n + geometry.instanceCount,
      0,
    );
  };
  assert.equal(count(650), 2);
  assert.equal(count(-650), 1);
  assert.equal(count(3500), 0);
});

test("a rider crosses the load line, travels with one chair, then glides beyond the top", () => {
  const { step, see } = line();
  let last,
    along = 0;
  for (let t = 0; t < 60000; t += 100) {
    step(t);
    const people = see(/^Passenger torso/);
    if (!last) {
      last = people.find((p) => p.x < 0 && p.z > 8);
      continue;
    }
    const next = people.sort(
      (a, b) => last.distanceToSquared(a) - last.distanceToSquared(b),
    )[0];
    assert.ok(last.distanceTo(next) < 5, "no jump at " + t);
    if (next.x > 35 && next.x < 295) {
      assert.ok(next.x > last.x);
      along += next.x - last.x;
    }
    last = next;
    if (last.x > 345) break;
  }
  assert.ok(last?.x > 345 && along > 245);
});

test("the exit leads to a reported open descent and respects night lighting", async () => {
  const { descents } = await import("../engine/descents.js");
  const trails = [0, 5, 9].map((z, i) => ({
    type: "trail",
    path: [
      [0, z],
      [100, z],
    ],
    id: String(i),
    lit: i === 2,
  }));
  const ops = operations({ today: { lifts: {}, closedTrails: ["0"] } });
  const ends = (style) =>
    descents({ trails, ops }, (x) => -x * 0.1, { style })
      .exits({ x: 10, y: -1, z: 0, dx: 1, dz: 0 })
      .ways.map((way) => way.place(way.reach(way.seconds), {}))
      .map(({ x, z }) => [x > 90, Math.round(z)]);
  assert.deepEqual(ends(1), [
    [true, 5],
    [true, 9],
  ]);
  assert.deepEqual(ends(3), [[true, 9]]);
});

test("the gondola entrance keeps both riders at the door as it advances", () => {
  const { step, see } = line("gondola", 8);
  let last = [],
    pair = false;
  for (let t = 0; t < 5000; t += 25) {
    step(t);
    const now = see(/^Passenger torso/);
    const entering = last.filter((p) => p.x > 0 && p.x < 22);
    pair ||= entering.length >= 2;
    for (const p of entering) {
      assert.ok(
        now.some((q) => q.distanceTo(p) < 2.1),
        "a rider did not jump at " + t,
      );
    }
    last = now;
  }
  assert.ok(pair, "observed both passengers at the entrance");
});

test("riders balance over their boots while skis follow a steep ramp", async () => {
  const { figures } = await import("../engine/astra/riders.js");
  const group = new T.Group();
  const batch = figures(group, "Slope", 1);
  batch.draw(new T.Matrix4().makeRotationZ(-0.8), false, new T.Color());
  batch.finish();
  const pose = (label) => {
    const matrix = new T.Matrix4();
    group.getObjectByName("Slope " + label).getMatrixAt(0, matrix);
    return matrix;
  };
  assert.ok(pose("skis").elements[1] < -0.7);
  assert.ok(pose("torso").elements[5] > 0.88);
});
