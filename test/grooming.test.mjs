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

test("skiers wear corduroy down through the day, and machines bring it back at night", async () => {
  const { skiedOut } = await import("../engine/grooming.js");
  for (const lit of [false, true]) {
    // Fresh from late at night until the lifts open.
    for (const hour of [0, 3, 6, 8, 8.5])
      assert.equal(skiedOut(hour, lit), 0, `${hour}, lit: ${lit}`);
    const day = [8.5, 10, 11, 12.5, 14, 15.5].map((h) => skiedOut(h, lit));
    for (let k = 1; k < day.length; k++) assert.ok(day[k] > day[k - 1]);
    const [midday, end] = [12.5, 15.5].map((h) => skiedOut(h, lit));
    assert.ok(midday > 0.3 && midday < 0.7, "half gone at midday: " + midday);
    assert.ok(end > 0.85 && end <= 1, "skied out at the end: " + end);
    // A drag along the whole day never makes it jump.
    for (let minute = 0; minute < 1440; minute += 5) {
      const now = skiedOut(minute / 60, lit),
        next = skiedOut(((minute + 5) % 1440) / 60, lit);
      assert.ok(now >= 0 && now <= 1);
      assert.ok(Math.abs(next - now) < 0.05, `${minute} min, lit: ${lit}`);
    }
  }
  // People still ski under the lights when other mountains are groomed.
  assert.ok(skiedOut(19.5, true) > 0.85);
  assert.ok(skiedOut(19.5, false) < 0.4);
  assert.equal(skiedOut(22, false), 0);
});

const along = (...path) => ({ path });
/** Whether corduroy covers each of some points. */
const covers = (field, points) => points.map(([x, z]) => field(x, z) !== null);
const all = (points, value = true) => points.map(() => value);

test("corduroy follows a turn and leaves the mogul trail beside it bare", async () => {
  const { groomingField } = await import("../engine/grooming.js");
  const across = groomingField(
    [along([0, -100], [0, 0], [100, 0])],
    [along([40, 24], [120, 24])],
    0,
    0,
  );
  for (const [x, z] of [
    [6, -30],
    [12, -30],
    [30, 6],
    [30, 12],
  ])
    assert.notEqual(across(x, z), null);
  for (const z of [18, 24]) assert.equal(across(72, z), null);
  assert.equal(across(6, -30), across(6, -42));
  assert.notEqual(across(6, -30), across(12, -30));
  assert.equal(across(30, 6), across(36, 6));
  assert.notEqual(across(30, 6), across(30, 12));
});

test("nothing that meets a groomed run cuts a gap across it", async () => {
  const { groomingField } = await import("../engine/grooming.js");
  const run = along([0, -150], [0, 150]),
    lane = [];
  for (let z = -140; z <= 140; z += 3)
    for (const x of [-9, 0, 9]) lane.push([x, z]);
  const bowl = [
    [-60, -40],
    [60, -40],
    [60, 40],
    [-60, 40],
    [-60, -40],
  ];
  for (const [name, other] of Object.entries({
    "a run across it": along([-90, 0], [90, 0]),
    "a run at a slant": along([-40, -100], [40, 100]),
    "a run that ends on it": along([90, 60], [0, 0]),
    "a run that shares a stretch": along([-70, -80], [0, -40], [0, 40]),
    "a path in the backcountry": {
      ...along([-90, 0], [90, 0]),
      type: "offmap",
    },
    "a glade": { ...along([-90, 0], [90, 0]), glade: true },
    "a bowl around it": { path: bowl, area: true },
  }))
    assert.deepEqual(
      covers(groomingField([run], [other], 0, 0), lane),
      all(lane),
      name,
    );
});

test("a groomed run keeps its width where a run crosses it, and narrows in a bowl", async () => {
  const { groomingField } = await import("../engine/grooming.js");
  const run = along([0, -150], [0, 150]),
    edges = [];
  for (let z = -60; z <= 60; z += 3) edges.push([-24, z], [24, z]);
  const at = (other) => covers(groomingField([run], other, 0, 0), edges);
  assert.deepEqual(at([]), all(edges));
  assert.deepEqual(at([along([-90, 0], [90, 0])]), all(edges));
  assert.deepEqual(
    at([{ ...along([-90, 0], [90, 0]), type: "offmap" }]),
    all(edges),
  );
  const bowl = [
    [-60, -90],
    [60, -90],
    [60, 90],
    [-60, 90],
    [-60, -90],
  ];
  assert.deepEqual(at([{ path: bowl, area: true }]), all(edges, false));
});

test("corduroy fills a wide run, also around the outside of a bend", async () => {
  const { groomingField } = await import("../engine/grooming.js");
  const run = {
    path: [
      [0, -100],
      [0, 0],
      [80, 60],
    ],
  };
  const across = groomingField([run], [], 0, 0);
  for (const x of [-18, -12, 12, 18])
    assert.ok(Math.abs(Math.abs(across(x, -48)) - Math.abs(x)) < 0.05, x + "");
  // Snowcats turn around the corner without leaving a wedge of bare snow.
  for (let turn = 0; turn <= 1; turn += 0.1) {
    const angle = Math.PI - turn * 0.93,
      x = 2 * Math.round(7 * Math.cos(angle)),
      z = 2 * Math.round(7 * Math.sin(angle));
    assert.notEqual(across(x, z), null, [x, z].join());
  }
  for (const x of [-42, 42]) assert.equal(across(x, -48), null);
  // The ends are flat, because the run goes no further.
  assert.equal(across(0, -108), null);
});

test("corduroy stops halfway to an ungroomed run or glade beside it", async () => {
  const { groomingField } = await import("../engine/grooming.js");
  const line = (x) => [
    [x, -100],
    [x, 100],
  ];
  const across = groomingField(
    [{ path: line(0) }],
    [{ path: line(36) }, { path: line(-30), glade: true }],
    0,
    0,
  );
  for (const x of [-12, -6, 0, 6, 12])
    assert.notEqual(across(x, 18), null, x + "");
  for (const x of [-18, 18, 24]) assert.equal(across(x, 18), null, x + "");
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
  // One section of a partly open run may be groomed, which the list cannot say.
  report({
    groomedTrails: ["t1"],
    unreportedTrails: ["t2", "t4"],
    states: { t2: "partial", t4: "scheduled" },
  });
  assert.equal(ops.grooming(find("t2")), "unknown");
  assert.equal(ops.grooming(find("t4")), "unlisted");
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
