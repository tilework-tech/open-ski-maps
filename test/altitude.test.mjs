// The summit that every map marks, and the treeline measured from elevation and
// tree cover.
import test from "node:test";
import assert from "node:assert/strict";
import { createPack } from "../engine/pack.js";
import { treeline } from "../engine/treeline.js";
import { alpine, resort } from "./fixtures/resort.mjs";
import { load, slugs } from "./packs.mjs";

const FEET = 3.28084;
const measured = (raw) => treeline(createPack(raw));
const wooded = (trees) => resort({}, { trees });

test("the treeline is where the forest ends below open slopes", () => {
  for (const limit of [600, 700, 770]) {
    const line = measured(alpine(limit));
    assert.equal(line.found, "line");
    assert.ok(
      Math.abs(line.elevation_m - limit) < 30,
      `${line.elevation_m} m for a forest up to ${limit} m`,
    );
    // Nobody can place a forest edge to the foot.
    const feet = line.elevation_m * FEET;
    assert.ok(Math.abs(feet - 100 * Math.round(feet / 100)) < 0.01);
  }
});

test("scattered trees above the forest do not raise the treeline", () => {
  const line = measured(
    wooded((x, z, height) =>
      height < 650 || (Math.abs(x) % 200 < 10 && Math.abs(z) % 200 < 100)
        ? 2
        : 0,
    ),
  );
  assert.ok(Math.abs(line.elevation_m - 650) < 30, line.elevation_m + " m");
});

test("open ground in the valley is not a treeline", () => {
  const line = measured(
    wooded((x, z, height) => (height > 500 && height < 700 ? 2 : 0)),
  );
  assert.ok(Math.abs(line.elevation_m - 700) < 25);
  assert.equal(
    measured(wooded((x, z, height) => (height > 500 ? 2 : 0))).found,
    "none",
  );
});

test("a hill with trees up to its top has no treeline", () => {
  assert.equal(measured(resort()).found, "none");
  // Nor does one with a small clearing or a viewpoint at the top.
  assert.equal(measured(alpine(815)).found, "none");
});

test("a mountainside cleared for skiing is not alpine ground", () => {
  // The bowl takes the whole upper mountain, except for one strip of forest.
  const angle = (x, z) => Math.atan2(z, x),
    inBowl = (x, z) => Math.hypot(x, z) < 900 && Math.abs(angle(x, z)) > 0.25;
  const raw = wooded((x, z) => (inBowl(x, z) ? 0 : 2));
  assert.equal(measured(raw).found, "line", "without a run there it is alpine");
  const rim = Array.from({ length: 60 }, (_, i) => {
    const at = 0.25 + (i / 59) * (2 * Math.PI - 0.5);
    return [Math.round(900 * Math.cos(at)), Math.round(900 * Math.sin(at))];
  });
  raw.trails.features.push({
    id: "bowl",
    name: "The Bowl",
    difficulty: "easy",
    area: true,
    path: [[0, 0], ...rim, [0, 0]],
  });
  assert.equal(measured(raw).found, "none");
});

const RUNS = 48;
/** A mountain with trees everywhere but along the upper runs, and those runs. */
const slopes = (change) => {
  // Straight runs side by side take nearly all trees above 740 m.
  const paths = Array.from({ length: RUNS }, (_, i) => {
      const at = (i / RUNS) * 2 * Math.PI;
      return [
        [Math.round(60 * Math.cos(at)), Math.round(60 * Math.sin(at))],
        [Math.round(820 * Math.cos(at)), Math.round(820 * Math.sin(at))],
      ];
    }),
    beside = (x, z) =>
      paths.some(([, [a, b]]) => {
        const far = Math.hypot(a, b),
          along = (x * a + z * b) / far;
        return along > 0 && Math.abs(x * b - z * a) / far < 38;
      }),
    raw = wooded((x, z, height) => (height > 740 && beside(x, z) ? 0 : 2));
  raw.trails.features.push(
    ...paths.map((path, i) => ({
      id: "cut-" + i,
      name: "Cut " + i,
      difficulty: "easy",
      path,
      ...change,
    })),
  );
  return raw;
};
test("runs cut through the upper forest do not lower the treeline", () => {
  const cut = slopes();
  assert.equal(measured(cut).found, "none");
  // Nobody cuts a glade bare, so ground without trees in it was open before.
  assert.equal(measured(slopes({ glade: true })).found, "line");
  // Lifts and roads clear the same ground.
  for (const [layer, more] of [
    ["lifts", { archetype: "quad", seats: 4 }],
    ["roads", {}],
  ]) {
    const raw = slopes();
    raw[layer].features.push(
      ...raw.trails.features
        .splice(-RUNS)
        .map((f) => ({ ...f, ...more, id: "x" + f.id })),
    );
    assert.equal(measured(raw).found, "none", layer);
  }
});

test("only the ground around the resort counts", () => {
  const raw = alpine(750);
  assert.equal(measured(raw).found, "line");
  // Now keep a single run in the corner of the map.
  const [first] = raw.trails.features;
  raw.trails.features = [
    {
      ...first,
      path: [
        [-1990, -1990],
        [-1900, -1990],
      ],
    },
  ];
  raw.lifts.features = [];
  // The open top is more than 2 km from there, and all that is near is forest.
  assert.equal(measured(raw).found, "none");
});

test("a line without points in a pack does no harm", () => {
  const raw = alpine();
  for (const layer of ["trails", "roads"])
    raw[layer].features.push({ id: "none", name: "Nothing", path: [] });
  raw.trails.features.push({ id: "void", name: "", area: true, path: [] });
  raw.lodges.buildings.push({ path: [] });
  assert.equal(measured(raw).found, "line");
});

test("without enough trees to judge by, nothing is claimed", () => {
  assert.equal(measured(wooded(() => 0)).found, "unclear");
  assert.equal(
    measured(wooded((x, z) => (Math.abs(x) % 200 < 6 ? 2 : 0))).found,
    "unclear",
  );
  const pack = createPack(alpine());
  pack.canopy = undefined;
  assert.equal(treeline(pack).found, "unclear");
});

// Published limits in feet. Sources: Lueck 1980 (Oregon State) for the closed
// forest and the last tree groves in the first one, the National Park Service
// and Corimanya et al. 2025 for nearby peaks of the next four, Franklin and
// Dyrness 1973 for the forest and scrub line, and Holland and Coen 1983.
for (const [slug, low, high] of [
  ["mt-bachelor", 7380, 8300],
  ["whistler-blackcomb", 5410, 6100],
  ["jackson-hole", 9350, 10380],
  ["breckenridge", 10950, 11890],
  ["whiteface", 4265, 4600],
  ["timberline-lodge", 5510, 6500],
  ["banff-sunshine", 6560, 7550],
])
  test(`the treeline of ${slug} agrees with published ones`, () => {
    const { found, elevation_m } = treeline(load(slug)),
      feet = elevation_m * FEET;
    assert.equal(found, "line");
    assert.ok(feet >= low && feet <= high, Math.round(feet) + " ft");
  });

test("low hills and forested summits are below the treeline", () => {
  for (const slug of ["killington", "abenaki", "nashoba-valley", "cannon"])
    assert.equal(treeline(load(slug)).found, "none", slug);
});

const peaksOf = (pack) => pack.places.filter((p) => p.kind === "peak");

test("a map that names only a knob still marks its summit", () => {
  const pack = createPack(alpine()),
    names = peaksOf(pack).map((p) => p.name);
  assert.deepEqual(names.sort(), ["Little Knob", "Testberg"]);
  const { summit } = pack;
  assert.equal(summit.name, "Testberg");
  assert.equal(summit.elevation_m, 850);
  assert.ok(Math.hypot(summit.x, summit.z) < 150, "it stands at the top");
  assert.equal(pack.find(summit.id), summit, "search and links reach it");
  // Nobody may take it for a name from OpenStreetMap.
  assert.match(summit.description, /highest/i);
});

test("a summit that OpenStreetMap names is marked once, under that name", () => {
  const pack = createPack(resort());
  assert.deepEqual(
    peaksOf(pack).map((p) => p.name),
    ["Testberg Peak"],
  );
  assert.equal(pack.summit.name, "Testberg Peak");
  assert.ok(Math.abs(pack.summit.elevation_m - 850) < 4);
});

/** Lifts that end at 700 m, 800 m beside the peak of the invented resort. */
const lower = (raw, peak = {}, x = 804) => {
  raw.mountain.elevation.summit_m = 700;
  raw.mountain.weather = {
    summit: { coordinates: [46, -73 + x / 77300], elevation_m: 700 },
  };
  Object.assign(raw.lodges.places[0], peak);
  return raw;
};
test("a named peak above the lifts counts as the summit", () => {
  const near = createPack(lower(resort(), { name: "Old Baldy" }));
  assert.equal(near.summit.name, "Old Baldy");
  // The slope has the same height on the other side of a second, distant peak.
  const across = (name) => {
    const raw = resort(
      {},
      {
        ground: (x, z) =>
          420 +
          430 * Math.exp(-((x + 1000) ** 2 + z * z) / 3e5) +
          280 * Math.exp(-((x - 1000) ** 2 + z * z) / 3e5),
      },
    );
    return createPack(lower(raw, { name, point: [-1000, 0] }, 1000)).summit;
  };
  assert.equal(across("Old Baldy").name, "Testberg");
  // The mountain that gave the resort its name is its summit at any distance.
  assert.equal(across("Mount Testberg").name, "Mount Testberg");
});

test("a pin at the last lift moves up to the crest beside it", () => {
  const raw = alpine();
  // The lift ends 80 m from the top, on ground that is a little lower.
  raw.mountain.weather = {
    summit: { coordinates: [46, -73], elevation_m: 850 },
  };
  raw.trails.features = raw.trails.features.slice(0, 1);
  const pack = createPack(raw),
    { summit } = pack,
    ground = pack.elevation(summit.x, summit.z);
  for (const [a, b] of [
    [60, 0],
    [-60, 0],
    [0, 60],
    [0, -60],
  ])
    assert.ok(ground > pack.elevation(summit.x + a, summit.z + b));
});

test("a feature that already uses the ID of the pin stays reachable", () => {
  const { summit } = createPack(alpine()),
    raw = alpine();
  raw.trails.features[0].id = summit.id;
  const pack = createPack(raw);
  assert.equal(pack.find(summit.id).name, "First Steps");
  assert.equal(pack.find(pack.summit.id), pack.summit);
});

test("where the lifts end on a slope, the pin stays at the top of the resort", () => {
  const { summit } = createPack(lower(alpine()));
  assert.equal(summit.name, "Testberg");
  assert.equal(summit.elevation_m, 700);
  assert.ok(Math.abs(summit.x - 804) < 5 && Math.abs(summit.z) < 5);
});

test("every mountain marks a summit at the height of its terrain", () => {
  for (const slug of slugs) {
    const pack = load(slug),
      { summit } = pack,
      ground = pack.elevation(summit.x, summit.z),
      line = treeline(pack);
    assert.ok(peaksOf(pack).includes(summit), slug);
    assert.ok(summit.name, slug);
    assert.ok(
      Math.abs(summit.elevation_m - ground) < 30,
      `${slug}: ${summit.elevation_m} m on ground of ${ground} m`,
    );
    assert.ok(
      summit.elevation_m > pack.mountain.elevation.summit_m - 50,
      `${slug}: ${summit.name} is too low`,
    );
    if (line.found === "line")
      assert.ok(line.elevation_m < summit.elevation_m, slug);
  }
});
