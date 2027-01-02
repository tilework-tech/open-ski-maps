// The light that the ground gets from the sky and from sunlit ground around it.
import test from "node:test";
import assert from "node:assert/strict";
import { prepareTerrain } from "../engine/prepare.js";
import { resort } from "./fixtures/resort.mjs";

const RADIUS = 2000,
  // The map draws heights larger than they are, and lights them that way.
  TALL = 1.55;

/**
 * Light in the shade at places of an invented mountain, as a part of what open
 * flat ground gets there: `sky` from the sky, and `sunny` from sunlit snow
 * around it, for a sun in some direction.
 */
function lightOn(ground, { forest = false } = {}) {
  const raw = resort({}, { ground }),
    { land } = prepareTerrain(raw)(
      new Uint8Array(1024 ** 2).fill(forest ? 255 : 0),
    ),
    { data, size, step } = land.skylight;
  const read = (x, z) => {
    const [i, j] = [x, z].map((v) =>
        Math.max(0, Math.min(size - 1, Math.round((v + RADIUS) / step))),
      ),
      at = 4 * (j * size + i);
    return data.subarray(at, at + 4);
  };
  return {
    data,
    sky: (x, z) => read(x, z)[0] / 255,
    sunny(x, z, toSun) {
      const [, up, east, south] = read(x, z),
        long = Math.hypot(...toSun),
        [a, b, c] = toSun.map((v) => v / long);
      return Math.max(0, (up * b + (east - 128) * a + (south - 128) * c) / 255);
    },
  };
}
const near = (value, wanted, most, what) =>
  assert.ok(Math.abs(value - wanted) < most, `${what}: ${value} for ${wanted}`);

test("open ground, flat or on an even slope, sees the whole sky and no other ground", () => {
  for (const [name, ground] of [
    ["flat", () => 600],
    ["slope", (x) => 1500 + 0.4 * x],
  ]) {
    const light = lightOn(ground);
    // Nothing is known beyond the border, and no shade comes from there.
    for (const [x, z] of [
      [0, 0],
      [-RADIUS, 0],
      [RADIUS, RADIUS],
      [RADIUS, -900],
      [700, -RADIUS],
      [-300, 420],
      [650, -210],
    ]) {
      near(light.sky(x, z), 1, 0.03, name + " sky");
      near(light.sunny(x, z, [0.5, 1, 0.3]), 0, 0.03, name + " bounce");
    }
  }
});

test("the floor of a crater gets what it sees of the sky, and some back from its walls", () => {
  const floor = 150,
    rise = 0.7,
    crater = (x, z) =>
      500 + rise * Math.max(0, Math.min(700, Math.hypot(x, z)) - floor),
    horizon = Math.atan((TALL * rise * (700 - floor)) / 700),
    // From the middle the walls stand equally high on every side.
    seen = Math.cos(horizon) ** 2;
  const snowy = lightOn(crater),
    wooded = lightOn(crater, { forest: true });
  // Needles give little back, so this is close to the sky alone.
  near(wooded.sky(0, 0), seen, 0.1, "sky over a wooded crater");
  assert.ok(wooded.sky(0, 0) > seen - 0.02, "no less than the sky alone");
  // Snow passes light on from wall to wall.
  assert.ok(snowy.sky(0, 0) > wooded.sky(0, 0) + 0.05, "snow is brighter");
  assert.ok(snowy.sky(0, 0) < 0.95, "but less than open ground");
  assert.ok(snowy.sky(1400, 1400) > 0.97, "the plain outside is open");
});

test("the deeper a gully, the darker it is, and its rim stays bright", () => {
  const gully = (deep) =>
      lightOn((x) => 700 - deep * Math.max(0, 1 - Math.abs(x) / 90)),
    lights = [20, 60, 120].map(gully);
  const [shallow, middle, deep] = lights.map((l) => l.sky(0, 0));
  assert.ok(shallow > middle + 0.03, `${shallow} and ${middle}`);
  assert.ok(middle > deep + 0.03, `${middle} and ${deep}`);
  for (const light of lights) assert.ok(light.sky(160, 0) > 0.96);
});

test("the light is the same as when every direction is looked at one by one", (t) => {
  const ground = (x, z) =>
      800 +
      160 * Math.sin(x / 210) * Math.cos(z / 260) +
      90 * Math.sin((x + 2 * z) / 390),
    light = lightOn(ground, { forest: true }),
    high = (x, z) => TALL * ground(x, z);
  /** What a place sees of the sky, from a fine march along 180 directions. */
  const seen = (x, z) => {
    const [u, v] = [
        (high(x - 20, z) - high(x + 20, z)) / 40,
        (high(x, z - 20) - high(x, z + 20)) / 40,
      ],
      long = Math.hypot(u, 1, v),
      [a, b, c] = [u / long, 1 / long, v / long];
    let sum = 0;
    for (let n = 0; n < 180; n++) {
      const turn = ((n + 0.5) * Math.PI) / 90,
        [dx, dz] = [Math.cos(turn), Math.sin(turn)],
        facing = a * dx + c * dz;
      let most = -facing / b;
      for (let d = 10; d < 2600; d += 10) {
        const [p, q] = [x + d * dx, z + d * dz];
        if (Math.max(Math.abs(p), Math.abs(q)) > RADIUS) break;
        most = Math.max(most, (high(p, q) - high(x, z)) / d);
      }
      const from = Math.PI / 2 - Math.atan(most);
      sum +=
        (b * Math.sin(from) ** 2 +
          facing * (from - Math.sin(from) * Math.cos(from))) /
        180;
    }
    return sum;
  };
  let off = 0,
    shade = 0,
    n = 0;
  for (let x = -1200; x <= 1200; x += 160)
    for (let z = -1200; z <= 1200; z += 160, n++) {
      const all = seen(x, z);
      off += (light.sky(x, z) - all) ** 2;
      shade += (1 - all) ** 2;
    }
  const [error, depth] = [off, shade].map((v) => Math.sqrt(v / n));
  assert.ok(depth > 0.1, "there is shade to find: " + depth);
  t.diagnostic(`off by ${error}`);
  assert.ok(error < 0.05, `off by ${error}, where shade is ${depth} deep`);
});

test("a slope in the shade is lit by the sunlit slope across the valley", () => {
  // Two walls that face each other, 300 m apart at the foot.
  const valley = (x) => 500 + 0.8 * Math.max(0, Math.abs(x) - 150),
    alone = (x) => 500 + 0.8 * Math.max(0, x - 150),
    low = [1, 0.4, 0],
    [both, single] = [valley, alone].map((g) => lightOn(g));
  // The sun stands in the east, behind the wall on that side.
  const shaded = both.sunny(450, 0, low);
  assert.ok(shaded > 0.06, "light from across the valley: " + shaded);
  assert.ok(shaded > single.sunny(450, 0, low) + 0.04, "needs a slope there");
  // The sunlit side faces a wall in the shade.
  assert.ok(both.sunny(-450, 0, low) < shaded / 2, "the sunlit side gets less");
  // In the evening it is the other way round.
  near(both.sunny(-450, 0, [-1, 0.4, 0]), shaded, 0.03, "the other wall");
  // Woods take the light in.
  const wooded = lightOn(valley, { forest: true });
  assert.ok(wooded.sunny(450, 0, low) < shaded / 2, "woods give little back");
});
