import test from "node:test";
import assert from "node:assert/strict";
import {
  frameFor,
  landCoverTiles,
  quadkeys,
  terrariumTiles,
} from "../pipeline/lib/frame.mjs";
import {
  namedSurveys,
  pickRasters,
  skipSurveys,
} from "../pipeline/lib/elevation.mjs";
import { buildLayers, markSeats } from "../pipeline/lib/layers.mjs";
import { resolveConfig } from "../pipeline/lib/config.mjs";
import { structures } from "../pipeline/lib/structures.mjs";
import { weatherStations } from "../pipeline/lib/weather.mjs";

const config = (extra = {}) =>
  resolveConfig({
    name: "Mount Example",
    slug: "example",
    region: "Ice Coast",
    state: "Vermont",
    center: [44, -72],
    lockCenter: true,
    radius_m: 2000,
    bbox: [-72.02, 43.99, -71.98, 44.01],
    ...extra,
  });
const frame = (c) => frameFor(c, c.radius_m);
let next = 1_000_000;
const at = (f, points) =>
  points.map(([x, z]) => {
    const [lat, lon] = f.locate(x, z);
    return { lat, lon };
  });
const way = (tags, points, id = next++) => ({
  type: "way",
  id,
  tags,
  geometry: at(frame(config()), points),
});
const slope = (x, z) => 700 - 0.3 * z;
const build = (elements, { structures, elevation = slope, ...extra } = {}) => {
  const c = config(extra);
  return buildLayers({
    config: c,
    structures,
    frame: frame(c),
    elements,
    streams: [],
    elevation,
    slopeAt: () => 17,
    // Hazard bits as on the grid: 1 is over 32°, 8 is a cliff candidate.
    flagsAt: (x, z) => (Math.hypot(x, z + 300) < 60 ? 9 : 1),
  });
};
const run = (tags, points, id) =>
  way({ "piste:type": "downhill", ...tags }, points, id);
const uphill = [
  [0, 600],
  [0, 0],
  [0, -600],
];

test("canopy tiles are found for any place on Earth", () => {
  assert.deepEqual(quadkeys([-72.8844, 43.556, -72.7356, 43.664], 10).sort(), [
    "0302330202",
    "0302330203",
    "0302330220",
    "0302330221",
  ]);
  assert.deepEqual(quadkeys([6.86, 45.92, 6.87, 45.93], 3), ["120"]);
  assert.deepEqual(quadkeys([170.1, -43.6, 170.2, -43.5], 2), ["31"]);
});
test("distant terrain tiles cover the whole frame", () => {
  const tiles = terrariumTiles([-72.2, 43.8, -71.8, 44.2], 11);
  const lon = tiles.map(({ x }) => (x / 2 ** 11) * 360 - 180);
  assert.ok(Math.min(...lon) <= -72.2);
  assert.ok(Math.max(...lon) + 360 / 2 ** 11 >= -71.8);
  const lat = (y) =>
    (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** 11))) * 180) / Math.PI;
  const rows = tiles.map(({ y }) => y);
  assert.ok(lat(Math.min(...rows)) >= 44.2);
  assert.ok(lat(Math.max(...rows) + 1) <= 43.8);
  assert.equal(tiles.length, new Set(rows).size * new Set(lon).size);
});
test("lidar beats coarser rasters, newest best project first, dead links dropped", async () => {
  const row = (Name, LowPS, Best, pubdate, file) => ({
    attributes: {
      Name,
      LowPS,
      Best,
      pubdate,
      URL: "https://example.org/" + file,
    },
  });
  const rows = [
    row("n45w073", 10.3, 1, 20240101, "seamless.tif"),
    row("Old_2013", 1, 900, 20140101, "old.tif"),
    row("New_2023", 1, 20, 20250101, "new.tif"),
    row("Gone_2020", 1, 30, 20210101, "gone.tif"),
  ];
  const alive = async (url) => !url.includes("gone");
  const { lidar } = await pickRasters(rows, alive);
  assert.deepEqual(
    lidar.map((r) => r.project),
    ["New_2023", "Old_2013"],
  );
  assert.deepEqual((await pickRasters([rows[0]], alive)).lidar, []);
});
test("a survey with false ground gives way to the next one, and a wrong name is reported", () => {
  const lidar = ["Bad_D23", "Good_2020", "Bad_D23", "Good_2018"].map(
    (project) => ({ project }),
  );
  const names = (skip) => skipSurveys(lidar, skip).lidar.map((r) => r.project);
  assert.deepEqual(names(["Bad_D23"]), ["Good_2020", "Good_2018"]);
  assert.deepEqual(
    names(undefined),
    lidar.map((r) => r.project),
  );
  assert.deepEqual(skipSurveys(lidar, ["Bad_D23", "Gone"]).unknown, ["Gone"]);
});
test("a survey that the 1 m catalog lacks is taken by its name, in the order given", async () => {
  const area = frameFor({ center: [44, -72] }, 2000),
    tile = (project, file) => ({
      downloadURL: `https://example.org/OPR/Projects/${project}/TIFF/${file}.tif`,
    }),
    items = [
      tile("Old_Lidar/Old_2012", "one"),
      tile("New_Lidar/New_2015", "two"),
      tile("Other_Lidar/Other_2016", "three"),
      tile("New_Lidar/New_2015", "four"),
    ],
    answer = async () => ({ total: items.length, items });
  const found = await namedSurveys(
    area,
    ["New_Lidar/New_2015", "Old_Lidar/Old_2012"],
    answer,
  );
  assert.deepEqual(
    found.map((r) => [r.project, r.url.split("/").pop()]),
    [
      ["New_2015", "two.tif"],
      ["New_2015", "four.tif"],
      ["Old_2012", "one.tif"],
    ],
  );
  await assert.rejects(
    namedSurveys(area, ["Gone_Lidar/Gone_2015"], answer),
    /Gone_2015/,
  );
  await assert.rejects(
    namedSurveys(area, ["New_Lidar/New_2015"], async () => ({
      total: 900,
      items,
    })),
    /[Ii]ncomplete/,
  );
});
test("only the tiles of a survey listed in feet are marked for conversion", async () => {
  const items = ["Meters_Lidar/Meters_2015", "Feet_Lidar/Feet_2017"].map(
    (project) => ({
      downloadURL: `https://example.org/OPR/Projects/${project}/TIFF/one.tif`,
    }),
  );
  const found = await namedSurveys(
    frameFor({ center: [44, -72] }, 2000),
    [
      "Meters_Lidar/Meters_2015",
      { survey: "Feet_Lidar/Feet_2017", heights: "feet" },
    ],
    async () => ({ total: items.length, items }),
  );
  assert.deepEqual(
    found.map((r) => [r.project, r.heights]),
    [
      ["Meters_2015", undefined],
      ["Feet_2017", "feet"],
    ],
  );
});

const archetypes = [
  [{ aerialway: "gondola", "aerialway:occupancy": "8" }, "gondola", 8],
  [{ aerialway: "mixed_lift", "aerialway:occupancy": "6" }, "chondola", 6],
  [{ aerialway: "cable_car", "aerialway:occupancy": "60" }, "tram", 60],
  [
    {
      aerialway: "chair_lift",
      "aerialway:occupancy": "6",
      "aerialway:bubble": "yes",
    },
    "bubble-6",
    6,
  ],
  [{ aerialway: "chair_lift", "aerialway:occupancy": "6" }, "six", 6],
  [{ aerialway: "chair_lift", name: "Summit Express Quad" }, "quad", 4],
  [{ aerialway: "chair_lift", name: "Valley Triple" }, "triple", 3],
  [{ aerialway: "chair_lift", "aerialway:occupancy": "1" }, "single", 1],
  [{ aerialway: "platter" }, "surface", 1],
  [{ aerialway: "t-bar" }, "surface", 2, "t-bar"],
  [{ aerialway: "j-bar" }, "surface", 1, "j-bar"],
  [{ aerialway: "rope_tow" }, "surface", 1, "rope"],
  [{ aerialway: "magic_carpet" }, "carpet", 1],
];
for (const [tags, archetype, seats, surface] of archetypes)
  test("OSM " + JSON.stringify(tags) + " becomes a " + archetype, () => {
    const [lift] = build([way({ name: "Lift", ...tags }, uphill)]).lifts
      .features;
    assert.equal(lift.archetype, archetype);
    assert.equal(lift.seats, seats);
    assert.equal(lift.surface, surface);
    assert.equal(lift.rise_m, 360);
    assert.ok(lift.minutes > 0);
  });
test("a rope tow that a person corrects to a conveyor is no longer a rope", () => {
  const { lifts } = build(
    [
      way({ aerialway: "rope_tow", name: "Belt" }, uphill, 61),
      way({ aerialway: "rope_tow", name: "Tow" }, uphill, 62),
    ],
    { lifts: { 61: { archetype: "carpet" } } },
  );
  assert.deepEqual(
    lifts.features.map((l) => [l.name, l.archetype, l.surface]),
    [
      ["Belt", "carpet", undefined],
      ["Tow", "surface", "rope"],
    ],
  );
});
test("a seat count that nobody recorded is marked as an estimate", () => {
  const { lifts, warnings } = build(
    [
      way({ aerialway: "chair_lift", name: "Unknown" }, uphill, 50),
      way({ aerialway: "gondola", name: "Cabins" }, uphill, 51),
      way({ aerialway: "cable_car", name: "Tram" }, uphill, 52),
      way({ aerialway: "mixed_lift", name: "Both" }, uphill, 53),
      way({ aerialway: "chair_lift", name: "Valley Triple" }, uphill, 54),
      way(
        { aerialway: "gondola", name: "Tagged", "aerialway:occupancy": "10" },
        uphill,
        55,
      ),
      way({ aerialway: "chair_lift", name: "Counted" }, uphill, 56),
      way({ aerialway: "chair_lift", name: "Modelled" }, uphill, 57),
      way({ aerialway: "gondola", name: "Colored" }, uphill, 58),
      // One or two people at a time say nothing about these.
      way({ aerialway: "magic_carpet", name: "Carpet" }, uphill, 59),
      way({ aerialway: "rope_tow", name: "Rope" }, uphill, 60),
    ],
    {
      lifts: {
        56: { seats: 4 },
        57: { archetype: "six" },
        58: { color: "#ff7a00" },
      },
    },
  );
  assert.deepEqual(
    lifts.features.map((l) => [l.name, l.seats, !!l.seatsEstimated]),
    [
      ["Unknown", 2, true],
      ["Cabins", 8, true],
      ["Tram", 60, true],
      ["Both", 6, true],
      ["Valley Triple", 3, false],
      ["Tagged", 10, false],
      ["Counted", 4, false],
      ["Modelled", 6, false],
      ["Colored", 8, true],
      ["Carpet", 1, false],
      ["Rope", 1, false],
    ],
  );
  assert.match(warnings.join("\n"), /51 \(Cabins\) has no seat count/);
});
test("a finished pack learns which of its seat counts were guesses", () => {
  const lifts = [
    ["1", "gondola", 8],
    ["2", "gondola", 8],
    ["3", "gondola", 15],
    ["4", "double", 2],
    ["5", "double", 2],
    ["6", "tram", 60],
    ["7", "surface", 1],
    ["8", "quad", 4, { seatsEstimated: true }],
    ["9", "quad", 4, { seatsEstimated: true }],
  ].map(([id, archetype, seats, extra]) => ({
    id,
    name: "Lift " + id,
    archetype,
    seats,
    ...extra,
  }));
  const tags = new Map([
    ["1", { aerialway: "gondola" }],
    ["2", { aerialway: "gondola", "aerialway:occupancy": "8" }],
    // Not the usual size, so somebody looked it up.
    ["3", { aerialway: "gondola" }],
    ["4", { aerialway: "chair_lift" }],
    ["5", { aerialway: "chair_lift" }],
    ["7", { aerialway: "platter" }],
    // Counted since the build.
    ["8", { aerialway: "chair_lift", "aerialway:occupancy": "4" }],
    // Lifts 6 and 9 left OpenStreetMap, so nothing new is known about them.
  ]);
  assert.deepEqual(markSeats(lifts, tags, { 5: { archetype: "double" } }), [
    "Lift 1",
    "Lift 4",
    "Lift 9",
  ]);
  assert.deepEqual(
    lifts.filter((l) => l.seatsEstimated).map((l) => l.id),
    ["1", "4", "9"],
  );
});
test("lifts board at the bottom even when OSM draws them downhill", () => {
  const [lift] = build([
    way({ aerialway: "chair_lift", name: "Backwards" }, [...uphill].reverse()),
  ]).lifts.features;
  assert.deepEqual(lift.path[0], [0, 600]);
});
test("a rebuilt lift takes its line, climb and ride time from the coordinates in the config", () => {
  const moved = [
    [100, 300],
    [100, -300],
  ];
  const [lift] = build(
    [
      way(
        {
          aerialway: "chair_lift",
          name: "Old Line",
          "aerialway:duration": "9",
        },
        uphill,
        61,
      ),
    ],
    {
      lifts: {
        61: {
          name: "New Line",
          seats: 4,
          // From top to bottom, which the builder turns around.
          coordinates: at(frame(config()), [...moved].reverse()).map((p) => [
            p.lat,
            p.lon,
          ]),
        },
      },
    },
  ).lifts.features;
  assert.equal(lift.name, "New Line");
  assert.deepEqual(
    lift.path.map((p) => p.map((v) => Math.round(v))),
    moved,
  );
  assert.equal(lift.rise_m, 180);
  // 626 m of rope at 2.3 m/s.
  assert.equal(lift.minutes, 4.5);
  assert.equal(lift.estimated, true);
  assert.equal(lift.point, undefined);
});
test("a gondola across a valley climbs from its lower station, not from the valley floor", () => {
  const valley = (x) => 100 + Math.abs(x);
  const [lift] = build(
    [
      way({ aerialway: "gondola", name: "Peak Link" }, [
        [-900, 0],
        [-300, 0],
        [850, 0],
      ]),
    ],
    { elevation: valley },
  ).lifts.features;
  assert.equal(lift.rise_m, 50);
});
test("a platter drawn as the loop of its rope climbs to the far end, and cabin rails are no lift", () => {
  const { lifts } = build([
    way({ aerialway: "platter", name: "Loop Platter" }, [
      [0, 0],
      [5, -200],
      [0, -400],
      [-5, -200],
      [0, 0],
    ]),
    way({ aerialway: "gondola", name: "Rails" }, [
      [300, 0],
      [300, -90],
      [310, 0],
    ]),
  ]);
  assert.deepEqual(
    lifts.features.map((l) => [l.name, l.path[0], l.path.at(-1), l.rise_m]),
    [["Loop Platter", [0, 0], [0, -400], 120]],
  );
});
test("retired lifts, goods lines and pylons are left out", () => {
  const { lifts } = build([
    way({ aerialway: "chair_lift", name: "Gone", abandoned: "yes" }, uphill),
    way({ aerialway: "chair_lift", name: "Shut", disused: "yes" }, uphill),
    way({ aerialway: "goods", name: "Freight" }, uphill),
    way({ aerialway: "zip_line", name: "Zip" }, uphill),
    way({ aerialway: "gondola" }, [
      [0, 0],
      [0, 4],
    ]),
    { type: "node", id: 8, lat: 44, lon: -72, tags: { aerialway: "pylon" } },
    way({ aerialway: "chair_lift", name: "Running" }, uphill),
  ]);
  assert.deepEqual(
    lifts.features.map((l) => l.name),
    ["Running"],
  );
});
test("a verified active chair can override a stale abandoned tag only on its own way", () => {
  const tagged = { aerialway: "chair_lift", abandoned: "yes" };
  const { lifts } = build(
    [
      way({ ...tagged, name: "Returning" }, uphill, 50),
      way({ ...tagged, name: "Gone" }, uphill, 51),
      way({ ...tagged, demolished: "yes", name: "Removed" }, uphill, 52),
    ],
    { lifts: { 50: { retired: false }, 52: { retired: false } } },
  );
  assert.deepEqual(
    lifts.features.map((l) => l.name),
    ["Returning"],
  );
  assert.equal(lifts.features[0].retired, false);
});
test("config corrects or removes a lift without touching code", () => {
  const { lifts } = build(
    [
      way({ aerialway: "chair_lift", name: "Old Triple" }, uphill, 50),
      way({ aerialway: "chair_lift", name: "Gone" }, uphill, 51),
    ],
    {
      lifts: {
        50: { name: "New Six", archetype: "bubble-6", color: "#ff7a00" },
        51: null,
      },
    },
  );
  assert.equal(lifts.features.length, 1);
  assert.equal(lifts.features[0].name, "New Six");
  assert.equal(lifts.features[0].seats, 6);
  assert.equal(lifts.features[0].color, "#ff7a00");
});
test("a correction for something OSM no longer has is reported", () => {
  const { warnings } = build([], { lifts: { 77: { name: "Ghost" } } });
  assert.match(warnings.join("\n"), /77/);
});

test("all five grades stay separate, with glade and night flags", () => {
  const grades = ["novice", "easy", "intermediate", "advanced", "expert"];
  const { trails } = build([
    ...grades.map((g, i) =>
      run({ name: g, "piste:difficulty": g }, [
        [i * 90, -300],
        [i * 90, 300],
      ]),
    ),
    run({ name: "Trees", "piste:difficulty": "expert", gladed: "yes" }, uphill),
    run({ name: "Lights", "piste:difficulty": "easy", lit: "yes" }, uphill),
  ]);
  const get = (n) => trails.features.find((t) => t.name === n);
  for (const g of grades) assert.equal(get(g).difficulty, g);
  assert.equal(get("Trees").glade, true);
  assert.equal(get("Lights").lit, true);
  assert.ok(!get("easy").lit && !get("easy").glade);
  assert.equal(get("easy").drop_m, 180);
});
test("one run mapped in pieces becomes one line, but a change of grade splits it", () => {
  const { trails } = build([
    run({ name: "Long", "piste:difficulty": "easy" }, [
      [0, -300],
      [0, 0],
    ]),
    run({ name: "Long", "piste:difficulty": "easy" }, [
      [0, 0],
      [0, 200],
    ]),
    run({ name: "Long", "piste:difficulty": "advanced" }, [
      [0, 200],
      [0, 400],
    ]),
  ]);
  assert.deepEqual(trails.features.map((t) => t.path.length).sort(), [2, 3]);
});
test("runs of a neighboring resort outside the bbox are left out", () => {
  const { trails } = build([
    run({ name: "Ours", "piste:difficulty": "easy" }, uphill),
    run({ name: "Theirs", "piste:difficulty": "easy" }, [
      [0, -1500],
      [0, -1900],
    ]),
  ]);
  assert.deepEqual(
    trails.features.map((t) => t.name),
    ["Ours"],
  );
});
test("freeride and former runs go to backcountry for review, never to the trail map", () => {
  const elements = [
    run({ name: "Maybe", "piste:difficulty": "freeride" }, uphill, 60),
    run({ name: "Reviewed", "piste:difficulty": "easy" }, uphill, 61),
    way({ "abandoned:piste:type": "downhill", name: "Lost" }, uphill, 62),
  ];
  const { trails, backcountry, warnings } = build(elements, {
    formerWays: [61],
  });
  assert.deepEqual(trails.features, []);
  assert.deepEqual(
    backcountry.features.map((f) => [f.name, f.kind]),
    [
      ["Maybe", "cut"],
      ["Reviewed", "cut"],
      ["Lost", "cut"],
    ],
  );
  assert.match(warnings.join("\n"), /freeride/i);
  const promoted = build(elements, {
    trails: { 60: { difficulty: "expert" } },
  });
  assert.equal(promoted.trails.features[0]?.name, "Maybe");
  const unrated = build(elements, { trails: { 60: { difficulty: null } } });
  assert.equal(unrated.trails.features[0]?.difficulty, null);
  assert.ok(!promoted.backcountry.features.some((f) => f.id === "60"));
});
test("tours clip at the map edge without a false connector and are not repeated as roads", () => {
  const { backcountry } = build([
    way({ "piste:type": "skitour", highway: "track" }, [
      [1500, 0],
      [2600, 30],
      [2800, 60],
      [1500, 90],
    ]),
  ]);
  const [a, b, ...rest] = backcountry.features;
  assert.deepEqual([a.kind, b.kind, rest.length], ["tour", "tour", 0]);
  assert.equal(a.path.at(-1)[0], 2000);
  assert.equal(b.path[0][0], 2000);
  assert.notDeepEqual(a.path.at(-1), b.path[0]);
});
test("a named corridor relation joins its pieces under one name", () => {
  const f = frame(config());
  const member = (ref, points) => ({
    type: "way",
    ref,
    geometry: at(f, points),
  });
  const { backcountry } = build(
    [
      {
        type: "relation",
        id: 9,
        tags: { route: "hiking", name: "raw" },
        members: [
          member(1001, [
            [-500, 0],
            [0, 0],
          ]),
          member(1002, [
            [0, 0],
            [500, 0],
          ]),
        ],
      },
    ],
    { corridors: { 9: "Ridge Path" } },
  );
  assert.equal(backcountry.features.length, 1);
  assert.equal(backcountry.features[0].name, "Ridge Path");
  assert.equal(backcountry.features[0].path.length, 3);
});
test("a note or correction for a piece follows it into the joined line", () => {
  const pieces = [
    [-500, 0],
    [0, 0],
    [500, 0],
  ];
  const { backcountry, trails, follow } = build(
    [
      way(
        { "piste:type": "skitour", name: "Traverse" },
        pieces.slice(0, 2),
        71,
      ),
      way({ "piste:type": "skitour", name: "Traverse" }, pieces.slice(1), 72),
      run({ name: "Long", "piste:difficulty": "easy" }, uphill.slice(0, 2), 73),
      run({ name: "Long", "piste:difficulty": "easy" }, uphill.slice(1), 74),
    ],
    { backcountry: { 72: { accessLabel: "Private land" } } },
  );
  assert.equal(backcountry.features.length, 1);
  assert.equal(backcountry.features[0].accessLabel, "Private land");
  const note = (targetType, targetId) =>
    follow({ id: "n", targetType, targetId }).targetId;
  assert.equal(note("offmap", "72"), backcountry.features[0].id);
  assert.equal(note("trail", "74"), trails.features[0].id);
  assert.equal(note("trail", "999"), "999");
});
test("a reviewed way joins the routes whatever its tags say", () => {
  const { backcountry, warnings } = build(
    [
      way(
        { highway: "secondary", name: "Route 108", "piste:type": "nordic" },
        uphill,
        76,
      ),
      way({ highway: "path", name: "Unlisted path" }, uphill, 77),
    ],
    { routes: { 76: { name: "Notch Road", kind: "tour" }, 78: {} } },
  );
  assert.deepEqual(
    backcountry.features.map((f) => [f.id, f.name, f.kind]),
    [["76", "Notch Road", "tour"]],
  );
  assert.match(warnings.join("\n"), /routes\.78/);
  const both = build(
    [run({ name: "Piste", "piste:difficulty": "easy" }, uphill, 79)],
    { routes: { 79: { kind: "tour" } } },
  );
  // One way, two features: the run keeps the ID and the tour gets its own.
  assert.equal(both.trails.features[0].id, "79");
  const [tour] = both.backcountry.features;
  assert.notEqual(tour.id, "79");
  const at = (targetType) => both.follow({ targetType, targetId: "79" });
  assert.equal(at("offmap").targetId, tour.id);
  assert.equal(at("trail").targetId, "79");
});
test("logging roads are tracks, and driveways are nothing", () => {
  const { backcountry } = build([
    way({ highway: "track", access: "private" }, uphill),
    way({ highway: "service", surface: "gravel" }, uphill),
    way({ highway: "service", surface: "gravel", service: "driveway" }, uphill),
  ]);
  assert.deepEqual(
    backcountry.features.map((f) => [f.kind, f.access]),
    [
      ["track", "private"],
      ["track", undefined],
    ],
  );
});

const square = (x, z, r = 20) => [
  [x - r, z - r],
  [x + r, z - r],
  [x + r, z + r],
  [x - r, z + r],
  [x - r, z - r],
];
test("a freeride line that a person listed as a route is a ski tour, with no review left", () => {
  const { trails, backcountry, warnings } = build(
    [
      run({ name: "Lift line", "piste:difficulty": "easy" }, uphill, 90),
      run({ "piste:difficulty": "freeride" }, uphill, 91),
    ],
    { routes: { 91: { name: "Far Bowl", kind: "tour" } } },
  );
  assert.deepEqual(
    trails.features.map((t) => t.id),
    ["90"],
  );
  const [bowl] = backcountry.features;
  assert.deepEqual(
    [bowl.id, bowl.name, bowl.kind, bowl.maxSlope_deg],
    ["91", "Far Bowl", "tour", 17],
  );
  assert.doesNotMatch(warnings.join(), /freeride/i);
});
test("a freeride line with a reviewed grade can be a run and a route", () => {
  const { trails, backcountry, warnings } = build(
    [run({ name: "Both", "piste:difficulty": "freeride" }, uphill, 92)],
    {
      trails: { 92: { difficulty: "expert" } },
      routes: { 92: { name: "Way up", kind: "tour" } },
    },
  );
  assert.deepEqual(
    trails.features.map((t) => [t.id, t.difficulty]),
    [["92", "expert"]],
  );
  assert.deepEqual(
    backcountry.features.map((f) => [f.id, f.kind]),
    [["route-92", "tour"]],
  );
  assert.doesNotMatch(warnings.join(), /freeride|matches nothing/i);
});
test("a lodge that OSM lacks can use its USA Structures outline, and keeps the BUILD_ID", () => {
  const outline = at(frame(config()), [
    [100, 100],
    [120, 100],
    [120, 130],
    [100, 130],
    [100, 100],
  ]).map((g) => [g.lon, g.lat]);
  const { lodges } = build(
    [way({ aerialway: "chair_lift", name: "Chair" }, uphill)],
    {
      lodges: { "lodge-ornl-42": { name: "Top Lodge" } },
      structures: [{ id: "lodge-ornl-42", outline }],
    },
  );
  const [top] = lodges.lodges;
  assert.deepEqual([top.id, top.name], ["lodge-ornl-42", "Top Lodge"]);
  assert.deepEqual(top.point.map(Math.round), [110, 115]);
  assert.equal(lodges.buildings.length, 1);
  assert.match(lodges.source, /USA Structures.*BUILD_ID 42/);
});
test("a BUILD_ID that two states share finds the building on this map", async () => {
  const building = (id, lon, lat) => ({
    properties: { BUILD_ID: id },
    geometry: {
      type: "Polygon",
      coordinates: [
        [
          [lon, lat],
          [lon + 0.001, lat],
          [lon, lat + 0.001],
          [lon, lat],
        ],
      ],
    },
  });
  const country = [building(42, -82.2, 38), building(42, -111.6, 40.6)];
  // Like the service: without an envelope it answers for the whole country.
  const service = async (url) => {
    const query = new URL(url).searchParams;
    const [west, south, east, north] = (
      query.get("geometry") ?? "-180,-90,180,90"
    )
      .split(",")
      .map(Number);
    return {
      features: country.filter(({ geometry }) => {
        const [lon, lat] = geometry.coordinates[0][0];
        return lon > west && lon < east && lat > south && lat < north;
      }),
    };
  };
  const utah = [-112, 40, -111, 41];
  const [found] = await structures([42], utah, service);
  assert.deepEqual(
    [found.id, found.outline[0]],
    ["lodge-ornl-42", [-111.6, 40.6]],
  );
  await assert.rejects(structures([43], utah, service), /no building 43/);
  await assert.rejects(
    structures([42], [-180, 0, 0, 90], service),
    /more than one building 42/,
  );
});
test("lodges come from OSM, and unknown services are never invented", () => {
  const { lodges } = build([
    way({ aerialway: "chair_lift", name: "Main Quad" }, uphill),
    way({ building: "yes", name: "Example Base Lodge" }, square(40, 620)),
    way({ building: "house", name: "Someone's House" }, square(600, 600)),
  ]);
  assert.deepEqual(
    lodges.lodges.map((l) => l.name),
    ["Example Base Lodge"],
  );
  assert.equal(lodges.lodges[0].dining, undefined);
  assert.equal(lodges.lodges[0].busyness, undefined);
  assert.equal(lodges.buildings.length, 2);
});
test("the builder supplies views, areas and labels that refer to real features", () => {
  const { view, trails, lifts, lodges } = build([
    way({ aerialway: "chair_lift", name: "Main Quad" }, uphill),
    run({ name: "Run", "piste:difficulty": "easy" }, uphill),
    way({ building: "yes", name: "Example Base Lodge" }, square(40, 620)),
    {
      type: "node",
      id: 5,
      ...at(frame(config()), [[0, -640]])[0],
      tags: { natural: "peak", name: "Mount Example" },
    },
  ]);
  assert.ok(view.cameras.length >= 3);
  assert.ok(view.cameras.some((c) => c.layers?.includes("steepness")));
  const [hero] = view.cameras;
  assert.ok(hero.eye[2] > 0, "the camera sits downhill of its target");
  assert.ok(view.areas.some((a) => a.name === "Mount Example"));
  const ids = [...trails.features, ...lifts.features, ...lodges.lodges].map(
    (f) => f.id,
  );
  const labels = view.cameras.flatMap((c) => c.labels ?? []);
  assert.ok(labels.length);
  for (const id of labels) assert.ok(ids.includes(id), id);
});
test("access roads near the base are lit, and unrelated streets are not", () => {
  const { roads } = build([
    way({ aerialway: "chair_lift", name: "Main Quad" }, uphill),
    way({ highway: "tertiary", name: "Mountain Road" }, [
      [30, 650],
      [30, 1900],
    ]),
    way({ highway: "residential", name: "Far Street" }, [
      [-1900, -1900],
      [-1500, -1900],
    ]),
  ]);
  assert.deepEqual(
    roads.features.map((r) => r.name),
    ["Mountain Road"],
  );
});
test("an unknown config key is refused before any download", () => {
  assert.throws(() => config({ elevaton: {} }), /elevaton/);
  assert.throws(() => resolveConfig({ name: "x" }), /slug/);
});

test("the resort is the winter sports area with its lifts, not a namesake next door", () => {
  const nordic = way(
    { landuse: "winter_sports", name: "Mount Example Outdoor Center" },
    square(0, 1500, 200),
  );
  const resort = {
    type: "relation",
    id: 900,
    tags: { landuse: "winter_sports", name: "Mount Example" },
    members: [
      {
        type: "way",
        role: "outer",
        ref: 901,
        geometry: at(frame(config()), square(0, 0, 900)),
      },
    ],
  };
  const { lifts, resortBy } = build(
    [
      nordic,
      resort,
      way({ aerialway: "chair_lift", name: "Main Quad" }, uphill),
      way({ aerialway: "chair_lift", name: "Second Quad" }, uphill),
      way({ aerialway: "magic_carpet", name: "Nordic Carpet" }, [
        [0, 1550],
        [0, 1500],
      ]),
    ],
    { bbox: undefined },
  );
  assert.match(resortBy, /Mount Example$/);
  assert.deepEqual(
    lifts.features.map((l) => l.name),
    ["Main Quad", "Second Quad"],
  );
});
test("without a mapped area, the resort is the lifts and runs that connect", () => {
  const { lifts, trails } = build(
    [
      way({ aerialway: "chair_lift", name: "Ours" }, uphill),
      run({ name: "Joined", "piste:difficulty": "easy" }, [
        [200, 500],
        [200, -500],
      ]),
      way({ aerialway: "chair_lift", name: "Neighbor" }, [
        [1500, 1500],
        [1500, 900],
      ]),
    ],
    { bbox: undefined },
  );
  assert.deepEqual(
    lifts.features.map((l) => l.name),
    ["Ours"],
  );
  assert.equal(trails.features.length, 1);
});

test("land cover tiles are named by their south-west corner in every hemisphere", () => {
  const names = (bounds) =>
    landCoverTiles(bounds).map((u) => /_([NS]\d+[EW]\d+)_/.exec(u)[1]);
  assert.deepEqual(names([-72.9, 43.5, -72.7, 43.7]), ["N42W075"]);
  assert.deepEqual(names([170.1, -43.6, 170.2, -43.5]), ["S45E168"]);
  assert.deepEqual(names([-0.1, 44.9, 0.1, 45.1]).sort(), [
    "N42E000",
    "N42W003",
    "N45E000",
    "N45W003",
  ]);
});

test("a resort mapped as two outlines keeps both, and grows to runs that touch it", () => {
  const f = frame(config());
  const outer = (ref, x) => ({
    type: "way",
    role: "outer",
    ref,
    geometry: at(f, square(x, 0, 700)),
  });
  const line = (x, z) => [
    [x, z + 300],
    [x, z - 300],
  ];
  const { lifts, trails } = build(
    [
      {
        type: "relation",
        id: 910,
        tags: { landuse: "winter_sports", name: "Mount Example" },
        members: [outer(911, -900), outer(912, 900)],
      },
      way(
        { landuse: "winter_sports", name: "Next Door" },
        square(0, -1700, 250),
      ),
      way({ aerialway: "chair_lift", name: "West A" }, line(-900, 0)),
      way({ aerialway: "chair_lift", name: "West B" }, line(-800, 0)),
      way({ aerialway: "chair_lift", name: "East" }, line(900, 0)),
      run({ name: "Outside but joined", "piste:difficulty": "expert" }, [
        [900, -300],
        [1000, -1200],
        [900, -1900],
      ]),
      run({ name: "Theirs", "piste:difficulty": "easy" }, [
        [880, -1290],
        [100, -1600],
        [0, -1700],
        [50, -1800],
      ]),
    ],
    { bbox: undefined },
  );
  assert.deepEqual(
    lifts.features.map((l) => l.name),
    ["West A", "West B", "East"],
  );
  assert.deepEqual(
    trails.features.map((t) => t.name),
    ["Outside but joined"],
  );
});
test("two unnamed patrol posts both appear", () => {
  const post = (id, x, z) => ({
    type: "node",
    id,
    ...at(frame(config()), [[x, z]])[0],
    tags: { amenity: "ski_patrol" },
  });
  const { lodges } = build([
    way({ aerialway: "chair_lift", name: "Main Quad" }, uphill),
    post(70, 20, 610),
    post(71, 20, -610),
  ]);
  assert.deepEqual(
    lodges.places.map((p) => [p.id, p.kind]),
    [
      ["70", "patrol"],
      ["71", "patrol"],
    ],
  );
});
test("a lift or run named after the ski patrol is no patrol post", () => {
  const { lodges, lifts } = build([
    way({ aerialway: "platter", name: "Platter (Ski Patrol Only)" }, uphill),
    run({ name: "Ski Patrol Way" }, uphill),
  ]);
  assert.equal(lifts.features.length, 1);
  assert.deepEqual(lodges.places, []);
});
test("a corrected seat count also corrects the ride time", () => {
  const chair = [way({ aerialway: "chair_lift", name: "Mystery" }, uphill, 80)];
  const ride = (lifts) => build(chair, { lifts }).lifts.features[0].minutes;
  assert.ok(ride({ 80: { seats: 6 } }) < ride({ 80: { seats: 2 } }) * 0.6);
});
test("a patrol place can name its lodge by ID or by name", () => {
  for (const lodge of ["90", "Example Base Lodge"]) {
    const { lodges } = build(
      [
        way({ aerialway: "chair_lift", name: "Main Quad" }, uphill),
        way(
          { building: "yes", name: "Example Base Lodge" },
          square(40, 620),
          90,
        ),
      ],
      { places: { Patrol: { kind: "patrol", lodge } } },
    );
    assert.deepEqual(lodges.places[0].point, [40, 620]);
    assert.equal(lodges.places[0].lodge, "90");
  }
});
const spot = (tags, x, z, id = next++) => ({
  type: "node",
  id,
  ...at(frame(config()), [[x, z]])[0],
  tags,
});
// One chair, and a long run that leaves it and comes back.
const hill = [
  way({ aerialway: "chair_lift", name: "Main Quad" }, uphill),
  run({ name: "Long Way Round", "piste:difficulty": "easy" }, [
    [0, -600],
    [900, -300],
    [900, 300],
    [0, 600],
  ]),
];
/** A dozen shops around a point, as on the main street of a town. */
const town = (x, z) =>
  Array.from({ length: 12 }, (_, i) =>
    spot({ shop: "gift", name: "Shop " + i }, x + (i % 4) * 20, z + i * 5),
  );
const names = (features) => features.map((f) => f.name).sort();
const food = ({ lodges }) =>
  names(lodges.places.filter((p) => p.kind === "food"));

test("a restaurant beside a run is on the map, however far the lifts are", () => {
  const found = build([
    ...hill,
    spot({ amenity: "restaurant", name: "Halfway Kitchen" }, 980, 0),
    way(
      { building: "yes", amenity: "restaurant", name: "Old Barn" },
      square(820, 100),
    ),
    spot({ amenity: "cafe;bar", name: "Two Cups" }, 900, -380),
    spot({ amenity: "restaurant", name: "Across the Valley" }, 1400, 0),
  ]);
  assert.deepEqual(food(found), ["Halfway Kitchen", "Old Barn", "Two Cups"]);
});
test("a short walk from the end of a lift or from a run is near enough", () => {
  const found = build([
    ...hill,
    spot({ amenity: "cafe", name: "Behind the Summit" }, 0, -780),
    spot({ amenity: "cafe", name: "Past the Summit" }, 0, -820),
    spot({ amenity: "cafe", name: "Under the Chair" }, 100, 0),
    spot({ amenity: "cafe", name: "Near the Run" }, 1040, 0),
    spot({ amenity: "cafe", name: "Off the Run" }, 1060, 0),
  ]);
  assert.deepEqual(food(found), ["Behind the Summit", "Near the Run"]);
});
test("restaurants inside a lodge appear beside the lodge, and the lodge itself only once", () => {
  const found = build(
    [
      ...hill,
      way(
        { building: "yes", amenity: "restaurant", name: "Daylodge" },
        square(40, 620),
        90,
      ),
      spot({ amenity: "restaurant", name: "Wizard's Table" }, 42, 622),
      spot({ amenity: "restaurant", name: "Daylodge" }, 45, 625),
    ],
    { lodges: { 90: { name: "Example Base Lodge" } } },
  );
  const [lodge] = found.lodges.lodges;
  assert.deepEqual(names(found.lodges.lodges), ["Example Base Lodge"]);
  assert.deepEqual(food(found), ["Wizard's Table"]);
  // The label of the lodge covers the restaurant, so its card has to name it.
  assert.equal(lodge.dining, "Wizard's Table");
});
test("a restaurant mapped as a point and as a building appears once", () => {
  const found = build([
    ...hill,
    spot({ amenity: "restaurant", name: "Café Étoile" }, 960, 5),
    way(
      {
        building: "yes",
        amenity: "restaurant",
        name: "Cafe Etoile Restaurant",
      },
      square(970, 0),
    ),
  ]);
  assert.equal(food(found).length, 1);
});
test("alpine huts by a run are lodges, and huts out in the hills are left out", () => {
  const { lodges } = build([
    ...hill,
    way(
      {
        building: "chalet",
        tourism: "alpine_hut",
        amenity: "restaurant",
        name: "Rifugio Esempio",
      },
      square(980, 0),
    ),
    spot({ amenity: "restaurant", name: "Esempio" }, 985, 5),
    spot({ tourism: "alpine_hut", name: "Example Hütte" }, 900, 380),
    spot({ tourism: "wilderness_hut", name: "Bothy" }, 800, -250),
    spot({ tourism: "alpine_hut", name: "Faraway Hut" }, -900, 0),
  ]);
  assert.deepEqual(names(lodges.lodges), [
    "Bothy",
    "Example Hütte",
    "Rifugio Esempio",
  ]);
  assert.deepEqual(lodges.places, []);
  const [hut] = lodges.lodges.filter((l) => l.name === "Rifugio Esempio");
  assert.ok(hut.amenities.includes("restaurant"));
});
test("a named warming shelter is on the map, and bus, picnic and unnamed shelters are not", () => {
  const shelter = (name, x, z, tags) =>
    spot({ amenity: "shelter", name, ...tags }, x, z);
  const { lodges } = build([
    ...hill,
    shelter("Summit Shelter", 20, -620),
    shelter("Glade Hut", 960, 100, { shelter_type: "basic_hut" }),
    shelter("Base Area Stop", 30, 640, { shelter_type: "public_transport" }),
    shelter("Meadow Pavilion", 940, -100, { shelter_type: "picnic_shelter" }),
    shelter(undefined, 880, 200),
    shelter("Boulder Cave", 870, 250, { shelter_type: "rock_shelter" }),
    shelter("Lot B", 60, 640, { highway: "bus_stop" }),
  ]);
  assert.deepEqual(names(lodges.lodges), ["Glade Hut", "Summit Shelter"]);
  assert.deepEqual(lodges.places, []);
});
test("a town at the lifts keeps its restaurants to itself, except at the snow", () => {
  const found = build([
    ...hill,
    ...town(100, 620),
    spot({ amenity: "restaurant", name: "Main Street Sushi" }, 150, 640),
    spot({ amenity: "bar", name: "Slopeside Bar" }, 20, 640),
    way({ building: "hotel", name: "Grand Hotel" }, square(50, 650)),
    spot({ amenity: "restaurant", name: "Hotel Dining Room" }, 50, 650),
    spot({ tourism: "alpine_hut", name: "Hostel on the Square" }, 160, 660),
  ]);
  assert.deepEqual(food(found), ["Slopeside Bar"]);
  assert.deepEqual(found.lodges.lodges, []);
});
test("a hotel restaurant counts when skiers can reach it from the run", () => {
  const hotel = (x, z) =>
    way(
      { building: "yes", tourism: "hotel", name: "Hotel " + x },
      square(x, z),
    );
  const found = build([
    ...hill,
    hotel(950, 0),
    spot({ amenity: "restaurant", name: "Terrace" }, 950, 0),
    hotel(1020, 0),
    spot({ amenity: "restaurant", name: "Guests' Dining" }, 1020, 0),
  ]);
  assert.deepEqual(food(found), ["Terrace"]);
});
test("closed, private and summer restaurants stay off the map", () => {
  const cafe = (name, x, tags) =>
    spot({ amenity: "cafe", name, ...tags }, x, 350);
  const found = build([
    ...hill,
    cafe("Open Cafe", 700, {}),
    cafe("Members Cafe", 720, { access: "private" }),
    cafe("Former Cafe", 740, { disused: "yes" }),
    cafe("Lake Cafe", 760, { seasonal: "summer" }),
  ]);
  assert.deepEqual(food(found), ["Open Cafe"]);
});
test("the config can remove a hut or restaurant, and keep one that the rules leave out", () => {
  const found = build(
    [
      ...hill,
      ...town(100, 620),
      spot({ amenity: "restaurant", name: "Main Street Sushi" }, 150, 640, 70),
      spot({ amenity: "restaurant", name: "Halfway Kitchen" }, 980, 0, 71),
      spot({ tourism: "alpine_hut", name: "Example Hut" }, 900, 380, 72),
      spot({ amenity: "shelter", name: "Glade Hut" }, 960, 100, 73),
    ],
    {
      // Shop 3 needs no removal, but the entry still names something real.
      places: { 70: {}, 71: null, "Shop 3": null },
      lodges: { 72: null, 73: { name: "Glade Warming Hut" } },
    },
  );
  assert.deepEqual(food(found), ["Main Street Sushi"]);
  assert.deepEqual(names(found.lodges.lodges), ["Glade Warming Hut"]);
  assert.doesNotMatch(found.warnings.join(), /matches nothing/);
});
test("a hut never hides the peak or the patrol post that it is named after", () => {
  const { lodges } = build([
    ...hill,
    spot({ tourism: "alpine_hut", name: "Mount Example" }, 900, 200),
    spot({ natural: "peak", name: "Mount Example" }, 0, -620),
    spot({ amenity: "shelter", name: "Ski Patrol Hut" }, 20, 610),
    spot(
      { amenity: "shelter", name: "Top Shack", emergency: "first_aid" },
      20,
      -610,
    ),
  ]);
  assert.deepEqual(names(lodges.lodges), ["Mount Example"]);
  assert.deepEqual(lodges.places.map((p) => [p.kind, p.name]).sort(), [
    ["patrol", "Ski Patrol Hut"],
    ["patrol", "Top Shack"],
    ["peak", "Mount Example"],
  ]);
});
test("when two entries map one place, the one that the config names stays", () => {
  const found = build(
    [
      ...hill,
      way(
        { building: "yes", tourism: "alpine_hut", name: "Glade Hut" },
        square(980, 0),
      ),
      spot({ tourism: "alpine_hut", name: "Glade Hut" }, 985, 5, 72),
      spot({ amenity: "cafe", name: "Café Étoile" }, 900, 380, 73),
      way(
        {
          building: "yes",
          amenity: "restaurant",
          name: "Cafe Etoile Restaurant",
        },
        square(910, 390),
        74,
      ),
    ],
    {
      lodges: { 72: { description: "Ring the bell." } },
      places: { 74: { name: "The Star" } },
    },
  );
  assert.deepEqual(
    found.lodges.lodges.map((l) => [l.name, l.description]),
    [["Glade Hut", "Ring the bell."]],
  );
  assert.deepEqual(food(found), ["The Star"]);
  assert.doesNotMatch(found.warnings.join(), /matches nothing/);
});
test("a mid-mountain lodge that serves food is found by its run", () => {
  const { lodges } = build([
    ...hill,
    way(
      { building: "yes", amenity: "restaurant", name: "Mid-Mountain Lodge" },
      square(980, 0),
    ),
    way({ building: "yes", name: "Smith Family Lodge" }, square(960, 200)),
  ]);
  assert.deepEqual(names(lodges.lodges), ["Mid-Mountain Lodge"]);
});
test("a place without coordinates can sit in a lodge that the config names", () => {
  const found = build(
    [
      ...hill,
      way({ building: "yes", name: "Example Base Lodge" }, square(40, 620), 90),
    ],
    { places: { "Upstairs Grill": { kind: "food", lodge: "90" } } },
  );
  assert.deepEqual(food(found), ["Upstairs Grill"]);
  assert.equal(found.lodges.lodges[0].dining, "Upstairs Grill");
  assert.deepEqual(found.lodges.places[0].point, [40, 620]);
});
test("a tour that leaves and returns keeps a different ID for each piece", () => {
  const tour = (points, id) =>
    way({ "piste:type": "skitour", name: "Loop" }, points, id);
  const { backcountry } = build([
    tour(
      [
        [1500, 0],
        [2600, 30],
        [2800, 600],
        [1500, 900],
      ],
      100,
    ),
    tour(
      [
        [1500, 900],
        [1200, 900],
      ],
      200,
    ),
  ]);
  const ids = backcountry.features.map((f) => f.id);
  assert.equal(ids.length, 2);
  assert.equal(new Set(ids).size, 2);
});

test("a run tagged only on its route relation is part of the resort", () => {
  const points = [
    [30, 500],
    [30, -500],
  ];
  const { trails } = build(
    [
      way({ aerialway: "chair_lift", name: "Main Quad" }, uphill),
      way({}, points, 95),
      {
        type: "relation",
        id: 96,
        tags: {
          type: "route",
          route: "piste",
          "piste:type": "downhill",
          "piste:difficulty": "advanced",
          name: "Relation Run",
        },
        members: [
          { type: "way", ref: 95, geometry: at(frame(config()), points) },
        ],
      },
    ],
    { bbox: undefined },
  );
  assert.deepEqual(
    trails.features.map((t) => [t.name, t.difficulty]),
    [["Relation Run", "advanced"]],
  );
});

test("a lake that reaches off the map does not stop the build", () => {
  const f = frame(config());
  const lake = (id, geometry) => ({
    type: "relation",
    id,
    tags: { natural: "water", name: "Lake " + id },
    members: geometry.map((g, i) => ({
      type: "way",
      role: "outer",
      ref: id * 10 + i,
      geometry: g,
    })),
  });
  const { streams } = build([
    lake(40, [at(f, square(500, 500)), []]),
    lake(41, [[null, null], []]),
  ]);
  assert.deepEqual(
    streams.features.map((s) => s.name),
    ["Lake 40"],
  );
});

test("only a map that asks for channels gets the facts about its water", () => {
  const creek = way({ waterway: "stream", tunnel: "culvert" }, uphill),
    layer = (extra) => build([creek], extra).streams.features[0];
  assert.deepEqual(Object.keys(layer({})), ["path"]);
  assert.equal(layer({ channels: true }).kind, "stream");
  assert.equal(layer({ channels: true }).underground, true);
});

test("a run mapped only as an area is drawn as one, unless a line already shows it", () => {
  const outline = square(0, 0, 150);
  const { trails, warnings } = build([
    run(
      { name: "The Woods", "piste:difficulty": "advanced", gladed: "yes" },
      outline,
      70,
    ),
    run({ name: "Main", "piste:difficulty": "easy", area: "yes" }, outline, 71),
    run({ name: "Main", "piste:difficulty": "easy" }, uphill, 72),
  ]);
  const woods = trails.features.find((t) => t.id === "70");
  assert.deepEqual(
    [woods.name, woods.area, woods.glade, woods.difficulty],
    ["The Woods", true, true, "advanced"],
  );
  assert.equal(woods.length_m, undefined);
  assert.deepEqual(trails.features.map((t) => t.id).sort(), ["70", "72"]);
  assert.doesNotMatch(warnings.join(), /\b7[012]\b/);
});
test("two glades that share a name are both drawn, and a run's own width is not", () => {
  const glade = { "piste:difficulty": "expert", gladed: "yes" };
  const { trails } = build([
    run({ name: "Riches", ...glade }, square(-900, 0, 150), 90),
    run({ name: "Riches", ...glade }, square(900, 0, 150), 91),
    run({ ...glade }, square(900, 900, 150), 92),
    run({ "piste:difficulty": "easy", area: "yes" }, square(0, 0, 150), 93),
    run({ name: "Main", "piste:difficulty": "easy" }, uphill, 94),
  ]);
  assert.deepEqual(
    trails.features.filter((t) => t.area).map((t) => t.id),
    ["90", "91", "92"],
  );
});
test("tours and cuts report their steepest ground, nearby cliffs and outlines", () => {
  const { backcountry } = build([
    way({ "piste:type": "skitour", name: "Slide" }, uphill, 95),
    way({ "piste:type": "skitour", name: "Bowl", area: "yes" }, square(0, 900)),
    way({ "piste:type": "skitour", name: "Gentle" }, [
      [900, 0],
      [900, 500],
    ]),
    way({ highway: "track" }, uphill, 96),
    way({ "abandoned:piste:type": "downhill", name: "Lost" }, uphill, 97),
  ]);
  const get = (n) => backcountry.features.find((f) => f.name === n);
  assert.deepEqual(
    [get("Slide").maxSlope_deg, get("Slide").nearCliff],
    [17, true],
  );
  assert.equal(get("Gentle").nearCliff, undefined);
  assert.deepEqual(
    [get("Lost").maxSlope_deg, get("Lost").nearCliff],
    [17, true],
  );
  assert.equal(get("Bowl").area, true);
  assert.equal(get("Bowl").maxSlope_deg, undefined);
  assert.equal(get("Forest track").maxSlope_deg, undefined);
});
test("a freeride area waits for a review, like a freeride line", () => {
  const elements = [
    run(
      { name: "Edge", "piste:difficulty": "freeride", area: "yes" },
      square(0, 0, 150),
      80,
    ),
  ];
  const { trails, warnings } = build(elements);
  assert.deepEqual(trails.features, []);
  assert.match(warnings.join(), /freeride.*80.*Edge/i);
  const reviewed = build(elements, {
    trails: { 80: { difficulty: "expert" } },
  });
  assert.equal(reviewed.trails.features[0]?.area, true);
});

test("a new mountain learns its time zone from its own weather service", async (t) => {
  const view = {
    top: [0, 0],
    bottom: [500, 500],
    elevation: { summit_m: 900, base_m: 500 },
  };
  const hosts = new Set();
  const replies = {
    points: {
      properties: {
        timeZone: "America/New_York",
        observationStations: "https://api.weather.gov/list",
        forecastHourly: "https://api.weather.gov/hourly",
        gridId: "XYZ",
      },
    },
    list: {
      features: [
        {
          id: "https://api.weather.gov/stations/KXYZ",
          properties: { name: "Example Airport" },
        },
      ],
    },
    collections: {
      features: [
        ["AST", [-71, 44.4]],
        ["EST", [-72, 44.1]],
      ].map(([TIMEZONE, coordinates]) => ({
        geometry: { coordinates },
        properties: { TIMEZONE },
      })),
    },
  };
  t.mock.method(globalThis, "fetch", async (url) => {
    const { host, pathname } = new URL(url);
    hosts.add(host);
    return Response.json(replies[pathname.split("/")[1]]);
  });
  const zone = async (country) => {
    const c = config({ country });
    return weatherStations(c, frame(c), view);
  };
  const us = await zone("US");
  assert.equal(us.timezone, "America/New_York");
  assert.equal(us.stations.nws.label, "NWS XYZ and Example Airport");
  assert.equal((await zone("CA")).timezone, "America/Toronto");
  assert.deepEqual([...hosts], ["api.weather.gov", "api.weather.gc.ca"]);
  // Elsewhere a person names it, and no service is asked.
  hosts.clear();
  const c = config({ country: "NZ", timezone: "Pacific/Auckland" });
  const far = await weatherStations(c, frame(c), view);
  assert.equal(far.timezone, "Pacific/Auckland");
  assert.deepEqual([...hosts], []);
});

test("reviewed routes keep boundary exits without drawing unreviewed descents or tracks", () => {
  const { backcountry } = build(
    [
      way({ "piste:type": "skitour", name: "Inside" }, uphill, 31),
      way({ "piste:type": "skitour", name: "Outside" }, uphill, 32),
      way({ highway: "track" }, uphill, 33),
    ],
    {
      reviewedRoutesOnly: true,
      routes: { 31: { kind: "tour" } },
      markers: [
        { id: "gate", name: "Gate", kind: "exit", coordinates: [44, -72] },
      ],
    },
  );
  assert.deepEqual(
    backcountry.features.map((f) => f.name),
    ["Inside", "Gate"],
  );
});

test("an excluded boundary crossing does not warn that a resort run was clipped", () => {
  const { warnings } = build(
    [
      run(
        { name: "Boundary" },
        [
          [0, 0],
          [0, 2300],
        ],
        98,
      ),
      run({ name: "Inside" }, uphill, 99),
    ],
    { trails: { 98: null } },
  );
  assert.ok(!warnings.some((s) => s.includes("edge of the terrain")));
});

test("grooming stops at the end of a tagged downhill section", () => {
  const { trails } = build(
    ["classic", undefined, "classic+mogul", "backcountry"].map((tag, i) =>
      run({ name: "Long", "piste:grooming": tag }, [
        [0, i * 200],
        [0, i * 200 + 200],
      ]),
    ),
  );
  assert.deepEqual(
    trails.features.map((t) => t.grooming),
    ["classic", "unknown", "classic+mogul", "backcountry"],
  );
});

test("houses far from every run and lift are left out, and those of the village stay", () => {
  const house = (name, x) =>
    way({ building: "house", name }, [
      [x, 0],
      [x + 12, 0],
      [x + 12, 12],
      [x, 12],
      [x, 0],
    ]);
  const { lodges } = build([
    run({ name: "Main", "piste:difficulty": "easy" }, uphill),
    house("Village", 400),
    house("Across the lake", 1500),
  ]);
  assert.deepEqual(
    lodges.buildings.map((b) => b.name),
    ["Village"],
  );
});
