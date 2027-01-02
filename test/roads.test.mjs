import test from "node:test";
import assert from "node:assert/strict";
import { shapeWater } from "../engine/channels.js";
import { crossings, deckSurface } from "../engine/bridges.js";
import { invented, load } from "./packs.mjs";

const across = (z) => ({
  path: [
    [-80, z],
    [80, z],
  ],
});
const creek = (x) => ({
  path: [
    [x, -160],
    [x, 160],
  ],
});
function spans(water, roads = [across(0)], trails = [across(60)]) {
  const pack = { ...invented, water, roads, trails };
  return crossings(pack, shapeWater(pack));
}

test("roads and runs span open water even when paths split or double back beside each other", () => {
  const pieces = spans(
    [creek(0)],
    [
      {
        path: [
          [-80, 0],
          [0, 0],
          [0, 0],
        ],
      },
      {
        path: [
          [0, 0],
          [80, 0],
        ],
      },
    ],
    [across(60), across(62)],
  );
  assert.equal(pieces.length, 2);
  for (const ski of [false, true]) {
    const b = pieces.find((s) => s.ski === ski);
    assert.ok(Math.abs(b.x) < 1 && Math.abs(b.z - (ski ? 60 : 0)) < 3);
    assert.ok(b.length > 8 && b.length < 24 && Math.abs(b.dx) > 0.99);
  }
});
test("ice over groomed streams, culverts, lakes and runs mapped as areas get no deck", () => {
  assert.deepEqual(
    spans([{ ...creek(0), kind: "stream", underground: true }]),
    [],
  );
  assert.deepEqual(spans([{ ...creek(0), kind: "stream" }], []), []);
  assert.deepEqual(spans([creek(0)], [], [{ ...across(0), area: true }]), []);
  assert.deepEqual(
    spans([
      {
        lake: true,
        path: [
          [-20, -20],
          [20, -20],
          [20, 20],
          [-20, 20],
        ],
      },
    ]),
    [],
  );
});
test("a skew crossing reaches both banks, using mapped widths and outlined channels", () => {
  const diagonal = {
    path: [
      [-70, -70],
      [70, 70],
    ],
  };
  const [b] = spans(
    [{ ...creek(0), kind: "river", width_m: 18 }],
    [diagonal],
    [],
  );
  assert.ok(b.length > 18 * Math.SQRT2 && b.length < 50);
  const [channel] = spans(
    [
      {
        lake: true,
        kind: "river",
        path: [
          [-15, -150],
          [15, -150],
          [15, 150],
          [-15, 150],
        ],
      },
    ],
    [across(0)],
    [],
  );
  assert.ok(Math.abs(channel.x) < 1 && channel.length > 30);
});
for (const slug of ["whistler-blackcomb", "vail", "killington", "breckenridge"])
  test("crossings follow visible waterways on " + slug, () => {
    const pack = load(slug),
      all = crossings(pack, shapeWater(pack));
    assert.ok(all.some((b) => !b.ski));
    if (slug !== "breckenridge") assert.ok(all.some((b) => b.ski));
    for (const b of all) {
      assert.ok(Number.isFinite(pack.height(b.x, b.z)));
      assert.ok(Math.abs(Math.hypot(b.dx, b.dz) - 1) < 1e-6);
      assert.ok(b.length > 0 && Number.isFinite(b.length));
    }
  });

test("a skier and the marked run stay above the stream bed between the banks", () => {
  const span = { x: 0, z: 0, dx: 1, dz: 0, length: 20, ski: true };
  const points = new Float32Array(8);
  const floor = deckSurface(
    [span],
    (x) => Math.min(6, 0.6 * Math.abs(x)),
    points,
  );
  assert.ok(floor(0, 0) >= 6);
  assert.ok(Math.abs(points[1] - floor(0, 0)) < 0.02);
  assert.equal(floor(0, 15), 0);
  assert.equal(floor(-15, 0), 6);
});

test("overlapping spans on the same route reach the outer banks once", () => {
  const all = spans([creek(-6), creek(6)], [across(0)], []);
  assert.equal(all.length, 1);
  assert.ok(all[0].length >= 24);
});
test("a rise between the banks stays below the ski deck", () => {
  const span = { x: 0, z: 0, dx: 1, dz: 0, length: 20, ski: true };
  const floor = deckSurface(
    [span],
    (x) => Math.max(0, 2 - 0.2 * Math.abs(x)),
    new Float32Array(),
  );
  assert.ok(floor(0, 0) > 2.1);
});
