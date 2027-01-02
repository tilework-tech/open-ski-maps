import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { conditions } from "../engine/conditions.js";
import { corduroy } from "../engine/grooming.js";
import { createPack } from "../engine/pack.js";
import { snowcats } from "../engine/snowcats.js";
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

/** Where the machines of a scene stand, as [x, z]. */
function machines(scene) {
  const bodies = scene.getObjectByName("Snowcat bodies"),
    at = new T.Matrix4();
  return Array.from({ length: bodies.count }, (_, i) => {
    bodies.getMatrixAt(i, at);
    return [at.elements[12], at.elements[14]];
  });
}
/** A straight run that starts at x, z. */
const run = (x, z, length, turn = 0) => ({
  path: [
    [x, z],
    [x + length * Math.cos(turn), z + length * Math.sin(turn)],
  ],
});

test("a groomer follows the slope, reverses, rests with its clock and leaves with its run", () => {
  const scene = new T.Scene(),
    fleet = snowcats(scene, (x) => x * 0.25);
  fleet.update([run(0, 0, 100)]);
  const center = (t) => {
    fleet.tick(t);
    return new T.Box3().setFromObject(scene).getCenter(new T.Vector3());
  };
  const a = center(0),
    b = center(2000);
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
  fleet.update([]);
  assert.equal(fleet.visible, false);
  let seen = 0;
  scene.traverseVisible((o) => {
    if (o.isMesh) seen++;
  });
  assert.equal(seen, 0);
});

test("a large mountain gets more machines than a hill, and every part of it has some", () => {
  const scene = new T.Scene(),
    fleet = snowcats(scene, (x, z) => 0.3 * z);
  const count = (runs) => {
    fleet.update(runs);
    fleet.tick(0);
    return machines(scene);
  };
  assert.equal(count([run(0, 0, 400, 1)]).length, 1);
  const hill = [0, 1, 2, 3, 4, 5].map((i) => run(100 * i, 0, 350, 1.5));
  assert.ok(count(hill).length <= 4, "no crowd on a hill");
  // Most runs, and the longest, lie in one corner of a large mountain.
  const large = [];
  for (const [x, z, runs] of [
    [-3000, -3000, 30],
    [3000, -3000, 6],
    [-3000, 3000, 6],
    [3000, 3000, 6],
  ])
    for (let i = 0; i < runs; i++)
      large.push(run(x + 90 * i, z, runs > 6 ? 1400 : 900, 1.5));
  const places = count(large);
  assert.ok(places.length >= 8 && places.length <= 12, places.length + "");
  assert.equal(new Set(places.map(String)).size, places.length);
  const corners = new Set(places.map(([x, z]) => `${x > 0}, ${z > 0}`));
  assert.equal(corners.size, 4);
});

test("no two machines share a run, also where runs cross in their middle", () => {
  const scene = new T.Scene(),
    fleet = snowcats(scene, (x) => 0.4 * x);
  // The steep one is the better run, but it only has room for one.
  fleet.update([run(-200, 0, 400), run(0, -200, 400, Math.PI / 2)]);
  fleet.tick(0);
  const places = machines(scene);
  assert.equal(places.length, 2);
  assert.ok(places.some(([x, z]) => Math.abs(x) < 1 && Math.abs(z) > 1));
});

test("machines go to slopes that one can see, and not to a longer road through the woods", () => {
  const scene = new T.Scene(),
    fleet = snowcats(scene, (x, z) => 0.3 * z + 0.02 * x),
    roads = Array.from({ length: 12 }, (_, i) => run(0, -200 * i, 4000)),
    slopes = Array.from({ length: 12 }, (_, i) => run(300 * i, 500, 800, 1.5));
  fleet.update([...roads, ...slopes]);
  fleet.tick(0);
  const places = machines(scene);
  assert.ok(places.length >= 8);
  for (const [x, z] of places) assert.ok(z > 500, `a machine at ${x}, ${z}`);
});

test("machines out of view ask for no picture, and those in view do when they move or flash", () => {
  const scene = new T.Scene(),
    fleet = snowcats(scene, () => 0),
    eye = new T.Vector3(0, 400, 1500);
  const look = (x, z) => {
    const cam = new T.PerspectiveCamera(36, 1.5, 4, 34000);
    cam.position.copy(eye);
    cam.lookAt(x, 0, z);
    cam.updateMatrixWorld();
    return new T.Frustum().setFromProjectionMatrix(
      cam.projectionMatrix.clone().multiply(cam.matrixWorldInverse),
    );
  };
  fleet.update([run(-200, 0, 400)], true);
  const towards = look(0, 0),
    away = look(0, 3000),
    /** How many pictures ten seconds at rest take. */
    pictures = (sight, focal) => {
      let n = 0;
      fleet.tick(0, eye, undefined, sight);
      for (let t = 16; t < 10000; t += 16)
        if (fleet.tick(t, eye, focal, sight)) n++;
      return n;
    };
  assert.equal(pictures(away, 1400), 0);
  // From afar only the beacon changes.
  const few = pictures(towards, 20),
    some = pictures(towards, 1400);
  assert.ok(few > 5 && few < 20, "flashes alone: " + few);
  assert.ok(some > 3 * few, "close enough to see it move: " + some);
  // A resting clock needs no picture at all.
  fleet.tick(9984, eye, undefined, towards);
  assert.equal(fleet.tick(9984, eye, 1400, towards), false);
});

test("before the lights go out, machines work only where nobody skis under them", () => {
  const raw = resort({ operations: undefined });
  const trail = (id, lit, path) => ({
    ...raw.trails.features[0],
    id,
    lit,
    grooming: "classic",
    path,
  });
  raw.trails.features = [
    trail("lit", true, [
      [0, 0],
      [0, 1000],
    ]),
    trail("dark", false, [
      [600, 0],
      [600, 900],
    ]),
    // It ends at the foot of the lit run.
    trail("joins", false, [
      [-700, 300],
      [0, 1000],
    ]),
    trail("beside", false, [
      [15, 200],
      [15, 800],
    ]),
  ];
  raw.lifts.features = [];
  raw.mountain.nightSkiing = { available: true, source: "fixture" };
  const at = (pack, hour, auto = true, grooming = true) => {
    const snow = corduroy(pack);
    snow.update(false);
    return snow.working({ auto, sky: { grooming, localHour: hour } });
  };
  const pack = createPack(raw),
    evening = at(pack, 19.5);
  assert.equal(evening.length, 2);
  for (const { path } of evening)
    for (const [x, z] of path)
      assert.ok(Math.abs(x) > 30, `a machine may come to ${x}, ${z}`);
  // Most of a run that only ends at the lights can be groomed.
  const [[a, b], [c, d]] = evening
    .map(({ path }) => [path[0], path.at(-1)])
    .find(([from]) => from[0] < 0);
  assert.ok(Math.hypot(a - c, b - d) > 800);
  // All runs are free late at night, in the picture of a night, and by day none.
  assert.equal(at(pack, 21.5).length, 4);
  assert.equal(at(pack, 3).length, 4);
  assert.equal(at(pack, 19.5, false).length, 4);
  assert.equal(at(pack, 13, true, false).length, 0);
  // A report by day may call a run closed that opens under lights.
  pack.ops.use({
    fetchedAt: new Date().toISOString(),
    today: { lifts: {}, closedTrails: ["lit"] },
  });
  assert.equal(at(pack, 19.5).length, 2);
  // Machines follow the report once it lists other runs.
  const snow = corduroy(pack),
    now = { auto: true, sky: { grooming: true, localHour: 19.5 } };
  snow.update(false);
  const before = snow.working(now);
  assert.equal(snow.working(now), before, "they go on where they are");
  pack.ops.use({
    fetchedAt: new Date().toISOString(),
    today: { lifts: {}, closedTrails: [], groomedTrails: ["lit", "dark"] },
  });
  snow.update(false);
  assert.equal(snow.working(now).length, 1);
  assert.equal(
    snow.working({ ...now, sky: { ...now.sky, localHour: 22 } }).length,
    2,
  );
  // Lights that no run is known to have could be anywhere.
  for (const t of raw.trails.features) delete t.lit;
  assert.equal(at(createPack(raw), 19.5).length, 0);
});

test("machines keep away from stations, on the longest part of their run", () => {
  const working = (path) => {
    const raw = resort({ operations: undefined });
    raw.mountain.nightSkiing = { available: false, source: "fixture" };
    raw.lifts.features = raw.lifts.features
      .slice(0, 1)
      .map((l) => ({ ...l, path: [[1000, 0], [0, 0]] })); // prettier-ignore
    raw.trails.features = [
      { ...raw.trails.features[0], grooming: "classic", path },
    ];
    const snow = corduroy(createPack(raw));
    snow.update(false);
    return snow.working({ auto: true, sky: { grooming: true, localHour: 23 } });
  };
  // A station stands beside this run, after two thirds of it.
  const [{ path }] = working([
    [10, -600],
    [10, 300],
  ]);
  for (const [x, z] of path) assert.ok(Math.hypot(x, z) > 40, `${x}, ${z}`);
  assert.ok(path[0][1] < -590 && path.at(-1)[1] < 0, "the longer part");
  assert.ok(path.at(-1)[1] - path[0][1] > 500, "nearly all of that part");
  // A hill that has no other place still gets its machine.
  assert.equal(
    working([
      [0, -30],
      [0, 50],
    ]).length,
    1,
  );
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
