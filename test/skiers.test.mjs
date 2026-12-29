import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { operations } from "../engine/operations.js";
import { skiers } from "../engine/skiers.js";

const slope = (x, z) => -0.3 * x + 0.05 * z;
const run = {
  type: "trail",
  id: "run",
  difficulty: "easy",
  path: [
    [-240, 0],
    [-30, 0],
    [-30, 0],
    [240, 0],
  ],
};

function mountain(trails = [run], height = slope) {
  const scene = new T.Scene(),
    ops = operations(),
    state = { layers: { trails: true }, style: 1, previous: false },
    camera = new T.PerspectiveCamera(60, 2, 1, 5000),
    riders = skiers(scene, { trails, ops }, height, state);
  function view(time = 0, range = 600) {
    camera.position.set(0, range, 0);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    riders.tick(time, camera, range, true);
    const poses = [];
    scene.traverseVisible((mesh) => {
      if (!mesh.isInstancedMesh) return;
      for (let i = 0; i < mesh.count; i++) {
        const m = new T.Matrix4();
        mesh.getMatrixAt(i, m);
        poses.push(new T.Vector3().setFromMatrixPosition(m));
      }
    });
    return poses.sort((a, b) => a.x - b.x);
  }
  function report(closedTrails, unreportedTrails) {
    const now = new Date();
    assert.ok(
      ops.use(
        {
          fetchedAt: now.toISOString(),
          today: { lifts: {}, closedTrails, unreportedTrails },
        },
        now,
      ),
    );
  }
  return { view, report, state, camera, riders };
}

test("either path direction produces the same downhill turns on the snow", () => {
  const { view } = mountain();
  const reverse = mountain([{ ...run, path: run.path.toReversed() }]);
  const start = view();
  assert.ok(start.length > 1);
  assert.deepEqual(reverse.view(), start);
  const end = view(100);
  for (const p of start) {
    assert.ok(Math.abs(p.y - slope(p.x, p.z)) < 0.2);
    assert.ok(Math.abs(p.z) <= 6);
    if (p.x > 230) continue;
    assert.ok(end.some((q) => q.x > p.x && q.x < p.x + 2 && q.z !== p.z));
  }
});

test("a net downhill run with a sustained climb has no riders on the climb", () => {
  const { view } = mountain(
    [run],
    (x) => x * 0.3 - 0.8 * Math.sign(x) * Math.max(0, Math.abs(x) - 80),
  );
  for (let t = 0; t < 12000; t += 500) {
    const points = view(t);
    assert.ok(points.length);
    assert.ok(points.every((p) => Math.abs(p.x) > 65));
  }
});

test("only downhill resort lines carry riders", () => {
  for (const extra of [
    { type: "offmap" },
    { type: "cutback" },
    { area: true },
    { retired: true },
    { outOfService: "retired" },
    {
      path: [
        [0, 0],
        [0, 0],
      ],
    },
    {
      path: [
        [0, 0],
        [10, 60],
      ],
    },
  ])
    assert.deepEqual(mountain([{ ...run, ...extra }]).view(), []);
});

test("live reports, replay, trail visibility and night lighting apply even when paused", () => {
  const { view, state, report } = mountain([{ ...run, lit: true }]);
  state.style = 3;
  report([], []);
  assert.ok(view().length);
  state.layers.trails = false;
  assert.deepEqual(view(), []);
  state.layers.trails = true;
  report(["run"], []);
  assert.deepEqual(view(), []);
  report([], ["run"]);
  assert.deepEqual(view(), []);
  report([], undefined);
  assert.deepEqual(view(), []);
  report([], []);
  assert.ok(view().length);
  state.previous = true;
  assert.deepEqual(view(), []);
  const dark = mountain();
  dark.state.style = 3;
  assert.deepEqual(dark.view(), []);
});

test("overview and off-camera riders cost no draws, and a frozen clock holds the pose", () => {
  const { view, riders, camera } = mountain();
  assert.deepEqual(view(0, 1400), []);
  assert.ok(view(0, 1350).length);
  const start = view(200);
  assert.ok(start.length);
  assert.equal(riders.tick(200, camera, 600, false), false);
  assert.deepEqual(view(200), start);
  assert.notDeepEqual(view(1200), start);
  camera.lookAt(0, 900, 0);
  camera.updateMatrixWorld();
  riders.tick(1200, camera, 600, true);
  assert.equal(riders.visible, false);
  assert.deepEqual(view(1300, 2400), []);
});
