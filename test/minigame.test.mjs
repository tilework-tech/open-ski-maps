import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { effects } from "../engine/minigame/effects.js";
import { simulate, surfaceType, trees } from "../engine/minigame/physics.js";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { mountain } from "../engine/minigame/mountain.js";
import { drawnGround } from "../engine/lines.js";
import { invented } from "./packs.mjs";
import { EXAGGERATION, DETAIL } from "../engine/pack.js";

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

test("warm carving on a mountain with ground, grooming and trees allocates no bytes", () => {
  const log = execFileSync(
    process.execPath,
    [
      "--expose-gc",
      "--trace-gc-nvp",
      "--no-concurrent-recompilation",
      fileURLToPath(new URL("minigame-warm.mjs", import.meta.url)),
    ],
    { encoding: "utf8", maxBuffer: 8e6 },
  );
  const batches = [...log.matchAll(/\bgc=([a-z]+).*?\ballocated=(\d+)/g)].slice(
    -3,
  );
  assert.equal(batches.length, 3);
  for (const [, kind, bytes] of batches) {
    assert.notEqual(kind, "s", "unexpected scavenge");
    assert.equal(+bytes, 0, "bytes allocated between forced collections");
  }
});

test("firm snow keeps its glint after the rider crosses into powder", () => {
  const scene = new T.Scene(),
    sun = new T.DirectionalLight(),
    snow = effects(scene, () => 0, sun),
    s = run(() => 0);
  s.speed = 18;
  s.lean = 0.8;
  s.snow = "Icy";
  snow.frame(s, 1 / 30, false, false);
  s.z++;
  snow.frame(s, 1 / 30, false, false);
  const track = scene.children.find((o) => o.material.name === "Tracks");
  s.snow = "Powder";
  s.z++;
  snow.frame(s, 1 / 30, false, false);
  const uv = track.geometry.attributes.uv;
  assert.ok(uv.getY(0) > uv.getY(8));
  assert.equal(uv.getY(0), uv.getY(2));
});

test("roost follows the sun, warms at night and billows more in powder than on ice", () => {
  const scene = new T.Scene(),
    sun = new T.DirectionalLight(),
    snow = effects(scene, () => 0, sun),
    s = run(() => 0);
  const plume = scene.children.find((o) => o.isPoints);
  s.speed = 20;
  s.lean = 1;
  s.snow = "Icy";
  sun.position.set(3, 4, 0);
  snow.frame(s, 1 / 30, false, false);
  const { uniforms } = plume.material;
  assert.ok(
    uniforms.sun?.value.distanceTo(sun.position.clone().normalize()) < 1e-6,
  );
  const fine = plume.geometry.drawRange.count;
  snow.clear();
  s.snow = "Powder";
  sun.position.x = -3;
  snow.frame(s, 1 / 30, false, false);
  assert.ok(uniforms.sun.value.x < 0);
  assert.ok(plume.geometry.drawRange.count > fine);
  snow.frame(s, 1 / 30, true, false);
  assert.ok(uniforms.tint.value.r > uniforms.tint.value.b);
});

test("the physics probe agrees with drawn triangles, streamed lift and the visible takeoff", () => {
  const scene = new T.Scene(),
    ramp = new T.InstancedMesh(
      new T.BoxGeometry(),
      new T.MeshBasicMaterial(),
      1,
    );
  ramp.name = "takeoff";
  ramp.visible = false;
  scene.add(ramp);
  const ground = drawnGround(invented);
  let upload;
  const tile = new Int16Array(DETAIL.tile ** 2).fill(50);
  const terrain = mountain({
    scene,
    pack: invented,
    state: { layers: {} },
    land: {
      snow: { covers: () => false, uniforms: { skied: { value: 0 } } },
      forest: { places: [], blocks: [] },
      fine: {
        observe(fn) {
          upload = fn;
          return { count: 1, disc: new T.Vector3(0, 0, 10), share: () => 1 };
        },
      },
    },
  });
  upload(0, 0, tile);
  const s = simulate(terrain, 0, 0);
  for (const [x, z] of [
    [0.1, 0.3],
    [25, 21],
    [-22, 15],
    [31, 37],
    [-19, 12],
  ]) {
    s.x = x;
    s.z = z;
    s.contact();
    assert.ok(
      Math.abs(
        s.y * EXAGGERATION - ground(x, z) - (Math.hypot(x, z) < 10 ? 0.5 : 0),
      ) < 1e-7,
    );
  }
  ramp.visible = true;
  ramp.setMatrixAt(0, new T.Matrix4().makeTranslation(0, ground(0, 0), 0));
  s.x = s.z = 0;
  s.contact();
  assert.ok(Math.abs(s.y * EXAGGERATION - ground(0, 0) - 3.95) < 1e-4);
});

test("light carving carries partial emissions between high refresh frames", () => {
  const scene = new T.Scene(),
    snow = effects(scene, () => 0, new T.DirectionalLight()),
    s = run(() => 0);
  s.speed = 5;
  s.lean = 0.25;
  s.snow = "Corduroy";
  for (let i = 0; i < 120; i++) snow.frame(s, 1 / 120, false, false);
  const plume = scene.children.find((o) => o.isPoints);
  assert.ok(plume.geometry.drawRange.count >= 69);
});

test("a ski bridge follows the four deck bays and its cross slope only inside the rails", () => {
  const scene = new T.Scene(),
    bridge = new T.Mesh();
  bridge.name = "Ski bridges";
  const h = 1000;
  for (const [key, data] of Object.entries({
    ends: [-20, 0, 20, 0],
    turn: [h + 2, h + 3, h + 1, 0.08],
    run: [0, 40, h, h],
  }))
    bridge.geometry.setAttribute(key, new T.Float32BufferAttribute(data, 4));
  scene.add(bridge);
  const { ground } = mountain({
    scene,
    pack: invented,
    land: { forest: { blocks: [] } },
  });
  assert.ok(Math.abs(ground(5, 2) - (h + 2 + 0.16 + 0.21)) < 1e-6);
  assert.equal(ground(5, 6), drawnGround(invented)(5, 6));
});

test("the rider follows both packed terrain diagonals when the rendered mesh arrives", () => {
  const pack = { size: 3, spacing: 1, radius: 1, mountain: { elevation: {} } };
  const terrain = mountain({
    pack,
    scene: new T.Scene(),
    land: { forest: { blocks: [] } },
  });
  pack.drawn = {
    levels: new Uint16Array([11, 20, 24, 8, 13, 60, 78, 16, 28]),
    rise: [0.25, -8],
  };
  const expected = drawnGround(pack);
  for (const x of [-1.1, -0.75, -0.33, 0.06, 0.63, 1.1])
    for (const z of [-1, -0.52, 0.34, 0.83, 1])
      assert.ok(Math.abs(terrain.ground(x, z) - expected(x, z)) < 1e-9);
});
