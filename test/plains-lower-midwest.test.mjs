// What a person checked on the maps of the Plains and the lower Midwest against
// each resort's own trail map and lift list. OpenStreetMap still has removed
// lifts, tubing carpets and older run names there.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { load } from "./packs.mjs";

const catalog = JSON.parse(
  readFileSync(new URL("../mountains/index.json", import.meta.url), "utf8"),
);
const lifts = {
  "huff-hills": [
    "Blue Lift (double)",
    "Bunny Tow (surface)",
    "Green Lift (double)",
  ],
  "frost-fire": ["Lyle's Lift (quad)", "Magic Carpet (carpet)"],
  "thrill-hills": ["Chairlift (double)", "Rope Tow (surface)"],
  "bottineau-winter-park": [
    "Bunny Magic Carpet (carpet)",
    "Fox T-Bar (surface)",
    "Pearson Triple Chair (triple)",
    "Pony Magic Carpet (carpet)",
  ],
  "sundown-mountain": [
    "Carpet Lift (carpet)",
    "Carpet Lift (carpet)",
    "Double Chair 5 (double)",
    "Express Quad Chair 4 (quad)",
    "Mountain Top Double Chair 2 (double)",
    "Mountain Top Triple Chair 1 (triple)",
  ],
  "crescent-hill": ["Double Chair (double)", "Quad Chair (quad)"],
  "seven-oaks": [
    "Bella's Bunny (surface)",
    "Cyclone Triple (triple)",
    "Slow Poke (surface)",
    "Valley View Triple (triple)",
  ],
  "great-bear": ["Magic carpet (carpet)", "Subaru SkyTrac (quad)"],
  "chestnut-mountain": [
    "Apache Quad (quad)",
    "Blackhawk Triple (triple)",
    "Bunny Carpet (carpet)",
    "Far Side Triple (triple)",
    "Park Place Tow (surface)",
    "Rookie's Ridge I (triple)",
    "Rookie's Ridge II (triple)",
    "Village Quad (quad)",
  ],
  "villa-olivia": [
    "Chair Lift (quad)",
    "Tow Rope (surface)",
    "Tow Rope (surface)",
    "Tow Rope (surface)",
  ],
  "perfect-north": [
    "Blue Chair (triple)",
    "Carpet 1 (carpet)",
    "Carpet 2 (carpet)",
    "Carpet 3 (carpet)",
    "Carpet 4 (carpet)",
    "Carpet 5 (carpet)",
    "Green Chair (triple)",
    "Orange Chair (quad)",
    "Red Chair (quad)",
    "Rope Tow (surface)",
    "Rope Tow (surface)",
    "White Chair (quad)",
  ],
  "paoli-peaks": [
    "CTEC-I (triple)",
    "Double (double)",
    "Magic carpet (carpet)",
    "Quad (quad)",
    "Triple (triple)",
  ],
  "hidden-valley-mo": [
    "East Mountain (double)",
    "Gateway (triple)",
    "Lewis & Clark (quad)",
    "Magic Carpet (carpet)",
    "Ozark (triple)",
    "Rope Tow (surface)",
    "The Great Devine (quad)",
  ],
  "snow-creek": [
    "Easy Rider (carpet)",
    "Jayhawk Lift (triple)",
    "Long Rider (surface)",
    "Show Me Lift (triple)",
    "Tiger Lift (double)",
  ],
  "mad-river-mountain": [
    "Adventure Place Lift (surface)",
    "Discovery Lift (surface)",
    "Fanny Hill Lift (surface)",
    "Flight Deck (double)",
    "Fourstar Express (quad)",
    "Momentum Triple Chair (triple)",
    "Skid Row Lift (carpet)",
    "Sugarbush Chair (double)",
    "Sundowner Triple Chair (triple)",
  ],
  "alpine-valley-oh": [
    "Carpet Lift (carpet)",
    "Handle Tow (surface)",
    "Snowbelt (double)",
    "Sycamore Lake (triple)",
    "The Pine (quad)",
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

test("two chairs with Express in their name are not high-speed lifts", () => {
  for (const [slug, name] of [
    ["mad-river-mountain", "Fourstar Express"],
    ["sundown-mountain", "Express Quad Chair 4"],
  ])
    assert.ok(
      !load(slug).lifts.find((l) => l.name === name).detachable,
      `${slug}: ${name}`,
    );
});

for (const [slug, expected] of Object.entries({
  "alpine-valley-oh": ["322 Park"],
  "bottineau-winter-park": [],
  "crescent-hill": ["Terrain Park"],
  "frost-fire": ["Lion's Tooth"],
  "great-bear": [],
  "mad-river-mountain": ["Capital Park", "Kicker Lane", "L.V.L.P."],
  "paoli-peaks": ["Pioneer Park"],
  "perfect-north": [
    "Audition",
    "Jam Session - Hillside",
    "Jam Session - Lake Side",
    "Jam Session Beginner Terrain Park",
    "Understudy",
  ],
  "seven-oaks": ["Drop Zone"],
  "snow-creek": ["Gunslinger", "Rattlesnake"],
  "sundown-mountain": ["North Slope", "Racer's Edge", "Snow Devil"],
  "villa-olivia": ["Run 12"],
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

test("runs carry the names that the resorts use today, not older ones or typing mistakes", () => {
  for (const [slug, right, wrong] of [
    ["alpine-valley-oh", "Exhibition", "Expedition"],
    ["alpine-valley-oh", "Main Street", "Mainstreet"],
    ["alpine-valley-oh", "Upper Exhibition", "Pine Cone/Upper Expedition"],
    ["frost-fire", "Wild Columbine", "Dragon's Mouth Terrain Park"],
    ["great-bear", "Gary's Gulch", "Deadman's Curve"],
    ["great-bear", "Old Lift Line", "Old Liftline"],
    ["hidden-valley-mo", "270", "Lauren's Lane"],
    ["hidden-valley-mo", "Arch Way", "Missi's Wish"],
    ["hidden-valley-mo", "Cold Rush", "Gold Rush"],
    ["hidden-valley-mo", "Meramec Valley", "Josh's Jaunt"],
    ["hidden-valley-mo", "Red Bird Lane", "Slow Poke"],
    ["hidden-valley-mo", "Spirit Lane", "Betty's Butte"],
    ["hidden-valley-mo", "T-Rav Way", "Skid Row"],
    ["huff-hills", "Lift Line", "Liftline"],
    ["huff-hills", "Pheasant Run", "Pheasant"],
    ["mad-river-mountain", "Capital Park", "Captial Park"],
    ["perfect-north", "Runway", "Lower Runway"],
    ["seven-oaks", "Willett's Way", "Willet's Way"],
    ["snow-creek", "Lower Six Shooter", "Lower Sixshooter"],
    ["snow-creek", "Six Shooter", "Upper Sixshooter"],
    ["sundown-mountain", "Snow Devil", "Show Devil"],
  ]) {
    const names = load(slug).trails.map((t) => t.name);
    assert.ok(names.includes(right), `${slug}: ${right}`);
    assert.ok(!names.includes(wrong), `${slug}: ${wrong}`);
  }
});

test("runs that a mapper tagged as freeride are on the resort's trail map, not in Backcountry", () => {
  for (const [slug, names] of [
    [
      "sundown-mountain",
      ["Andrew's", "North Slope", "Racer's Edge", "Snow Devil"],
    ],
    ["perfect-north", ["Jam Session - Hillside", "Jam Session - Lake Side"]],
    ["crescent-hill", ["Terrain Park"]],
    ["seven-oaks", ["Drop Zone"]],
  ]) {
    const { trails, offmap } = load(slug);
    for (const name of names) {
      assert.ok(
        trails.some((t) => t.name === name),
        `${slug}: ${name}`,
      );
      assert.ok(!offmap.some((t) => t.name === name), `${slug}: ${name}`);
    }
  }
});

test("runs that OpenStreetMap leaves without a name carry the ones on the trail map", () => {
  const names = (slug) =>
    load(slug)
      .trails.map((t) => t.name)
      .filter((name) => !/^Unnamed/i.test(name ?? "Unnamed"));
  assert.deepEqual(names("villa-olivia").sort(), [
    "Run 10",
    "Run 11",
    "Run 12",
    "Run 3",
    "Run 4",
    "Run 5",
    "Run 6",
  ]);
  for (const name of [
    "Antler Alley",
    "Bunny Hill",
    "Chicken Alley",
    "Coyote Valley",
    "Fox Trot",
    "Moose Knuckle",
    "Turkey Lane",
  ])
    assert.ok(names("thrill-hills").includes(name), name);
  assert.ok(names("great-bear").includes("Beginner Area"));
});

test("runs have the grade on the resort's trail map where OpenStreetMap differs or has none", () => {
  for (const [slug, name, difficulty] of [
    ["bottineau-winter-park", "Sunnyside", "intermediate"],
    ["crescent-hill", "Breezeway", "intermediate"],
    ["crescent-hill", "Terrain Park", null],
    ["frost-fire", "Prairie Smoke", "advanced"],
    ["perfect-north", "Jam Session - Hillside", "intermediate"],
    ["perfect-north", "Jam Session - Lake Side", "intermediate"],
    ["perfect-north", "Special Effects", "advanced"],
    ["seven-oaks", "Drop Zone", null],
    ["sundown-mountain", "Andrew's", "advanced"],
    ["sundown-mountain", "North Slope", "intermediate"],
    ["sundown-mountain", "Racer's Edge", "intermediate"],
    ["sundown-mountain", "Snow Devil", "advanced"],
  ])
    assert.equal(
      load(slug).trails.find((t) => t.name === name)?.difficulty,
      difficulty,
      `${slug}: ${name}`,
    );
});

test("the Sidewinder Glades at Mad River Mountain count as a glade", () => {
  const glades = load("mad-river-mountain").trails.filter((t) => t.glade);
  assert.deepEqual(
    glades.map((t) => t.name),
    ["Sidewinder Glades"],
  );
});

test("hills whose resort offers night skiing say so", () => {
  const night = Object.keys(lifts).filter(
    (slug) => catalog.find((m) => m.slug === slug).night,
  );
  const none = Object.keys(lifts).filter((slug) => !night.includes(slug));
  assert.deepEqual(none, ["frost-fire", "thrill-hills"]);
});

test("no computed route leads off these hills", () => {
  for (const slug of Object.keys(lifts)) {
    const { mountain, navigation } = load(slug);
    assert.equal(mountain.backcountry.available, false, slug);
    assert.equal(navigation, null, slug);
  }
});
