import test from "node:test";
import assert from "node:assert/strict";
import { occluder } from "../engine/occlusion.js";
import { createPack } from "../engine/pack.js";
import { resort } from "./fixtures/resort.mjs";
import { load } from "./packs.mjs";

// The plain rule: march toward the eye in steps of about 45 m.
function march({ height, radius }, eye, point) {
  const dx = eye.x - point.x,
    dz = eye.z - point.z,
    dy = eye.y - point.y,
    steps = Math.ceil(Math.hypot(dx, dz) / 45);
  for (let n = 1; n < steps; n++) {
    const t = n / steps,
      x = point.x + t * dx,
      z = point.z + t * dz;
    if (Math.max(Math.abs(x), Math.abs(z)) > radius) break;
    if (height(x, z) > point.y + dy * t + 8) return true;
  }
  return false;
}
// Two packs with different grid sizes and vertical ranges.
for (const [name, pack] of [
  ["the invented resort", createPack(resort())],
  ["a real mountain", load("killington")],
])
  test(`hidden trail points on ${name} match the full terrain march`, () => {
    const { height, radius: r } = pack,
      blocked = occluder(pack);
    const points = pack.trails
      .concat(pack.offmap)
      .flatMap((f) => f.path)
      .filter((_, i, all) => all.length < 400 || i % 5 === 0)
      .map(([x, z]) => ({ x, y: height(x, z), z }));
    let hidden = 0,
      total = 0;
    for (const [u, up, w] of [
      [0.38, 900, -0.55],
      [0.3, 340, -0.28],
      [-0.19, 260, 0.45],
      [0.23, 9400, 0],
      [1.19, 5200, -0.52],
      [0.53, 60, -0.77],
      [-0.98, 25, 0.98],
      [-0.14, 30, 0.1],
      [2.5, 300, 0.03],
      [0, 21, 0],
    ]) {
      const eye = { x: u * r, y: height(u * r, w * r) + up, z: w * r };
      for (const p of points) {
        const expected = march(pack, eye, p);
        assert.equal(blocked(eye, p), expected, JSON.stringify({ eye, p }));
        hidden += expected;
        total++;
      }
    }
    assert.ok(hidden > total * 0.05 && hidden < total * 0.95, "both cases");
  });

test("steep uphill rays still see a ridge beyond the first clear valley", () => {
  const size = 129,
    spacing = 10,
    dem = new Uint16Array(size * size);
  for (let row = 0; row < size; row++) dem[row * size + 96] = 180;
  const hides = occluder({ dem, size, spacing, demScale: 1, datum: 0 });
  const point = { x: 5, y: 0, z: 0 };
  // The seventh step lands just short of the ridge crest.
  for (const z of [0, 1, -1]) {
    assert.ok(hides({ x: 904, y: 700, z }, point));
    assert.ok(!hides({ x: 904, y: 880, z }, point));
  }
});

test("shallow climbs past shared tile corners match the full march in every direction", () => {
  const pack = load("whistler-blackcomb"),
    hides = occluder(pack);
  let hidden = 0,
    total = 0;
  for (const x of [-1580, 20, 1620])
    for (const z of [-780, 20, 820]) {
      const point = { x, y: pack.height(x, z), z };
      for (const dx of [-3200, 0, 3200])
        for (const dz of [-3200, 0, 3200]) {
          if (!dx && !dz) continue;
          for (const grade of [0.1249, 0.125, 0.1999, 0.2, 0.4]) {
            const eye = {
              x: x + dx,
              y: point.y + grade * (Math.abs(dx) + Math.abs(dz)),
              z: z + dz,
            };
            const expected = march(pack, eye, point);
            assert.equal(
              hides(eye, point),
              expected,
              JSON.stringify({ eye, point }),
            );
            hidden += expected;
            total++;
          }
        }
    }
  assert.ok(hidden && hidden < total);
});
