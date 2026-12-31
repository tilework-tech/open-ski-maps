// What a person checked on the maps of lower Michigan against each resort's own
// lists. OpenStreetMap still has old names, removed lifts and tubing tows there.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { load } from "./packs.mjs";

const catalog = JSON.parse(
  readFileSync(new URL("../mountains/index.json", import.meta.url), "utf8"),
);
const lifts = {
  "mt-holly": [
    "Conveyor 1 (carpet)",
    "Conveyor 2 (carpet)",
    "Lift 1 (double)",
    "Lift 2 (quad)",
    "Lift 4 (quad)",
    "Lift 5 (triple)",
    "Lift 7 (triple)",
    "Lightning Express (quad)",
    "Mach 1 Express (quad)",
    "Rope 1 (surface)",
    "Rope 2 (surface)",
    "Rope 3 (surface)",
  ],
  "pine-knob": [
    "Chair 1 (triple)",
    "Chair 2 (triple)",
    "Chair 3 (triple)",
    "Chair 5 (triple)",
    "Chair 6 (triple)",
    "Rope 1 (surface)",
    "Rope 2 (surface)",
    "Rope 3 (surface)",
    "Rope 4 (surface)",
    "Rope 5 (surface)",
    "Wonder Carpet 1 (carpet)",
    "Wonder Carpet 2 (carpet)",
  ],
  bittersweet: [
    "Blizzard Belt (carpet)",
    "Buttercup Belt (carpet)",
    "Chickory Lift (triple)",
    "Creeping Myrtle Lift (double)",
    "Hawthorne Lift (triple)",
    "Snowflake Belt (carpet)",
    "Snowflyer Lift (quad)",
    "Sweet Express (quad)",
    "Sweet Pea Lift (triple)",
    "Wild Rose Rope (surface)",
  ],
  "alpine-valley-mi": [
    "Chair 2 (triple)",
    "Chair 4 (triple)",
    "Chair 5 (triple)",
    "Chair 7 (double)",
    "Chair 8 (quad)",
    "Rope 1 (surface)",
    "Rope 4 (surface)",
    "Wonder Carpet (carpet)",
  ],
  "mt-brighton": [
    "Chair 1 (triple)",
    "Chair 2 (triple)",
    "Chair 3 (quad)",
    "Chair 4 (quad)",
    "Chair 5 (triple)",
    "Magic carpet (carpet)",
    "Magic carpet (carpet)",
    "Rope Tow (surface)",
    "Rope Tow (surface)",
    "Rope Tow (surface)",
    "Rope Tow (surface)",
  ],
  "otsego-club": [
    "Chairlift #1 (double)",
    "Chairlift #2 (double)",
    "Chairlift #3 (quad)",
    "Chairlift #4 (double)",
    "Chairlift #5 (triple)",
  ],
  "the-homestead-mi": [
    "Magic carpet (carpet)",
    "North Face (triple)",
    "Sunnyside (triple)",
    "Whatta View (double)",
  ],
  "snow-snake": [
    "Magic Carpet (carpet)",
    "Rope Tow (surface)",
    "Triple (triple)",
  ],
  "missaukee-mountain": ["Rope Tow (surface)", "Rope Tow (surface)"],
  "timber-ridge": [
    "Conveyor (carpet)",
    "Double Chair 1 (double)",
    "Double Chair 2 (double)",
    "Quad Chair (quad)",
    "Rope Tow (surface)",
    "Rope Tow (surface)",
    "Rope Tow (surface)",
    "Rope Tow (surface)",
    "Triple Chair (triple)",
  ],
  cannonsburg: [
    "Beltline Carpet (carpet)",
    "Division Rope (surface)",
    "Double Chair (double)",
    "Fun Runner Rope (surface)",
    "Mid-Rope (surface)",
    "Progression Express Rope (surface)",
    "Quad Chair (quad)",
    "Triple Chair (triple)",
  ],
  "swiss-valley": [
    "Carpet 1 (carpet)",
    "Carpet 2 (carpet)",
    "Chair 1 (quad)",
    "Chair 2 (triple)",
    "Chair 3 (quad)",
  ],
};
for (const [slug, expected] of Object.entries(lifts))
  test(
    slug + " shows the lifts that skiers ride today, with their size",
    () => {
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
    },
  );

for (const [slug, expected] of Object.entries({
  bittersweet: ["Poison Ivy", "Thistle"],
  "mt-holly": ["Slalom", "Snow White", "White Out"],
  "swiss-valley": ["Beginner Park", "Electric Avenue", "The Ditch"],
  "snow-snake": ["Bone Yard"],
  "the-homestead-mi": ["Bunch Berry"],
  "timber-ridge": ["Pumpkin Terrain Park", "Walnut Terrain Park"],
}))
  test(slug + " marks the terrain parks that its resort names", () =>
    assert.deepEqual(
      load(slug)
        .trails.filter((t) => t.park)
        .map((t) => t.name)
        .sort(),
      expected,
    ),
  );

test("runs carry the names on the resort's signs, not a mapper's typing mistakes", () => {
  for (const [slug, right, wrong] of [
    ["alpine-valley-mi", "Rumpelstiltskin", "Rumplestiltskin"],
    ["bittersweet", "Chickory", "Chickdry"],
    ["bittersweet", "Creeping Myrtle", "Cripeeng Myrtle"],
    ["bittersweet", "Trillium", "Trillum"],
    ["cannonsburg", "I-96", "1-96"],
    ["mt-brighton", "Snowshoe", "Showshoe"],
    ["swiss-valley", "Sandy's Dandy", "Sandy Dandy"],
    ["timber-ridge", "North Twigg", "North Twig"],
  ]) {
    const names = load(slug).trails.map((t) => t.name);
    assert.ok(names.includes(right), `${slug}: ${right}`);
    assert.ok(!names.includes(wrong), `${slug}: ${wrong}`);
  }
});

test("Alpine Valley keeps the west side and leaves out the east, which has no lifts any more", () => {
  const names = load("alpine-valley-mi").trails.map((t) => t.name);
  for (const open of ["Everest", "I-75", "Sunset Ridge", "Yodelers Run"])
    assert.ok(names.includes(open), open);
  for (const closed of [
    "Bunny Bowl",
    "Hidden Splendor",
    "Rendezvous",
    "Secret Spot",
    "Solitude",
  ])
    assert.ok(!names.includes(closed), closed);
});

test("the glades that Otsego Club names count as glades", () => {
  const glades = load("otsego-club").trails.filter((t) => t.glade);
  assert.deepEqual(glades.map((t) => t.name).sort(), [
    "#3 Glades",
    "Fun Police Glades",
    "Mumps Glade",
  ]);
});

test("the hills of lower Michigan claim no live report and send nobody off the hill", () => {
  for (const slug of Object.keys(lifts)) {
    assert.equal(catalog.find((m) => m.slug === slug)?.liveOps, false, slug);
    const { mountain, navigation } = load(slug);
    assert.equal(mountain.backcountry.available, false, slug);
    assert.equal(navigation, null, slug);
  }
});

test("The Homestead in Michigan does not take the address of the one in Virginia", () => {
  assert.equal(load("the-homestead").mountain.state, "Virginia");
  assert.equal(load("the-homestead-mi").mountain.state, "Michigan");
});
