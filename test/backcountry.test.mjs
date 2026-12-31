// Which maps offer Backcountry, and what a pack with computed navigation holds.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  navigate,
  navigationSource,
  prepareNavigation,
} from "../pipeline/lib/navigation.mjs";
import {
  readJson,
  readPack,
  writeNavigation,
  writePack,
} from "../pipeline/lib/files.mjs";
import { contains } from "../engine/geometry.js";
import { createPack } from "../engine/pack.js";
import { eligibility } from "../pipeline/lib/backcountry.mjs";
import { facts } from "../pipeline/lib/catalog.mjs";
import { validatePack } from "../pipeline/lib/validate.mjs";
import { computed, resort } from "./fixtures/resort.mjs";
import { folder, load, slugs } from "./packs.mjs";

const judge = (raw) => eligibility(createPack(raw)).available;
/** The invented resort without any off-map feature but these. */
const hill = (...features) => {
  const raw = resort();
  raw.backcountry.features = features;
  raw.notes = [];
  return raw;
};
const line = (id, kind, ...path) => ({ id, name: id, kind, path });

for (const slug of [
  "jack-frost",
  "yawgoo-valley",
  "boston-mills",
  "ski-ward",
  "blue-hills",
  "big-boulder-ski-resort-area",
  "nashoba-valley",
  "vallee-bleue",
  "peekn-peak",
  // Steep, but closed forest that nobody has mapped a glade or route in.
  "ober-mountain",
  "sugar",
  "massanutten",
  "mt-hood-skibowl",
])
  test(slug + " has no backcountry, whatever tracks are near it", () => {
    const pack = load(slug);
    assert.ok(pack.offmap.length, "the test needs off-map features");
    assert.equal(pack.mountain.backcountry.available, false);
  });
for (const slug of [
  "sugarloaf",
  "jay-peak",
  "stowe",
  "killington",
  "mad-river-glen",
  "smugglers-notch",
  "snowbird",
  "jackson-hole",
  "mammoth-mountain",
  "crystal-mountain",
  "mt-bachelor",
  "diamond-peak",
  "mountain-high",
  "mt-shasta-ski-park",
  "breckenridge",
  "wildcat",
  "cannon",
])
  test(slug + " has backcountry, and says why", () => {
    const { available, because } = load(slug).mountain.backcountry;
    assert.equal(available, true);
    assert.ok(because.length);
  });

test("tracks and hiking paths beside a hill are not backcountry skiing", () => {
  assert.equal(judge(hill()), false);
  assert.equal(
    judge(
      hill(
        line("a", "track", [0, 0], [-1500, -1500]),
        line("b", "hike", [0, 0], [1500, -1500]),
      ),
    ),
    false,
  );
});
test("a ski route counts when it descends for long enough away from the runs", () => {
  const down = line("a", "tour", [-150, -150], [-1400, -1400]);
  assert.equal(judge(hill(down)), true);
  assert.equal(
    judge(hill({ ...down, path: [down.path[0], [-500, -500]] })),
    false,
    "too short",
  );
});
test("a reviewed boundary exit counts on its own", () =>
  assert.equal(
    judge(hill({ id: "x", name: "Gate", kind: "exit", point: [-900, 900] })),
    true,
  ));
test("a long slope beside the runs counts without any mapped route", () => {
  const raw = hill(),
    { size } = raw.mountain.terrain.dem;
  const pack = createPack(raw);
  // One steep side of the cone, 430 m high.
  pack.slope.fill(25);
  assert.equal(eligibility(pack).available, false, "closed forest");
  pack.canopy.fill(0);
  assert.equal(eligibility(pack).available, true);
  // The same ground cut into benches is no descent.
  for (let k = 0; k < pack.slope.length; k++)
    if (
      Math.floor(
        pack.elevation(
          ((k % size) - 200) * 10,
          (Math.floor(k / size) - 200) * 10,
        ) / 60,
      ) % 2
    )
      pack.slope[k] = 5;
  assert.equal(eligibility(pack).available, false);
});
test("the explorer's facts follow the same answer", () => {
  const raw = hill(line("a", "tour", [-150, -150], [-300, -300]));
  raw.trails.features = raw.trails.features.filter((t) => !t.glade);
  raw.mountain.backcountry = { available: false, because: [] };
  assert.deepEqual(
    [facts(raw).glades, facts(raw).backcountry],
    [false, false],
    "a short tour on a small hill",
  );
  raw.mountain.backcountry = { available: true, because: ["Gate"] };
  assert.deepEqual([facts(raw).glades, facts(raw).backcountry], [true, true]);
});

test("the explorer does not advertise backcountry when navigation and ski routes are withheld", () => {
  const raw = hill(line("a", "track", [-150, -150], [-300, -300]));
  raw.trails.features = raw.trails.features.filter((t) => !t.glade);
  raw.mountain.backcountry = { available: true, because: ["Steep terrain"] };
  assert.equal(facts(raw).backcountry, false);
  assert.equal(facts(raw).glades, false);
  assert.equal(facts(computed()).backcountry, true);
});

test("a pack with computed navigation is valid and readable by place", () => {
  const raw = computed();
  assert.deepEqual(validatePack(raw), []);
  const pack = createPack(raw),
    at = (x, z) => pack.navigation.at(x, z);
  assert.deepEqual(at(0, 1000), { zone: "clear", trees: "open" });
  assert.equal(at(-1500, 0).zone, "hike-in");
  assert.equal(at(1500, 0).zone, "hike-out");
  assert.equal(at(0, -1000).trees, "dense");
  assert.equal(pack.find("corridor-1").type, "corridor");
  assert.equal(createPack(resort()).navigation, null);
});
test("computed navigation that contradicts itself is refused", () => {
  const problems = (change) => {
    const raw = computed();
    change(raw);
    return validatePack(raw).join("\n");
  };
  assert.match(
    problems((raw) => delete raw.navigation),
    /navigation/,
    "a grid without its lines",
  );
  assert.match(
    problems((raw) => (raw.navigation.corridors[0].id = "t1")),
    /t1 is used twice/,
  );
  assert.match(
    problems((raw) => (raw.navigation.cutback[0].path[0] = [9999, 0])),
    /leaves the terrain/,
  );
  const way = (change) =>
    problems((raw) => change(raw.navigation.corridors[0].approach));
  assert.match(
    way((path) => (path[0] = [9999, 0])),
    /leaves the terrain/,
  );
  assert.match(
    problems((raw) => delete raw.navigation.corridors[0].hike),
    /way up, but its top needs no climb/,
  );
  assert.match(
    way((path) => path.pop()),
    /way up that does not lead to its top/,
  );
});
test("a computed line needs no way up", () => {
  const raw = computed();
  const [line] = raw.navigation.corridors;
  delete line.approach;
  delete line.approachMaxSlope_deg;
  assert.deepEqual(validatePack(raw), []);
});

test("navigation defaults on for eligible terrain and cannot override eligibility", () => {
  for (const setting of [undefined, true, false]) {
    const eligible = resort(),
      small = hill();
    assert.equal(prepareNavigation(eligible, setting), setting !== false);
    assert.equal(eligible.mountain.backcountry.available, true);
    assert.equal(prepareNavigation(small, setting), false);
    assert.equal(small.mountain.backcountry.available, false);
  }
});

test("computed navigation credits USGS exactly when its streams were used", () => {
  for (const source of [
    "OpenStreetMap contributors and USGS 3DHP",
    "https://overpass-api.de/api/interpreter + https://hydro.nationalmap.gov/arcgis/rest/services/3DHP_all/MapServer/50/query",
  ]) {
    const credit = navigationSource({ source });
    assert.match(credit, /USGS 3DHP streams/);
    assert.match(credit, /OpenStreetMap lifts, runs, roads and streams/);
  }
  const credit = navigationSource({ source: "OpenStreetMap contributors" });
  assert.doesNotMatch(credit, /USGS/);
  assert.match(credit, /OpenStreetMap lifts, runs, roads and streams/);
});

for (const reason of ["opt-out", "lost eligibility"])
  test("a refresh removes stale navigation after " + reason, async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "backcountry-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    writePack(dir, computed());
    const pack = readPack(dir);
    const enabled = reason !== "opt-out";
    if (enabled) {
      pack.backcountry.features = [];
      pack.notes = [];
    }
    await navigate(pack, { work: dir, navigation: enabled, canopy: [] });
    assert.deepEqual(validatePack(pack), []);
    writeNavigation(dir, pack);
    const refreshed = createPack(readPack(dir));
    assert.equal(refreshed.mountain.backcountry.available, !enabled);
    assert.equal(refreshed.navigation, null);
    for (const file of ["navigation.bin", "navigation.json"])
      assert.equal(existsSync(join(dir, file)), false);
  });

const navigable = slugs.filter(
  (s) => readJson(join(folder(s), "mountain.json")).files?.navigation,
);

/** Points along a line, at most 10 m apart. */
const steps = ({ path }) =>
  path.slice(1).flatMap(([x, z], i) => {
    const [a, b] = path[i],
      n = Math.ceil(Math.hypot(x - a, z - b) / 10);
    return Array.from({ length: n }, (_, k) => [
      a + ((x - a) * (k + 1)) / n,
      b + ((z - b) * (k + 1)) / n,
    ]);
  });
/** Meters from a point to the nearest of some lines. */
const away = ([x, z], paths) =>
  Math.min(
    ...paths.flatMap((path) =>
      path.slice(1).map(([u, v], i) => {
        const [a, b] = path[i],
          along = (u - a) ** 2 + (v - b) ** 2 || 1,
          t = ((x - a) * (u - a) + (z - b) * (v - b)) / along,
          k = Math.max(0, Math.min(1, t));
        return Math.hypot(x - a - k * (u - a), z - b - k * (v - b));
      }),
    ),
  );
// Until every map is refreshed, the others still hold lines from an older search.
for (const slug of [
  "teton-pass",
  "loup-loup",
  "cuchara-mountain-park",
  "sky-tavern",
  "lee-canyon",
  "mount-lemmon-ski-valley",
  "angel-fire",
  "arizona-snowbowl",
  "ski-apache",
  "ski-santa-fe",
  "taos-ski-valley",
  "bogus-basin",
  "brundage",
  "lost-trail",
  "schweitzer",
  "silver-mountain",
  "tamarack",
  "alta",
  "arapahoe-basin",
  "beaver-mountain",
  "brighton",
  "eldora",
  "grand-targhee",
  "jackson-hole",
  "jay-peak",
  "lookout-pass",
  "loveland-basin",
  "monarch-mountain",
  "pebble-creek",
  "pine-creek",
  "purgatory",
  "silverton-mountain",
  "ski-cooper",
  "snow-king-mountain",
  "soldier-mountain",
  "solitude",
  "bridger-bowl",
  "discovery",
  "jackson-hole",
  "jay-peak",
  "mt-norquay",
  "nakiska",
  "sugarloaf",
  "sundance",
  "red-river",
  "sandia-peak",
  "powderhorn",
  "sipapu",
  "whistler-blackcomb",
  "wolf-creek",
  "purgatory",
  "eldora",
  "monarch-mountain",
  "whitefish",
])
  test(slug + "'s computed lines run from a real start to a way home", () => {
    const pack = load(slug),
      { corridors } = pack.navigation,
      lifts = pack.lifts.filter((l) => !l.retired && !l.outOfService),
      stations = lifts.map((l) => [l.path[0], l.path.at(-1)]),
      open = (t) => !t.outOfService && !t.glade && !t.area,
      runs = pack.trails.filter(open).map((t) => t.path),
      shut = pack.trails.filter((t) => t.outOfService).map((t) => t.path),
      roads = pack.roads.map((r) => r.path),
      onLift = (p) =>
        Math.min(
          ...stations.flat().map((s) => Math.hypot(p[0] - s[0], p[1] - s[1])),
        );
    assert.ok(corridors.length > 0 && corridors.length <= 18, slug);
    for (const line of corridors) {
      const top = line.path[0],
        end = line.path.at(-1),
        start = line.hike ? line.approach[0] : top;
      assert.ok(
        Math.min(onLift(start), away(start, runs)) < 2,
        line.id + " start",
      );
      assert.ok(
        Math.min(onLift(end), away(end, [...runs, ...roads])) < 2,
        line.id + " end",
      );
      // Nobody can come from a run that is out of service, or ski home on it.
      for (const p of [...line.path, ...(line.approach ?? [])])
        assert.ok(away(p, shut) > 20, line.id + " uses a closed run");
      if (line.hike) assert.deepEqual(line.approach.at(-1), top, line.id);
      for (const [x, z] of steps({ path: line.approach ?? [] })) {
        assert.ok(!(pack.flags[pack.cell(x, z)] & 8), line.id + " way up");
        assert.match(pack.navigation.at(x, z).zone, /clear|hike-in/, line.id);
      }
    }
  });

for (const [slug, id] of [
  ["teton-pass", "257010002"],
  ["whitefish", "320737212"],
])
  test(slug + " needs a hike to the top of a lift that does not run", () => {
    const pack = load(slug),
      lift = pack.lifts.find((l) => l.id === id);
    assert.ok(lift.outOfService);
    assert.equal(pack.navigation.at(...lift.path.at(-1)).zone, "hike-in");
  });

// These mountains have enough open terrain for multiple distinct descents.
// A densely wooded mountain can have hike zones without a single ski line.
test("the reviewed maps retain their cut-back lines and ski corridors", () => {
  for (const slug of [
    "bogus-basin",
    "brundage",
    "lost-trail",
    "schweitzer",
    "silver-mountain",
    "tamarack",
    "49-degrees-north",
    "alpental",
    "alyeska",
    "beaver-creek",
    "big-sky",
    "alta",
    "beaver-mountain",
    "brighton",
    "deer-valley",
    "jackson-hole",
    "jay-peak",
    "keystone",
    "killington",
    "mammoth-mountain",
    "northstar",
    "mt-hood-meadows",
    "timberline-lodge",
    "sugar-bowl",
    "kirkwood",
    "sierra-at-tahoe",
    "mission-ridge",
    "park-city",
    "powder-mountain",
    "aspen-snowmass",
    "aspen-mountain",
    "aspen-highlands",
    "buttermilk",
    "copper-mountain",
    "crested-butte",
    "snowbasin",
    "snowbird",
    "solitude",
    "steamboat",
    "sundance",
    "stevens-pass",
    "summit-at-snoqualmie",
    "telluride",
    "winter-park",
    "stowe",
    "sugarloaf",
    "sun-valley",
    "vail",
    "white-pass",
  ]) {
    const { navigation } = load(slug),
      // Private land and lift access leave room for only five lines at Alpental.
      least = slug === "alpental" ? 5 : 6;
    assert.ok(
      navigation?.cutback.length && navigation.corridors.length >= least,
      slug,
    );
  }
});
test("a private club whose slopes lead to closed land has no computed lines", () => {
  const { mountain, navigation } = load("wasatch-peaks-ranch");
  assert.equal(mountain.backcountry.available, true);
  assert.ok(!navigation);
});
/** Shares of each zone inside a mapped outline. */
function shares(pack, name) {
  const { path } = pack.offmap.find((f) => f.area && f.name.includes(name)),
    count = {};
  let all = 0;
  for (let x = -pack.radius; x <= pack.radius; x += 20)
    for (let z = -pack.radius; z <= pack.radius; z += 20)
      if (contains([x, z], path)) {
        const { zone } = pack.navigation.at(x, z);
        count[zone] = (count[zone] ?? 0) + 1;
        all++;
      }
  return (zone) => (count[zone] ?? 0) / all;
}
test("every mountain on eligible terrain ships navigation unless it opted out", () => {
  for (const slug of slugs) {
    const { navigation } = readJson(join(folder(slug), "../config.json"), {}),
      { backcountry } = readJson(join(folder(slug), "mountain.json"));
    assert.equal(
      navigable.includes(slug),
      backcountry.available && navigation !== false,
      slug,
    );
  }
});
test("Sugarloaf's Burnt Mountain needs a hike in, and Brackett Basin glides back", () => {
  const pack = load("sugarloaf"),
    burnt = shares(pack, "Burnt"),
    brackett = shares(pack, "Brackett");
  assert.ok(burnt("hike-in") > 0.6, String(burnt("hike-in")));
  assert.ok(brackett("clear") > 0.6, String(brackett("clear")));
  assert.ok(burnt("hike-out") + burnt("no-way-out") < 0.05);
});
test("Silver Mountain's ski lines stay out of the Bunker Hill Superfund site and closed terrain", () => {
  const { navigation, project } = load("silver-mountain");
  // Wardner, Deadwood Gulch, the capped smelter site and the west side of Wardner Peak
  for (const spot of [
    [47.5236, -116.1336],
    [47.52, -116.16],
    [47.5415, -116.155],
    [47.4925, -116.147],
  ]) {
    const [x, z] = project(spot, true);
    for (const { id, path, approach = [] } of navigation.corridors)
      assert.ok(
        [...path, ...approach].every(
          ([a, b]) => Math.hypot(a - x, b - z) > 250,
        ),
        id + " passes " + spot,
      );
  }
});
for (const slug of navigable)
  test(
    slug + "'s computed lines go down, stay off cliffs and never enter a trap",
    () => {
      const pack = load(slug),
        { cutback, corridors } = pack.navigation,
        { liftAccessOnly } = readJson(join(folder(slug), "../config.json"), {}),
        exclusions = readJson(
          join(folder(slug), "../ski-line-exclusions.json"),
          [],
        ).map(({ coordinates }) =>
          coordinates.map((point) => pack.project(point, true)),
        );
      assert.ok(cutback.length, "expected a cut-back line");
      for (const line of corridors) {
        const spots = steps(line),
          zones = spots.map((p) => pack.navigation.at(...p).zone);
        assert.ok(
          zones.every(
            (z) => z === "clear" || (!liftAccessOnly && z === "hike-in"),
          ),
          line.id,
        );
        const ways = [...spots, ...steps({ path: line.approach ?? [] })];
        for (const polygon of exclusions)
          assert.ok(
            !ways.some((p) => contains(p, polygon)),
            line.id + " enters excluded land",
          );
        assert.ok(!spots.some((p) => pack.flags[pack.cell(...p)] & 8), line.id);
        const drop =
          pack.elevation(...line.path[0]) - pack.elevation(...line.path.at(-1));
        assert.ok(Math.abs(drop - line.drop_m) < 15, line.id);
        // The card's warning about avalanches depends on this number.
        const steepest = Math.max(
          ...spots.map((p) => pack.slope[pack.cell(...p)]),
        );
        assert.ok(line.maxSlope_deg >= steepest, line.id);
        assert.ok(line.maxSlope_deg >= 30 || steepest < 30, line.id);
      }
      // The line itself is still on ground with a way back. What lies to the
      // right of it, seen along it, is not.
      let trapped = 0,
        right = 0,
        all = 0;
      for (const line of cutback)
        for (const p of steps(line)) {
          all++;
          const { zone } = pack.navigation.at(...p);
          if (zone === "hike-out" || zone === "no-way-out") trapped++;
        }
      // It passes a few pits that are too small for a line of their own.
      assert.ok(trapped / all < 0.03, `${trapped} of ${all}`);
      all = 0;
      for (const { path } of cutback)
        for (let i = 1; i < path.length; i++) {
          const [a, b] = path[i - 1],
            [x, z] = path[i],
            d = Math.hypot(x - a, z - b);
          if (d < 40) continue;
          const { zone } = pack.navigation.at(
            (a + x) / 2 - ((z - b) / d) * 60,
            (b + z) / 2 + ((x - a) / d) * 60,
          );
          all++;
          if (zone === "hike-out" || zone === "no-way-out") right++;
        }
      assert.ok(right / all > 0.85, `${right} of ${all}`);
    },
  );
test("a navigation grid that does not fit the terrain is refused, and odd values warn", () => {
  const small = computed();
  small.mountain.terrain.navigation.size = 201;
  assert.throws(() => createPack(small), /navigation/i);
  const odd = computed(),
    pack = createPack(odd);
  pack.navigation.zones.fill(9);
  assert.equal(pack.navigation.at(0, 0).zone, "no-way-out");
});
test("every stored answer is what the rule says today", () => {
  for (const slug of slugs) {
    const pack = load(slug);
    assert.deepEqual(eligibility(pack), pack.mountain.backcountry, slug);
  }
});
