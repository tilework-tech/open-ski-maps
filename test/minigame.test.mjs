import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { effects } from "../engine/minigame/effects.js";
import { simulate, surfaceType, trees } from "../engine/minigame/physics.js";

const slope = (x, z) => -z / 2;
function run(height = slope, snow = "Packed", nearby = () => Infinity) {
  return simulate(
    { height, condition: () => snow, nearby, radius: 5000 },
    0,
    0,
  );
}
function travel(s, seconds, input = {}, fps = 60) {
  for (let i = 0; i < fps * seconds; i++) s.advance(1 / fps, input);
  return s;
}
test("gravity follows the fall line in real metres, independent of the display refresh rate", () => {
  const a = travel(run(), 4),
    b = travel(run(), 4, {}, 30);
  assert.ok(a.speed > 12 && a.speed < 18);
  assert.ok(Math.abs(a.angle - 26.565) < 0.01);
  assert.ok(a.drop > 12 && Math.abs(a.drop - a.z / 2) < 0.001);
  assert.ok(Math.abs(a.z - b.z) < 0.001);
  assert.ok(
    travel(
      run(() => 0),
      4,
    ).speed < 1,
  );
});
test("tuck glides farther, braking stops, and reset returns to the drop", () => {
  const a = travel(run(), 7),
    b = travel(run(), 7, { tuck: true });
  assert.ok(b.z > a.z);
  travel(b, 4, { brake: true });
  assert.equal(b.speed, 0);
  b.reset();
  assert.equal(b.drop, 0);
  assert.equal(b.z, 0);
});
test("snow reports, grooming wear and missing measurements have distinct simulation results", () => {
  assert.equal(surfaceType(0, 0, undefined, undefined), "Packed");
  assert.equal(surfaceType(1, 0.1, 0, 35), "Fresh Corduroy");
  assert.equal(surfaceType(1, 0.94, 0, 35), "Icy");
  assert.equal(surfaceType(0, 0, 8, 30), "Powder");
  assert.equal(surfaceType(0, 0, 0, 4), "Icy");
});
test("carving right bites on corduroy and slides on ice, powder slows a straight descent", () => {
  const carve = (type) =>
    travel(travel(run(slope, type), 4), 0.75, { turn: 1 });
  const ski = carve("Fresh Corduroy"),
    ice = carve("Icy");
  assert.ok(ski.x < ice.x && ice.x < 0);
  assert.ok(travel(run(slope, "Powder"), 8).speed < travel(run(), 8).speed);
});
test("steep planes keep contact but convex lips release along the tangent and absorb landing", () => {
  const plane = travel(
    run((x, z) => -z),
    3,
  );
  assert.ok(plane.angle > 34 && !plane.air);
  const s = run((x, z) => slope(x, z) - Math.max(0, z - 25) * 0.7);
  for (let i = 0; i < 300 && s.z < 26; i++) {
    s.advance(1 / 60, {});
    if (s.air) break;
  }
  assert.ok(
    s.air && s.vy < 0 && s.y > slope(0, s.z) - 0.7 * Math.max(0, s.z - 25),
  );
  travel(s, 4);
  assert.ok(!s.air && s.speed > 0);
});
test("ollie leaves the surface, can spin in air and lands", () => {
  const s = travel(run(), 2);
  s.advance(1 / 30, { jump: true });
  travel(s, 0.25, { turn: 1 });
  assert.ok(s.air && s.spin && s.y > slope(s.x, s.z));
  travel(s, 2);
  assert.ok(!s.air);
});
test("a trunk at the side is a near miss, a direct hit tumbles once then recovers", () => {
  const near = trees({
    places: new Float32Array([2, 0, 8, 12, 0, 0, 18, 10, 0, 0, 0, 0]),
    blocks: [{ start: 0, trees: 2 }],
  });
  assert.equal(near(0, 8), 2);
  const s = run(slope, "Packed", near);
  let passed = false;
  for (let i = 0; i < 300 && !s.crash; i++) {
    s.advance(1 / 60, {});
    passed ||= s.whoosh > 0;
  }
  assert.ok(passed && s.crash > 0 && Math.abs(s.z - 18) < 1);
  travel(s, 1.5);
  assert.ok(!s.crash && s.speed > 0);
  travel(s, 2);
  assert.ok(s.z > 23 && !s.crash);
});

test("a rider can push across a level summit to reach the fall line", () => {
  const s = travel(
    run((x, z) => -Math.max(0, x - 3) / 2),
    4,
    { tuck: true },
  );
  assert.ok(s.x > 3 && s.drop > 0);
});
test("a tap shorter than one physics step still launches", () => {
  const s = run();
  s.advance(0.001, { jump: true });
  s.advance(0.05, {});
  assert.ok(s.air);
});

test("the headlamp stays on a narrow crest when the rider turns across the survey grid", () => {
  const ground = (x, z) => Math.max(0, 1 - Math.abs(x - 8) - Math.abs(z - 9)),
    scene = new T.Scene(),
    snow = effects(scene, ground, { position: new T.Vector3(0, 1, 0) }),
    s = run(() => 0);
  s.heading = -0.72;
  snow.frame(s, 1 / 60, true, false);
  scene.updateMatrixWorld();
  const ray = new T.Raycaster(new T.Vector3(8, 3, 9), new T.Vector3(0, -1, 0));
  const lit = ray.intersectObjects(scene.children.filter((o) => o.visible));
  assert.ok(lit.some(({ point }) => point.y >= 1 && point.y < 1.1));
});

test("new survey heights support the rider immediately and leave a jump in flight", () => {
  let rise = 0;
  const s = run((x, z) => rise - z / 2);
  rise = 0.4;
  s.contact();
  assert.equal(s.y, rise);
  s.advance(0.1, { jump: true });
  assert.ok(s.air);
  const y = s.y;
  rise = 0.3;
  s.contact();
  assert.equal(s.y, y);
});

test("snow effects leave room for the mountain and rider within the geometry budget", () => {
  const scene = new T.Scene();
  effects(scene, () => 0, { position: new T.Vector3(0, 1, 0) });
  const buffers = new Set();
  scene.traverse(({ geometry }) => {
    if (!geometry) return;
    if (geometry.index) buffers.add(geometry.index.array);
    for (const field of Object.values(geometry.attributes))
      buffers.add(field.array);
  });
  let bytes = 0;
  for (const buffer of buffers) bytes += buffer.byteLength;
  assert.ok(bytes < 400000, `Snow geometry uses ${bytes} bytes`);
});
