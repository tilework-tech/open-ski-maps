import test from "node:test";
import assert from "node:assert/strict";
import { groundColors } from "../engine/palette.js";
import { DirectionalLight } from "three";
import { BUNDLE, downhill, shapeWater } from "../engine/channels.js";
import { contains } from "../engine/geometry.js";
import { createPack } from "../engine/pack.js";
import { water } from "../engine/water.js";
import { resort } from "./fixtures/resort.mjs";
import { load, slugs } from "./packs.mjs";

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

/** The pieces of some blocks, as places in meters. */
const read = ({ pieces }, blocks) =>
  blocks.flatMap(({ first, bundles }) =>
    Array.from({ length: bundles * BUNDLE }, (_, k) => {
      const at = (first * BUNDLE + k) * 8;
      return pieces[at + 6]
        ? [Array.from(pieces.subarray(at, at + 6), (v) => v / 2)]
        : [];
    }).flat(),
  );
const size = ([[a, b], [c, d], [e, f]]) =>
  Math.abs((c - a) * (f - b) - (e - a) * (d - b)) / 2;

test("triangles fill a bent pond exactly, also when its outline runs backward", () => {
  const bay = [
    [4, -100],
    [100, -100],
    [100, 100],
    [4, 100],
    [4, 10],
    [18, 10],
    [18, -10],
    [4, -10],
  ];
  for (const path of [bay, bay.toReversed(), [...bay, bay[0]]]) {
    const made = shapeWater({
      radius: 2000,
      height: () => 0,
      water: [{ lake: true, path }],
    });
    const triangles = read(made, made.sets.ponds).map(([a, b, c, d, e, f]) => [
      [a, b],
      [c, d],
      [e, f],
    ]);
    const area = triangles.reduce((sum, t) => sum + size(t), 0);
    assert.equal(area, 96 * 200 - 14 * 20);
    // Nothing covers the spit of land.
    for (const t of triangles) {
      const x = (t[0][0] + t[1][0] + t[2][0]) / 3,
        z = (t[0][1] + t[1][1] + t[2][1]) / 3;
      assert.ok(x > 18 || Math.abs(z) > 10, [x, z] + " is land");
    }
  }
});

test("a stream ends where it enters a lake", () => {
  const made = shapeWater({
    radius: 2000,
    height: (x) => -x,
    water: [
      {
        path: [
          [-300, 0],
          [300, 0],
        ],
      },
      {
        lake: true,
        path: [
          [0, -200],
          [400, -200],
          [400, 200],
          [0, 200],
        ],
      },
    ],
  });
  const ends = read(made, made.sets.streams).map(([a, , b]) => Math.max(a, b));
  assert.ok(Math.max(...ends) >= 0, "it reaches the shore");
  assert.ok(Math.max(...ends) <= 30, "and not the far side");
});

test("streams keep their course and stay small on the wettest maps", () => {
  for (const slug of ["hatley-pointe", "thunder-ridge", "mount-dufour"].filter(
    (s) => slugs.includes(s),
  )) {
    const pack = load(slug),
      made = shapeWater(pack),
      bytes = made.pieces.byteLength;
    assert.ok(bytes < 1.3e6, `${slug}: ${bytes} bytes`);
    // Look at some points of the map's own lines. Each has a piece beside it.
    const lines = read(made, made.sets.streams),
      away = ([x, z]) =>
        Math.min(
          ...lines.map(([a, b, c, d]) => {
            const [u, v] = [c - a, d - b],
              t = ((x - a) * u + (z - b) * v) / (u * u + v * v);
            return Math.hypot(
              x - a - u * Math.max(0, Math.min(1, t)),
              z - b - v * Math.max(0, Math.min(1, t)),
            );
          }),
        );
    const ponds = pack.water.filter((w) => w.lake);
    const spots = pack.water
      .filter((w) => !w.lake)
      .filter((_, i) => i % 40 === 0)
      .map(({ path }) => path[path.length >> 1])
      .filter((p) => !ponds.some(({ path }) => contains(p, path)));
    assert.ok(spots.length > 1);
    for (const spot of spots)
      assert.ok(away(spot) < 1.5, `${slug} at ${spot}: ${away(spot)} m`);
  }
});

test("ripples wake close water but rest on dry ground and at overview", () => {
  const raw = resort();
  raw.streams.features = [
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
  ];
  const pack = createPack(raw),
    surface = water(pack, shapeWater(pack), {
      uniforms: {},
      sun: new DirectionalLight(),
      pars: "",
      air: "",
    });
  const tick = (clock, x, z, distance) =>
    surface.tick(clock, { x, z }, distance);
  assert.equal(tick(1000, 0, 0, 8000), false);
  assert.equal(tick(2000, 0, -1100, 80), false);
  assert.equal(tick(3000, 0, 0, 80), true);
  assert.equal(tick(3000, 0, 0, 80), false);
  assert.equal(tick(4000, 0, 950, 80), true);
  assert.equal(tick(5000, 0, 950, Infinity), false);
  surface.dispose();
});

test("morning casts a warmer horizon than noon but keeps the ridges distinct", () => {
  const noon = groundColors(1, { time: "Midday" }),
    morning = groundColors(1, { time: "Morning" });
  assert.ok(morning.haze[0] > noon.haze[0] && morning.haze[2] < noon.haze[2]);
  assert.ok(morning.haze[0] > morning.distant[0] + 0.25);
});
