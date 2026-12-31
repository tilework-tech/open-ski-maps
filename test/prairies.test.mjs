// What a person checked on the maps of the Prairie provinces. Most follow the
// resort's own lists. Asessippi follows other sources, named in its sources.md.
// OpenStreetMap still has removed lifts, tubing carpets and summer bike trails
// there.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { load } from "./packs.mjs";

const catalog = JSON.parse(
  readFileSync(new URL("../mountains/index.json", import.meta.url), "utf8"),
);
const lifts = {
  "canyon-ski-resort": [
    "Blue T-Bar (surface)",
    "Double Chair (double)",
    "Magic Carpet (carpet)",
    "Red T-Bar (surface)",
    "Triple Chair (triple)",
  ],
  "misery-mountain": [
    "Dawson T-bar (surface)",
    "Frontline Chairlift (quad)",
    "Misery T-bar (surface)",
  ],
  "hidden-valley-ab": [
    "Handle Tow (surface)",
    "Magic Carpet (carpet)",
    "Quad Chair (quad)",
  ],
  "whispering-pines": [
    "Conveyor (carpet)",
    "T-Bar (surface)",
    "Triple Chair (triple)",
  ],
  "vista-ridge": [
    "Bison Chair (quad)",
    "Bunny Hill Carpet (carpet)",
    "Bunny Hill Carpet (carpet)",
    "Wilson Chair (quad)",
  ],
  winsport: [
    "88 Lift Express (quad)",
    "Bronze Carpet (carpet)",
    "Gold Carpet (carpet)",
    "Legacy Chairlift (quad)",
    "Silver 1 Carpet (carpet)",
    "Silver 2 Carpet (carpet)",
  ],
  "kinosoo-ridge": [
    "Blue Chair (quad)",
    "Green Chair (quad)",
    "Magic Carpet (carpet)",
  ],
  sunridge: [
    "Coal Miner Triple Chairlift (triple)",
    "Parkview Quad Chairlift (quad)",
    "Porcupine Carpet Lift (carpet)",
    "Sunrunner Carpet Lift (carpet)",
    "Thunder Snail Carpet Lift (carpet)",
  ],
  "rabbit-hill": [
    "A-Side T-Bar (surface)",
    "B-Side T-Bar (surface)",
    "Bunny Rope West (surface)",
    "Chairlift (triple)",
    "East Carpet (carpet)",
    "Mountain Rope (surface)",
    "West Carpet (carpet)",
  ],
  "snow-valley-ab": [
    "Discover Carpet (carpet)",
    "Rainbow Valley Chair (triple)",
    "Snow Flake Carpet (carpet)",
    "Wish Bone Quad (quad)",
  ],
  asessippi: [
    "Bear Chair (triple)",
    "Porcupine Chair (triple)",
    "Squirrel Chair (quad)",
  ],
  "holiday-mountain-mb": [
    "Blue Chair (double)",
    "Green Chair (double)",
    "Wonder Carpet (carpet)",
  ],
  "minnedosa-ski-valley": ["Chairlift (double)", "Rope Tow (surface)"],
  "springhill-winter-park": [
    "North Rope Tow (surface)",
    "Quad Chair Lift (quad)",
    "South Rope Tow (surface)",
  ],
  "table-mountain": [
    "Bunnyhill Carpet (carpet)",
    "Luckey's Lift (quad)",
    "Silver Summit Lift (quad)",
  ],
  "wapiti-valley": ["Magic Carpet (carpet)", "Quad Chairlift (quad)"],
  "mission-ridge-sk": [
    "Big John Triple Chair (triple)",
    "Grindstone Conveyor (carpet)",
    "Mission Magic Conveyor (carpet)",
  ],
};
for (const [slug, expected] of Object.entries(lifts))
  test(slug + " shows its ski lifts, with their size, and no others", () => {
    const { lifts } = load(slug);
    assert.deepEqual(
      lifts.map((l) => `${l.name} (${l.archetype})`).sort(),
      expected,
    );
    assert.deepEqual(
      lifts.filter((l) => l.seatsEstimated).map((l) => l.name),
      [],
      "no chair has a guessed size",
    );
  });

for (const [slug, expected] of Object.entries({
  "hidden-valley-ab": ["Sidewinder", "Terrain Park"],
  "minnedosa-ski-valley": ["Terrain Park"],
  "misery-mountain": ["The Plunge Feature Park"],
  "mission-ridge-sk": ["Sitting Bull Park"],
  "rabbit-hill": ["Main Park", "Terrain Park"],
  "springhill-winter-park": ["Terrain Park"],
  sunridge: ["Big Park", "Skier/Snowboard Cross"],
  "table-mountain": ["Terrain Park"],
  "vista-ridge": ["Terrain Park"],
  "wapiti-valley": ["Terrain Park"],
  winsport: ["22 Foot Halfpipe", "Advanced Terrain Park"],
}))
  test(slug + " marks its terrain parks", () =>
    assert.deepEqual(
      load(slug)
        .trails.filter((t) => t.park)
        .map((t) => t.name)
        .sort(),
      expected,
    ),
  );

test("runs carry the resort's spelling, not a mapper's typing mistakes", () => {
  for (const [slug, right, wrong] of [
    ["kinosoo-ridge", "Aurora Alley", "Aurora Valley"],
    ["kinosoo-ridge", "Poplar's Paradise", "Poplar's Paridise"],
    ["minnedosa-ski-valley", "Buermeyer Bowl", "Buermayer Bowl"],
    ["rabbit-hill", "Avalanche", "Avalanch"],
    ["rabbit-hill", "Bay Street", "Bay St."],
  ]) {
    const names = load(slug).trails.map((t) => t.name);
    assert.ok(names.includes(right), `${slug}: ${right}`);
    assert.ok(!names.includes(wrong), `${slug}: ${wrong}`);
  }
});

test("the summer bike trails at Hidden Valley are not ski runs", () => {
  const names = load("hidden-valley-ab").trails.map((t) => t.name);
  assert.deepEqual([...new Set(names)].filter(Boolean).sort(), [
    "Beginner Flats",
    "Bunny Run",
    "Cowboy Up",
    "Hidden Valley",
    "Main",
    "McGee",
    "Show Off",
    "Sidewinder",
    "Terrain Park",
  ]);
});

test("WinSport leaves out the ground that is closed to the public", () => {
  const names = load("winsport").trails.map((t) => t.name);
  assert.ok(names.includes("West Main"));
  assert.ok(!names.includes("World Cup Mogul Pitch"));
});

test("Springhill's south tow is the one beside the chair", () => {
  const { lifts } = load("springhill-winter-park");
  const [chair, south, north] = [
    "Quad Chair Lift",
    "South Rope Tow",
    "North Rope Tow",
  ].map((name) => lifts.find((l) => l.name === name).path[0]);
  const apart = ([x, z], [u, v]) => Math.hypot(x - u, z - v);
  assert.ok(apart(chair, south) < apart(chair, north));
});

test("in summer, the clocks in Alberta and Saskatchewan are an hour behind the ones in Manitoba", () => {
  const noon = new Date(Date.UTC(2026, 6, 15, 18));
  const hour = (slug) =>
    noon.toLocaleString("en-CA", {
      timeZone: load(slug).mountain.timezone,
      hour: "numeric",
      hourCycle: "h23",
    });
  for (const slug of [
    "table-mountain",
    "wapiti-valley",
    "mission-ridge-sk",
    "winsport",
    "vista-ridge",
    "hidden-valley-ab",
    "kinosoo-ridge",
  ])
    assert.equal(hour(slug), "12", slug);
  for (const slug of [
    "asessippi",
    "holiday-mountain-mb",
    "minnedosa-ski-valley",
    "springhill-winter-park",
  ])
    assert.equal(hour(slug), "13", slug);
});

test("Prairie maps point to the lodge that the resort names", () => {
  for (const [slug, name] of [
    ["misery-mountain", "Misery Mountain Chalet"],
    ["vista-ridge", "Day Lodge"],
    ["winsport", "WinSport Day Lodge"],
    ["sunridge", "Sunridge Ski Area Chalet"],
    ["rabbit-hill", "Day Lodge"],
    ["snow-valley-ab", "The Lodge at Snow Valley"],
    ["minnedosa-ski-valley", "Chalet"],
    ["springhill-winter-park", "Chalet"],
    ["table-mountain", "Chalet"],
  ])
    assert.deepEqual(
      load(slug).lodges.map((l) => l.name),
      [name],
      slug,
    );
});

test("the Prairie hills claim no live report and send nobody off the hill", () => {
  for (const slug of Object.keys(lifts)) {
    assert.equal(catalog.find((m) => m.slug === slug)?.liveOps, false, slug);
    const { mountain, navigation } = load(slug);
    assert.equal(mountain.backcountry.available, false, slug);
    assert.equal(navigation, null, slug);
  }
});

test("grades follow the resort where a mapper chose another", () => {
  for (const [slug, name, difficulty] of [
    ["mission-ridge-sk", "Buffalo Jump", "intermediate"],
    ["rabbit-hill", "Bunny Hop", "intermediate"],
    ["rabbit-hill", "Main Park", "advanced"],
    ["vista-ridge", "Blackbear", "advanced"],
    ["vista-ridge", "Highway 63", "intermediate"],
    ["vista-ridge", "Wilson Chairline", "intermediate"],
  ])
    assert.equal(
      load(slug).trails.find((t) => t.name === name)?.difficulty,
      difficulty,
      `${slug}: ${name}`,
    );
});
