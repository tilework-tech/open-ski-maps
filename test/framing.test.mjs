import test from "node:test";
import assert from "node:assert/strict";
import { PerspectiveCamera, Vector3 } from "three";
import { frameFeature } from "../engine/navigation.js";
import { invented, load, slugs } from "./packs.mjs";

const subjects = [
  ["the invented resort", () => invented],
  ...slugs.map((s) => [s, () => load(s)]),
];
for (const [name, open] of subjects) {
  test("Full fits every mapped vertex on " + name, () => {
    const { height, trails, lifts } = open();
    for (const camera of screens())
      for (const f of [...trails, ...lifts]) {
        const [focus, eye] = frameFeature(f, "Full", height, camera);
        camera.position.copy(eye);
        camera.lookAt(focus);
        camera.updateMatrixWorld();
        for (const [x, z] of f.path) {
          const p = new Vector3(x, height(x, z), z).project(camera);
          assert.ok(
            Math.abs(p.x) < 0.8 && Math.abs(p.y) < 0.8 && p.z > 0 && p.z < 1,
            f.name,
          );
        }
      }
  });
  test("Top and Bottom reach the right ends on " + name, () => {
    const { height, trails, lifts } = open();
    // An area has no top or bottom, so its card offers neither.
    for (const camera of screens())
      for (const f of [...trails.filter((t) => !t.area), ...lifts]) {
        const [high, low] = [f.path.at(-1), f.path[0]].sort(
          (a, b) => height(...b) - height(...a),
        );
        for (const [action, [x, z]] of [
          ["Top", high],
          ["Bottom", low],
        ]) {
          const [focus, eye] = frameFeature(f, action, height, camera);
          assert.ok(Math.hypot(focus.x - x, focus.z - z) < 30, f.name);
          assert.ok(eye.distanceTo(focus) > 40, f.name);
        }
      }
  });
}
function screens() {
  return [
    [1440, 940, 36],
    [390, 844, 53],
  ].map(([w, h, fov]) => new PerspectiveCamera(fov, w / h, 4, 34000));
}
test("the ground never hides a lift station from its own view", () => {
  const lift = {
    type: "lift",
    path: [
      [5, 0],
      [800, 0],
    ],
  };
  const grounds = {
    // The lift climbs one side from the creek, and the other side is as steep.
    "a narrow valley": (x) => 1000 + Math.abs(x) * 0.9,
    // A spur stands between the station and the eye.
    "a spur": (x) =>
      1000 + Math.max(0, x) * 0.4 + 45 * Math.exp(-(((x + 60) / 18) ** 2)),
  };
  for (const [place, ground] of Object.entries(grounds))
    for (const aspect of [390 / 844, 1440 / 900])
      for (const action of ["Bottom", "Top"]) {
        const cam = new PerspectiveCamera(43, aspect),
          [target, eye] = frameFeature(lift, action, ground, cam);
        for (let t = 0.2; t <= 1; t += 0.05) {
          const at = target.clone().lerp(eye, t);
          assert.ok(
            at.y > ground(at.x),
            `${place}, ${action} at ${aspect.toFixed(2)}: ${t.toFixed(2)}`,
          );
        }
        assert.ok(eye.y - ground(eye.x) >= 25, place + ", " + action);
      }
});
