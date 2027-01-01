import test from "node:test";
import assert from "node:assert/strict";
import { groundColors } from "../engine/palette.js";
import { downhill, water } from "../engine/water.js";

test("flow follows the drop even when the survey line starts in the valley", () => {
  const path = [
      [0, 30],
      [15, 20],
      [0, 10],
    ],
    height = (_, z) => 100 - z;
  assert.deepEqual(downhill(path, height), [
    [0, 10],
    [15, 20],
    [0, 30],
  ]);
  assert.deepEqual(downhill(path.toReversed(), height), path.toReversed());
  assert.deepEqual(
    downhill(path, () => 0),
    path,
  );
});

test("ripples wake close water but let the terrain rest on dry ground and at overview", () => {
  const surface = water({
    radius: 2000,
    height: (x) => x,
    water: [
      {
        path: [
          [-1000, 0],
          [1000, 0],
        ],
      },
      {
        lake: true,
        path: [
          [-500, 500],
          [500, 500],
          [500, 1400],
          [-500, 1400],
        ],
      },
    ],
  });
  const tick = (clock, x, z, distance) =>
    surface.tick(clock, { x, z }, distance);
  assert.equal(tick(1000, 0, 0, 8000), false);
  assert.equal(tick(2000, 0, -1100, 80), false);
  assert.equal(tick(3000, 0, 0, 80), true);
  assert.equal(tick(3000, 0, 0, 80), false);
  assert.equal(tick(4000, 0, 950, 80), true);
  surface.dispose();
});

test("morning casts a warmer horizon than noon but keeps the ridges distinct", () => {
  const noon = groundColors(1, { time: "Midday" }),
    morning = groundColors(1, { time: "Morning" });
  assert.ok(morning.haze[0] > noon.haze[0] && morning.haze[2] < noon.haze[2]);
  assert.ok(morning.haze[0] > morning.distant[0] + 0.25);
});
