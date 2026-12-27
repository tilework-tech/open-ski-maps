// What people checked by hand on each mountain. A rebuild or an import that
// loses one of these decisions fails here.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { load, slugs } from "./packs.mjs";

const catalog = JSON.parse(
  readFileSync(new URL("../mountains/index.json", import.meta.url), "utf8"),
);
const live = catalog.filter((m) => m.status === "live");

// Exact totals from the reviewed sources. After an intended refresh of the map
// data, review the difference and update the row.
// slug, mapped runs, lifts, lit runs, off-map features, notes
const counts = [
  ["attitash", 87, 8, 1, 102, 3],
  ["belleayre", 67, 8, 0, 74, 4],
  ["berkshire-east", 41, 6, 15, 70, 6],
  ["bolton-valley", 84, 6, 5, 136, 4],
  ["bretton-woods", 115, 9, 2, 101, 5],
  ["bromley", 70, 8, 0, 65, 2],
  ["burke", 74, 5, 0, 151, 5],
  ["cannon", 114, 10, 0, 66, 5],
  ["cranmore", 60, 7, 7, 132, 4],
  ["dartmouth-skiway", 53, 4, 0, 114, 2],
  ["gore", 114, 14, 1, 54, 12],
  ["gunstock", 74, 6, 35, 222, 3],
  ["hunter-mountain", 68, 10, 0, 114, 4],
  ["jay-peak", 100, 9, 0, 50, 6],
  ["jiminy-peak", 44, 8, 19, 86, 6],
  ["le-massif", 86, 9, 0, 134, 1],
  ["loon", 91, 11, 0, 71, 7],
  ["mad-river-glen", 76, 5, 0, 75, 3],
  ["magic-mountain", 68, 5, 0, 102, 2],
  ["middlebury-snow-bowl", 27, 4, 4, 135, 2],
  ["mont-sainte-anne", 78, 9, 19, 117, 1],
  ["mont-tremblant", 157, 15, 2, 151, 1],
  ["mount-snow", 107, 19, 0, 128, 2],
  ["mount-sunapee", 87, 8, 0, 157, 3],
  ["okemo", 132, 21, 0, 67, 3],
  ["pico", 77, 5, 0, 132, 6],
  ["ragged-mountain", 48, 5, 0, 219, 3],
  ["saddleback", 76, 5, 0, 92, 2],
  ["saskadena-six", 40, 2, 0, 101, 3],
  ["smugglers-notch", 110, 9, 0, 132, 4],
  ["stowe", 147, 12, 0, 245, 5],
  ["stratton", 133, 16, 0, 162, 2],
  ["sugarbush", 142, 16, 0, 92, 3],
  ["sugarloaf", 147, 14, 0, 139, 2],
  ["sunday-river", 149, 20, 9, 165, 5],
  ["wachusett-mountain", 38, 8, 21, 133, 33],
  ["waterville-valley", 81, 10, 0, 74, 4],
  ["whiteface", 100, 11, 0, 35, 2],
  ["wildcat", 50, 4, 0, 134, 30],
  ["windham-mountain", 54, 10, 0, 55, 2],
];
// Lifts whose model says something about the place.
const lifts = {
  "bolton-valley": [["Wilderness", { midUnload: 17 }]],
  bromley: [["Lord's Prayer T-Bar", { surface: "t-bar" }]],
  cannon: [
    ["Cannon Mountain Aerial Tramway II", { archetype: "tram", retired: true }],
    ["Valar", { surface: "t-bar" }],
    ["Huckerbrook Handle Tow", { surface: "rope" }],
  ],
  "jay-peak": [["Aerial Tram", { archetype: "tram", seats: 60 }]],
  "le-massif": [["Massif Express", { archetype: "gondola", seats: 8 }]],
  loon: [
    ["Kancamagus 8", { archetype: "bubble-8" }],
    ["Tote Road Quad", { transfer: true }],
  ],
  "mad-river-glen": [
    [
      "Single Chair",
      { archetype: "single", midUnload: 15, skipTowers: [1, 24] },
    ],
  ],
  "mont-sainte-anne": [
    ["L'Express du Sud", { archetype: "bubble-4" }],
    ["L'Échappée", { surface: "t-bar" }],
  ],
  "mont-tremblant": [["Duncan Express", { archetype: "quad" }]],
  "mount-snow": [["Bluebird Express #17", { archetype: "bubble-6" }]],
  okemo: [["Sunburst Six", { archetype: "bubble-6", color: "#ff8118" }]],
  stowe: [
    ["Over Easy Transfer Gondola", { archetype: "gondola", transfer: true }],
  ],
  stratton: [["Summit Gondola", { archetype: "gondola", seats: 10 }]],
  sugarbush: [
    ["Slide Brook Express Quad", { archetype: "quad", transfer: true }],
    ["Castlerock Double", { archetype: "double", skipTowers: [6, 11] }],
  ],
  "sunday-river": [
    ["Chondola", { archetype: "chondola", seats: 6 }],
    ["Jordan 8", { archetype: "bubble-8", color: "#ec2037" }],
  ],
  "waterville-valley": [
    ["Tecumseh Express", { archetype: "bubble-6", color: "#617380" }],
  ],
  whiteface: [["Cloudsplitter Gondola", { archetype: "gondola" }]],
};
// Every outline and warned route, by count.
const outlines = {
  attitash: 2,
  belleayre: 7,
  bromley: 3,
  cannon: 5,
  gore: 1,
  "hunter-mountain": 1,
  loon: 1,
  "mount-snow": 4,
  pico: 1,
  "ragged-mountain": 16,
  saddleback: 3,
  stowe: 4,
  stratton: 5,
  wildcat: 7,
};
const steep = {
  "le-massif": 19,
  "middlebury-snow-bowl": 85,
  "mont-sainte-anne": 9,
  "mont-tremblant": 26,
  "mount-snow": 1,
  "mount-sunapee": 7,
  sugarloaf: 18,
  whiteface: 2,
};
const areas = {
  belleayre: ["Belleayre Glades", "Papoose Landing Learning Area"],
  bromley: ["Everglade", "Avalanche Glade", "The Plunge"],
  "hunter-mountain": ["Woodstock"],
  "mount-snow": ["Olympic Glades"],
  "ragged-mountain": ["The Abyss", "Miss Behavin'"],
  stowe: ["Nosedive Glades"],
  wildcat: ["Bonus Woods"],
  stratton: ["Diamond in the Rough"],
};
const warnings = {
  attitash: /Managed Nordic trail/,
  belleayre: /Private land · No access assumed/,
  "berkshire-east": /Hiking only · Skiing prohibited/,
  burke: /Nordic network · check access/,
  "dartmouth-skiway": /Restricted · Forestry access/,
  gunstock: /Managed Nordic trail/,
  killington: /Private land below/,
  "le-massif": /access unverified/,
  "ragged-mountain": /Abandoned · Access unverified/,
  sugarbush: /Unpatrolled terrain/,
  "windham-mountain": /Multi-use · Skiing mapped/,
};

test("41 mountains are live, and each has its own pack folder", () => {
  assert.equal(live.length, 41);
  assert.deepEqual(live.map((m) => m.slug).sort(), [...slugs].sort());
  assert.deepEqual(
    [...counts.map(([slug]) => slug), "killington"].sort(),
    [...slugs].sort(),
  );
});
test("no web address belongs to two mountains", () => {
  const all = catalog.flatMap((m) => [m.slug, ...(m.aliases ?? [])]);
  assert.equal(new Set(all).size, all.length);
});
for (const [slug, runs, liftCount, lit, offmap, notes] of counts)
  test(
    slug + " keeps its reviewed runs, lifts, lights, routes and notes",
    () => {
      const pack = load(slug);
      assert.deepEqual(
        {
          runs: pack.trails.filter((t) => !t.area).length,
          lifts: pack.lifts.length,
          lit: pack.trails.filter((t) => t.lit).length,
          offmap: pack.offmap.length,
          notes: pack.notes.length,
        },
        { runs, lifts: liftCount, lit, offmap, notes },
      );
      for (const [name, facts] of lifts[slug] ?? []) {
        const lift = pack.lifts.find((l) => l.name === name);
        assert.ok(lift, name);
        for (const [key, value] of Object.entries(facts))
          assert.deepEqual(lift[key], value, name + " " + key);
      }
    },
  );
test("no outline or steepness warning gets lost", () => {
  for (const slug of slugs) {
    const { trails, offmap } = load(slug);
    assert.equal(
      trails.filter((t) => t.area).length,
      outlines[slug] ?? 0,
      slug + " areas",
    );
    assert.equal(
      offmap.filter((f) => f.maxSlope_deg != null).length,
      steep[slug] ?? 0,
      slug + " pitches",
    );
  }
  assert.equal(load("sugarloaf").offmap.filter((f) => f.area).length, 3);
  assert.ok(
    load("whiteface").offmap.some((f) => f.nearCliff),
    "the slides at Whiteface pass cliffs",
  );
});
for (const [slug, names] of Object.entries(areas))
  test(slug + " shows its mapped areas under their own names", () => {
    const found = load(slug).trails.filter((t) => t.area);
    for (const name of names)
      assert.ok(
        found.some((t) => t.name === name),
        name,
      );
  });
for (const [slug, label] of Object.entries(warnings))
  test(slug + " warns about access on its routes", () =>
    assert.ok(load(slug).offmap.some((f) => label.test(f.accessLabel ?? ""))),
  );
test("the catalog's night skiing column matches the lit runs on each map", () => {
  for (const { slug, night } of live) {
    const { mountain, trails } = load(slug);
    assert.equal(
      mountain.nightSkiing.available === true || trails.some((t) => t.lit),
      night,
      slug,
    );
  }
});
test("catalog centers fall inside each mountain's terrain", () => {
  for (const { slug, center } of live) {
    const [west, south, east, north] = load(slug).mountain.bounds;
    const [lon, lat] = center;
    assert.ok(lon > west && lon < east && lat > south && lat < north, slug);
  }
});
