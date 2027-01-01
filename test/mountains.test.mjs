import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, statSync } from "node:fs";
import { createCanvas } from "@napi-rs/canvas";
import { paintCover } from "../engine/cover.js";
import { readPack } from "../pipeline/lib/files.mjs";
import { validatePack } from "../pipeline/lib/validate.mjs";
import { folder, load, slugs } from "./packs.mjs";

for (const slug of slugs) {
  test(slug + " is a valid pack", () =>
    assert.deepEqual(validatePack(readPack(folder(slug))), []),
  );
  test(slug + " downloads in under 4 MB", () => {
    const bytes = readdirSync(folder(slug)).reduce(
      (sum, f) => sum + statSync(folder(slug) + "/" + f).size,
      0,
    );
    assert.ok(bytes < 4e6, String(bytes));
  });
  const tiles = folder(slug) + "/detail";
  if (existsSync(tiles))
    test(slug + " streams small tiles and takes little room", () => {
      const sizes = readdirSync(tiles).map(
        (f) => statSync(tiles + "/" + f).size,
      );
      assert.ok(Math.max(...sizes) < 120e3, Math.max(...sizes) + " B");
      const all = sizes.reduce((sum, size) => sum + size, 0);
      assert.ok(all < 8e6, all + " B");
    });
  test(slug + " has lifts that climb and terrain that matches them", () => {
    const pack = load(slug);
    assert.ok(pack.lifts.length && pack.trails.length);
    const { summit_m, base_m } = pack.mountain.elevation;
    for (const lift of pack.lifts) {
      const low = pack.elevation(...lift.path[0]),
        high = pack.elevation(...lift.path.at(-1));
      assert.ok(low > base_m - 40 && high < summit_m + 40, lift.name);
      // Two-way links and learner tows can be nearly flat.
      if (lift.transfer) continue;
      const [[x, z], [u, v]] = [lift.path[0], lift.path.at(-1)];
      const flat =
        lift.archetype === "carpet" ||
        lift.surface === "rope" ||
        (lift.archetype === "surface" && Math.hypot(u - x, v - z) < 100);
      // One-way platters along a level: Wapiti in China Bowl rises only 2 m, and
      // Fandango at Yellowstone Club 5 m in 550 m.
      const traverse = ["95469496", "282577377"].includes(lift.id);
      assert.ok(high - low > (flat ? -2 : traverse ? 0 : 5), lift.name);
    }
  });
}

const k = load("killington");
const mask = (() => {
  const canvas = createCanvas(3072, 3072);
  paintCover(k, canvas);
  return canvas.getContext("2d").getImageData(0, 0, 3072, 3072).data;
})();
const tree = (x, z) =>
  mask[
    4 * (Math.floor(1536 + x * 0.256) + 3072 * Math.floor(1536 + z * 0.256))
  ];
function density(x, z) {
  let n = 0;
  for (let a = -140; a <= 140; a += 5)
    for (let b = -140; b <= 140; b += 5) if (tree(x + a, z + b) > 135) n++;
  return n / 57 ** 2;
}
for (const [name, x, z] of [
  ["Old Sundog", 3920, 1360],
  ["Sunrise", 2770, 1780],
  ["Skyeship", 3650, -540],
  ["Bear", 1420, 1250],
  ["Ramshead", -500, -1980],
  ["Southern forest", -2400, 4300],
])
  test("Killington has dense forest around " + name, () =>
    assert.ok(density(x, z) > 0.34, String(density(x, z))),
  );
// IDs, because anyone may improve a name in OpenStreetMap.
for (const id of [
  "204689775",
  "204689774",
  "243714622",
  "204493079",
  "204490186",
])
  test("Killington glade " + id + " has spaced trees over snow", () => {
    const run = k.find(id);
    assert.ok(run.glade);
    assert.ok(run.path.some((p) => tree(...p) > 30 && tree(...p) < 125));
    assert.ok(
      run.path.filter((p) => tree(...p) < 130).length > run.path.length * 0.7,
    );
  });
test("Killington lifts have their reviewed seats and models", () => {
  for (const [id, seats, archetype] of [
    ["203680475", 4, "quad"],
    ["203680474", 6, "six"],
    ["33280742", 6, "bubble-6"],
    ["32959286", 8, "gondola"],
    ["32959270", 3, "triple"],
    ["32959705", 8, "gondola"],
  ]) {
    const lift = k.find(id);
    assert.deepEqual([lift.seats, lift.archetype], [seats, archetype], id);
  }
  assert.ok(!k.lifts.some((l) => /fiddle/i.test(l.name)), "retired lift");
});
test("Killington's two gondola stages meet and reach Route 4", () => {
  const one = k.find("32959286"),
    two = k.find("32959391");
  const [a, b] = [one.path.at(-1), two.path[0]];
  assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 12);
  const bottom = k.elevation(...one.path[0]);
  assert.ok(bottom > 320 && bottom < 410);
});
test("Killington has no night skiing, and lights only its access roads", () => {
  assert.equal(k.trails.filter((t) => t.lit).length, 0);
  assert.equal(k.mountain.nightSkiing.available, false);
  assert.deepEqual([...new Set(k.roads.map((r) => r.name))].sort(), [
    "East Mountain Road",
    "Killington Road",
    "U.S. Route 4",
  ]);
});
test("Killington keeps the reviewed former runs off the trail map with their notes", () => {
  for (const id of [1509284161, 1509284162, 1509390700, 1509391101]) {
    const f = k.offmap.find((f) => f.id === String(id));
    assert.equal(f.kind, "cut");
    assert.ok(k.notes.some((n) => n.targetId === f.id));
    assert.ok(!k.trails.some((t) => t.id === f.id));
  }
  assert.ok(k.find("204693649"), "the active run beside them");
  assert.match(
    k.notes.find((n) => n.targetId === "upper-juggernaut").body,
    /Bicknell/,
  );
});
test("Killington touring reaches Pico, and streams and lidar cliffs are present", () => {
  const link = k.find("760654022");
  assert.ok(link.path.some(([, z]) => z < -3500));
  assert.ok(
    k.water.some((r) => r.path.some(([x, z]) => Math.hypot(x, z) < 1500)),
  );
  assert.ok(k.flags.some((b) => b & 8));
});
