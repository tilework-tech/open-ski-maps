import test from "node:test";
import assert from "node:assert/strict";
import { crests, scattering } from "../engine/volumetrics.js";
test("only exposed high crests shed sunlit mist", () => {
  const mountain = (height) => ({
    radius: 2000,
    base: 400,
    datum: 400,
    vertical: 800,
    height,
  });
  assert.equal(
    crests(mountain(() => 1200)).length,
    0,
    "no plumes over a plateau",
  );
  assert.equal(
    crests(mountain((x, z) => 200 - 0.4 * Math.abs(x))).length,
    0,
    "keep the valley clear",
  );
  const ridge = crests(mountain((x, z) => 1150 - 0.45 * Math.abs(x)));
  assert.ok(ridge.length > 1);
  assert.ok(ridge.every(([x]) => Math.abs(x) < 150));
});

test("low sun lights mountain air, moonlight is fainter, diffuse light and midday stay clear", () => {
  const glow = (time, values = {}) =>
    scattering({ time, cloudiness: 0, overhead: 0, ...values });
  for (const time of ["Golden Hour", "Morning", "Night"]) {
    assert.ok(glow(time) > 0);
    assert.equal(glow(time, { diffuse: true }), 0);
    assert.ok(glow(time, { overhead: 0.9 }) < glow(time));
  }
  assert.equal(glow("Midday"), 0);
  assert.ok(glow("Night") < glow("Golden Hour"));
});
