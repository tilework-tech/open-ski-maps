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
  ["big-bear", 17, 6, 0, 53, 4],
  ["black-mountain", 66, 5, 0, 255, 1],
  ["black-mountain-of-maine", 34, 3, 0, 44, 3],
  ["blue", 39, 13, 34, 31, 1],
  ["blue-knob", 31, 5, 13, 354, 3],
  ["bolton-valley", 84, 6, 5, 136, 4],
  ["bousquet-mountain", 18, 3, 12, 66, 2],
  ["bretton-woods", 115, 9, 2, 101, 5],
  ["bristol-mountain", 40, 6, 37, 29, 3],
  ["bromley", 70, 8, 0, 65, 2],
  ["bromont", 99, 11, 67, 329, 1],
  ["burke", 74, 5, 0, 151, 5],
  ["calabogie-peaks", 27, 3, 0, 173, 3],
  ["camden-snow-bowl", 31, 4, 0, 42, 4],
  ["camelback", 37, 11, 24, 29, 1],
  ["canaan-valley", 39, 6, 0, 114, 4],
  ["cannon", 114, 10, 0, 66, 5],
  ["catamount", 45, 7, 0, 53, 11],
  ["centre-de-ski-le-relais", 33, 7, 18, 113, 3],
  ["cranmore", 60, 7, 7, 132, 4],
  ["crotched-mountain", 28, 5, 25, 253, 3],
  ["dartmouth-skiway", 53, 4, 0, 114, 2],
  ["elk-mountain", 30, 7, 10, 125, 1],
  ["gore", 114, 14, 1, 54, 12],
  ["greek-peak", 60, 9, 30, 40, 4],
  ["gunstock", 74, 6, 35, 222, 3],
  ["holiday-valley", 72, 13, 31, 32, 3],
  ["hunter-mountain", 68, 10, 0, 114, 4],
  ["jack-frost", 21, 7, 0, 36, 4],
  ["jay-peak", 100, 9, 0, 50, 6],
  ["jiminy-peak", 44, 8, 19, 86, 6],
  ["king-pine", 17, 5, 0, 262, 3],
  ["labrador-mountain", 23, 5, 0, 95, 3],
  ["le-massif", 86, 9, 0, 134, 1],
  ["le-valinouet", 38, 5, 0, 18, 3],
  ["loon", 91, 11, 0, 71, 7],
  ["mad-river-glen", 76, 5, 0, 75, 3],
  ["magic-mountain", 68, 5, 0, 102, 2],
  ["massanutten", 22, 9, 2, 200, 4],
  ["middlebury-snow-bowl", 27, 4, 4, 135, 2],
  ["mohawk-mountain", 25, 7, 0, 115, 10],
  ["mont-blanc", 57, 7, 12, 275, 3],
  ["mont-grand-fonds", 16, 3, 0, 41, 3],
  ["mont-orford", 66, 8, 0, 374, 2],
  ["mont-sainte-anne", 78, 9, 19, 117, 1],
  ["mont-ste-marie", 30, 3, 0, 194, 5],
  ["mont-sutton", 88, 6, 0, 149, 1],
  ["mont-tremblant", 157, 15, 2, 151, 1],
  ["montage-mountain", 29, 6, 24, 135, 3],
  ["mount-abram", 47, 4, 0, 66, 1],
  ["mount-snow", 107, 19, 0, 128, 2],
  ["mount-sunapee", 87, 8, 0, 157, 3],
  ["mountain-creek", 44, 11, 1, 111, 5],
  ["oak-mountain", 21, 3, 0, 70, 3],
  ["okemo", 132, 21, 0, 67, 3],
  ["owls-head", 36, 6, 0, 175, 2],
  ["parc-du-mont-comi", 20, 4, 0, 191, 3],
  ["pats-peak", 38, 11, 29, 223, 3],
  ["pico", 77, 5, 0, 132, 6],
  ["plattekill", 34, 2, 0, 23, 3],
  ["pleasant-mountain", 45, 5, 20, 81, 1],
  ["ragged-mountain", 48, 5, 0, 219, 3],
  ["royal-mountain", 22, 4, 0, 61, 4],
  ["saddleback", 76, 5, 0, 92, 2],
  ["saskadena-six", 40, 2, 0, 101, 3],
  ["seven-springs", 64, 16, 0, 168, 3],
  ["shawnee-mountain", 28, 9, 0, 94, 3],
  ["ski-butternut", 20, 10, 0, 43, 10],
  ["ski-garceau", 38, 3, 0, 241, 4],
  ["ski-la-reserve", 31, 3, 0, 259, 3],
  ["ski-quechee", 21, 3, 0, 109, 3],
  ["ski-sundown", 16, 5, 0, 219, 2],
  ["smugglers-notch", 110, 9, 0, 132, 4],
  ["snowshoe-mountain", 67, 13, 14, 130, 4],
  ["sommet-saint-sauveur", 60, 9, 41, 485, 4],
  ["song", 25, 4, 10, 27, 3],
  ["station-touristique-stoneham", 63, 6, 34, 68, 4],
  ["station-touristique-val-saint-come", 46, 3, 0, 101, 5],
  ["stowe", 147, 12, 0, 245, 5],
  ["stratton", 133, 16, 0, 162, 2],
  ["sugar", 27, 8, 0, 291, 4],
  ["sugarbush", 142, 16, 0, 92, 3],
  ["sugarloaf", 147, 14, 0, 139, 2],
  ["sunday-river", 149, 20, 9, 165, 5],
  ["swain-ski-snowboard", 32, 5, 0, 12, 4],
  ["tenney", 64, 4, 0, 263, 1],
  ["the-hermitage-club-at-haystack-mountain", 60, 5, 0, 129, 4],
  ["timberline-mountain", 26, 4, 10, 102, 4],
  ["titus-mountain", 37, 8, 15, 50, 2],
  ["wachusett-mountain", 38, 8, 21, 133, 33],
  ["waterville-valley", 81, 10, 0, 74, 4],
  ["west-mountain", 25, 6, 0, 105, 2],
  ["whaleback-mountain", 40, 5, 23, 150, 1],
  ["whiteface", 100, 11, 0, 35, 2],
  ["wildcat", 50, 4, 0, 134, 30],
  ["windham-mountain", 54, 10, 0, 55, 2],
  ["wintergreen", 23, 9, 9, 93, 5],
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
  "black-mountain": [
    ["J-Bar", { archetype: "surface", surface: "j-bar" }],
    ["Platter Pull", { surface: "platter" }],
  ],
  "black-mountain-of-maine": [["T-Bar", { surface: "t-bar" }]],
  bromont: [["4 (L'Express du Village)", { archetype: "chondola", seats: 6 }]],
  camelback: [["Black Bear 6", { archetype: "bubble-6", color: "#617380" }]],
  "centre-de-ski-le-relais": [
    ["L’Hexago", { archetype: "six", detachable: true }],
    ["B-Téléski simple", { surface: "t-bar", seats: 1 }],
  ],
  "crotched-mountain": [
    ["Crotched Rocket", { archetype: "quad", detachable: true }],
  ],
  "elk-mountain": [["Lift G Cable Tow", { surface: "rope" }]],
  "holiday-valley": [
    ["Mardi Gras Six Xpress", { archetype: "six", detachable: true }],
  ],
  massanutten: [["Flying carpet", { surface: "j-bar" }]],
  "mont-grand-fonds": [["T-bar supérieur · OSM", { surface: "t-bar" }]],
  "mont-orford": [["3-Gondole Hybride", { archetype: "chondola", seats: 6 }]],
  "mount-abram": [["Maine T", { surface: "t-bar" }]],
  "mountain-creek": [
    ["The Cabriolet", { archetype: "gondola", openAir: true }],
    ["North carpet", { archetype: "carpet" }],
  ],
  "oak-mountain": [
    ["Bunny T-Bar", { surface: "t-bar" }],
    ["Village T-Bar", { surface: "t-bar" }],
  ],
  "owls-head": [
    ["Sommet", { detachable: true, aliases: ["Main Quad"] }],
    ["Bleu", { aliases: ["Blue Chair"] }],
  ],
  "parc-du-mont-comi": [["Poma", { surface: "platter" }]],
  "pats-peak": [
    ["Gusty J-Bar", { surface: "j-bar" }],
    ["Willy-Wa", { surface: "rope" }],
    ["Hurricane Quad", { archetype: "quad", detachable: false }],
  ],
  "ski-quechee": [["Pony Lift", { surface: "rope" }]],
  "snowshoe-mountain": [["Soaring Eagle Express", { detachable: true }]],
  "sommet-saint-sauveur": [
    ["Sommet Express", { archetype: "six", detachable: true }],
  ],
  "station-touristique-stoneham": [
    ["La Tempête Express", { archetype: "bubble-4", color: "#617380" }],
  ],
  sugar: [
    ["Easy Street Express", { archetype: "quad", detachable: true }],
    ["Handle Tow", { surface: "rope", retired: true }],
  ],
  tenney: [["Terrain park rope tow", { surface: "rope" }]],
  "the-hermitage-club-at-haystack-mountain": [
    ["Barnstormer", { archetype: "bubble-6", color: "#617380" }],
  ],
  "timberline-mountain": [["6-Person Chair", { detachable: true }]],
  "whaleback-mountain": [["West Side T-Bar", { surface: "t-bar" }]],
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
  "blue-knob": 4,
  "calabogie-peaks": 1,
  "camden-snow-bowl": 10,
  "canaan-valley": 3,
  "labrador-mountain": 1,
  "mont-blanc": 2,
  "mount-abram": 3,
  "mountain-creek": 3,
  "pats-peak": 7,
  "shawnee-mountain": 1,
  "ski-quechee": 1,
  "station-touristique-val-saint-come": 2,
  "swain-ski-snowboard": 3,
  tenney: 5,
  "the-hermitage-club-at-haystack-mountain": 5,
  "titus-mountain": 13,
  "whaleback-mountain": 6,
  wintergreen: 1,
};
const steep = {
  bromont: 13,
  "mont-orford": 18,
  "mont-sutton": 7,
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
  "blue-knob": ["East Wall Glades", "Skyline Glades"],
  "camden-snow-bowl": ["Crows Nest Glade", "Whale Belly Glade"],
  "canaan-valley": ["Meadow Glades"],
  "mont-blanc": ["Forêt Magique"],
  "mount-abram": ["The Zone (Glades)"],
  "mountain-creek": ["Moonspin Glade"],
  "pats-peak": ["Tornado Glades", "Tree Skiing"],
  "swain-ski-snowboard": ["Shakey's Trees"],
  tenney: ["Grizzlies Glades"],
  "the-hermitage-club-at-haystack-mountain": ["Tri Force"],
  "titus-mountain": ["Outer Limits"],
  "whaleback-mountain": ["Kraken"],
  wintergreen: ["Sunrise Glades"],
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
  "black-mountain": /Managed Nordic trail/,
  blue: /Unofficial cut · Access unverified/,
  camelback: /Big Pocono winter closure/,
  catamount: /Access prohibited · Do not enter/,
  "elk-mountain": /Shared rail trail/,
  "mohawk-mountain": /Private access · Permission required/,
  "mont-ste-marie": /Off-piste skiing prohibited/,
  "montage-mountain": /Montage prohibits uphill travel/,
  "parc-du-mont-comi": /Check permissions and closures/,
  "seven-springs": /Restricted · Forestry access/,
  "ski-la-reserve": /Expert only/,
  "ski-quechee": /Hiking only · Marked no skiing/,
  "station-touristique-stoneham": /Outside ski area/,
  wintergreen: /Uphill travel prohibited/,
};

test("101 mountains are live, and each has its own pack folder", () => {
  assert.equal(live.length, 101);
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
test("every map measures the pitch of its runs on the ground it draws", () => {
  for (const slug of slugs) {
    const { trails, slope, mountain } = load(slug),
      { size, spacing_m } = mountain.terrain.dem;
    const cell = (v) => Math.round(v / spacing_m + (size - 1) / 2);
    const errors = trails
      .filter((t) => t.maxSlope_deg != null)
      .map(({ path, maxSlope_deg }) => {
        let steepest = 0;
        for (let i = 1; i < path.length; i++) {
          const [[x, z], [u, v]] = [path[i - 1], path[i]],
            steps = Math.max(1, Math.ceil(Math.hypot(u - x, v - z) / 6));
          for (let j = 0; j <= steps; j++) {
            const at = [x + ((u - x) * j) / steps, z + ((v - z) * j) / steps];
            steepest = Math.max(
              steepest,
              slope[cell(at[1]) * size + cell(at[0])],
            );
          }
        }
        return maxSlope_deg - steepest;
      });
    const mean = errors.reduce((a, b) => a + b, 0) / errors.length;
    assert.ok(Math.abs(mean) < 3, slug + " is off by " + mean.toFixed(1));
  }
});
test("lit and dark pieces of one run stay apart", () => {
  for (const [slug, lit, dark] of [
    ["bromont", "1343237652", "1343237651"],
    ["song", "1472547417", "1333662154"],
    ["whaleback-mountain", "252759634", "1360697514"],
  ]) {
    const pack = load(slug);
    assert.ok(pack.find(lit).lit, slug + " " + lit);
    assert.ok(!pack.find(dark).lit, slug + " " + dark);
  }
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
