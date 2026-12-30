import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { conditions } from "../engine/conditions.js";
import { createPack } from "../engine/pack.js";
import { structures } from "../engine/structures.js";
import { resort } from "./fixtures/resort.mjs";
import { load } from "./packs.mjs";

test("a live grooming list replaces the fallback even when empty, and never admits excluded terrain", () => {
  const pack = createPack(resort()),
    { ops, trails } = pack;
  const names = (previous = false) =>
    trails.filter((t) => ops.groomed(t, previous)).map((t) => t.id);
  const report = (groomedTrails) =>
    ops.use({
      fetchedAt: new Date().toISOString(),
      today: { lifts: {}, closedTrails: [], groomedTrails },
    });
  assert.deepEqual(names(), ["t2"]);
  report([]);
  assert.deepEqual(names(), []);
  report(["t1", "t4", "t5"]);
  assert.deepEqual(names(), ["t1"]);
  assert.deepEqual(names(true), ["t2"]);
  for (const extra of [
    { type: "offmap" },
    { area: true },
    { grooming: "classic;backcountry" },
    { grooming: "no" },
    { retired: true },
    { outOfService: "Closed since 2018" },
  ])
    assert.equal(ops.groomed({ ...pack.find("t1"), ...extra }), false);
  report(undefined);
  assert.deepEqual(names(), ["t2"]);
});

test("legacy fallback covers complete downhill lines and skips a way extended past its tagged end", () => {
  for (const slug of ["killington", "burke", "mammoth-mountain"]) {
    const p = load(slug);
    assert.ok(
      p.trails.some((t) => p.ops.groomed(t)),
      slug,
    );
    if (slug === "mammoth-mountain")
      assert.equal(p.ops.groomed(p.find("87208043")), false);
    if (slug === "mammoth-mountain")
      assert.deepEqual(
        p.ops.groomedPath(p.find("87208043")),
        p.find("87208043").path.slice(0, 16),
      );
  }
});

test("machines work overnight and at opening, including early low sun but not a late golden hour", () => {
  const at = conditions(resort().mountain).atmosphere;
  for (const [hour, on] of [
    [1, true],
    [12, true],
    [13, true],
    [15, false],
    [19, false],
    [21, false],
  ])
    assert.equal(
      at("2026-12-27T" + String(hour).padStart(2, "0") + ":00Z", {}).grooming,
      on,
    );
  for (const mode of ["Night", "Morning", "Midday", "Golden Hour", "Alpenglow"])
    assert.equal(
      at("2026-12-27T17:00Z", {}, mode).grooming,
      ["Night", "Morning"].includes(mode),
    );
});

test("lodge ridge rises above the eaves and glazed walls brighten after dark", () => {
  const scene = new T.Scene(),
    pack = createPack(resort());
  const update = structures(scene, { ...pack, height: () => 0, roads: [] });
  const light = (style) => {
    update({ layers: { places: true }, style });
    let brightest = 0;
    scene.traverseVisible((o) => {
      if (o.isMesh) brightest = Math.max(brightest, o.material.color.r);
    });
    return brightest;
  };
  const day = light(1);
  assert.ok(new T.Box3().setFromObject(scene).max.y > 24);
  assert.ok(light(3) > day * 2);
});

test("groomer follows the slope, reverses, rests with its clock and leaves at midday", async () => {
  const { snowcats } = await import("../engine/snowcats.js");
  const scene = new T.Scene(),
    fleet = snowcats(scene, (x) => x * 0.25);
  fleet.update(
    [
      {
        path: [
          [0, 0],
          [100, 0],
        ],
      },
    ],
    true,
  );
  const center = (t) => {
    fleet.tick(t);
    return new T.Box3().setFromObject(scene).getCenter(new T.Vector3());
  };
  const peak = () => {
    let brightest = 0;
    scene.traverseVisible((o) => {
      if (o.isMesh) brightest = Math.max(brightest, o.material.color.r);
    });
    return brightest;
  };
  const a = center(0),
    flash = peak(),
    b = center(2000);
  assert.ok(peak() < flash);
  const low = peak();
  center(2000);
  assert.equal(peak(), low);
  assert.ok(b.distanceTo(a) > 1 && b.distanceTo(a) < 12);
  assert.ok((a.y - b.y) * (a.x - b.x) > 0);
  assert.deepEqual(center(2000), b);
  const samples = Array.from(
    { length: 30 },
    (_, i) => center(3000 + i * 5000).x,
  );
  assert.ok(
    samples.some((x, i) => x > samples[i - 1]) &&
      samples.some((x, i) => x < samples[i - 1]),
  );
  fleet.update([], true);
  assert.equal(fleet.visible, false);
  fleet.update(
    [
      {
        path: [
          [0, 0],
          [100, 0],
        ],
      },
    ],
    false,
  );
  assert.equal(fleet.visible, false);
  let seen = 0;
  scene.traverseVisible((o) => {
    if (o.isMesh) seen++;
  });
  assert.equal(seen, 0);
});

test("corduroy follows a turn and leaves the adjoining mogul trail bare", async () => {
  const { groomingField } = await import("../engine/grooming.js");
  const run = {
    path: [
      [0, -100],
      [0, 0],
      [100, 0],
    ],
  };
  const across = groomingField(
    [run],
    [
      {
        path: [
          [54, 4],
          [54, 40],
        ],
      },
      {
        area: true,
        path: [
          [70, -30],
          [99, -30],
          [99, 30],
          [70, 30],
          [70, -30],
        ],
      },
      {
        path: [
          [-50, -60],
          [50, -60],
        ],
      },
    ],
    0,
    0,
  );
  for (const [x, z] of [
    [2, -30],
    [4, -30],
    [25, 2],
    [25, 4],
  ])
    assert.notEqual(across(x, z), null);
  assert.equal(across(0, -60), null);
  assert.equal(across(20, -20), null);
  assert.equal(across(54, 0), null);
  assert.equal(across(85, 0), null);
  assert.equal(across(2, -30), across(2, -40));
  assert.notEqual(across(2, -30), across(4, -30));
  assert.equal(across(25, 2), across(35, 2));
  assert.notEqual(across(25, 2), across(25, 4));
});

test("grooming comes from a report first, then from static map data, and is never guessed", () => {
  const { ops, find } = createPack(resort());
  const all = (previous = false) =>
    Object.fromEntries(
      ["t1", "t2", "t3", "t4", "t5"].map((id) => [
        id,
        ops.grooming(find(id), previous),
      ]),
    );
  const report = (today) =>
    ops.use({
      fetchedAt: new Date().toISOString(),
      today: { lifts: {}, closedTrails: [], unreportedTrails: [], ...today },
    });
  // t2 is tagged as groomed, t4 as moguls, and t5 is a glade.
  const usual = {
    t1: "unknown",
    t2: "typical",
    t3: "unknown",
    t4: "unknown",
    t5: null,
  };
  assert.deepEqual(all(), usual);
  report({ groomedTrails: ["t1", "t5"], unreportedTrails: ["t3"] });
  assert.deepEqual(all(), {
    t1: "reported",
    t2: "unlisted",
    // The report may know this run by a name that nobody matched.
    t3: "unknown",
    t4: "unlisted",
    t5: "reported",
  });
  assert.deepEqual(all(true), usual);
  // A list without a run may come from a report that leaves grooming out.
  report({ groomedTrails: [] });
  assert.equal(ops.grooming(find("t2")), "unknown");
  report({});
  assert.deepEqual(all(), usual);
  for (const change of [
    { retired: true },
    { outOfService: "Closed since 2018" },
    { area: true },
    { type: "lift" },
  ])
    assert.equal(ops.grooming({ ...find("t2"), ...change }), null);
});
