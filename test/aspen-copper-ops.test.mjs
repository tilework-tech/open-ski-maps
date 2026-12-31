// What a visitor sees for the reports of Aspen, whose four mountains share one
// reader, and of Copper Mountain. The samples are invented, in the format of the real reports.
import assert from "node:assert/strict";
import test from "node:test";
import { convert } from "../pipeline/live/ops/refresh.mjs";
import { sources } from "../pipeline/live/ops/sources.mjs";

const NOW = new Date("2026-12-30T19:00:00Z");
/** The report for a map with these lifts and trails, whose IDs are their names. */
function read(slug, text, extra, { lifts = [], trails = [] }) {
  const source = sources.find((s) => s.slug === slug);
  assert.ok(source, "No source for " + slug);
  const feature = (f) => ({ id: f.name ?? f, name: f, ...(f.name && f) });
  return convert(
    { text, extra },
    source,
    {
      timeZone: "America/Denver",
      lifts: lifts.map(feature),
      trails: trails.map(feature),
    },
    NOW,
  );
}

const snowReport = (lastUpdated) =>
  JSON.stringify({
    lastUpdated,
    today: "<p>Grippy corduroy &amp; sun.</p>",
    snow24Hours: { inches: "2" },
    snowBase: { inches: "30" },
    acres: { open: "2407", total: "3342" },
  });
const liftReport = (...lifts) =>
  JSON.stringify({
    lastUpdated: null,
    liftStatuses: lifts.map(([liftName, status, hoursOfOperation]) => ({
      liftName,
      status,
      hoursOfOperation,
    })),
  });
const trailReport = (areas) =>
  JSON.stringify({
    areas: Object.entries(areas).map(([name, trails]) => ({ name, trails })),
  });
const run = (name, isDayOpen, more) => ({
  name,
  isOpen: isDayOpen,
  isDayOpen,
  isGroomed: false,
  difficulty: "advanced",
  ...more,
});

const aspenMap = {
  lifts: ["Alpha Express", "Bravo", "Carpet", "Charlie"],
  trails: [
    "Corduroy",
    "Steeps",
    "Gate Seven",
    "Skin Track",
    { name: "Big Air", park: true },
  ],
};
const aspenExtra = {
  lifts: liftReport(
    ["Alpha Express", "Open", "9:00 AM - 3:30 PM"],
    ["Bravo", "Closed", "9:00 AM - 3:30 PM"],
    ["Carpet", "Open", "0:00 - 0:00"],
    ["Charlie", "On Hold"],
  ),
  trails: trailReport({
    Front: [run("Corduroy", true, { isGroomed: true }), run("Steeps", false)],
    Gates: [run("Gate Seven", false, { isOpen: true })],
    "Pipes/Parks": [run("Big Air", true, { difficulty: "terrain-park" })],
    "Uphill Routes": [run("Skin Track", true)],
  }),
};

test("Aspen Snowmass shows what is open today, not this season or for hikers", () => {
  const { file } = read(
    "aspen-snowmass",
    snowReport("03:27 AM Dec 30, 2026"),
    aspenExtra,
    aspenMap,
  );
  assert.equal(file.reportedOn, "2026-12-30");
  assert.deepEqual(file.today.lifts, {
    "Alpha Express": { open: true, closes: "15:30" },
    Bravo: { open: false },
    // The resort leaves the hours of a beginner lift at zero.
    Carpet: { open: true },
  });
  assert.deepEqual(file.today.closedTrails, ["Steeps", "Gate Seven"]);
  assert.deepEqual(file.today.unreportedTrails, ["Skin Track"]);
  assert.deepEqual(file.today.groomedTrails, ["Corduroy"]);
  assert.deepEqual(file.today.openParks, ["Big Air"]);
  assert.equal(file.today.openAcres, 2407);
  assert.equal(file.today.totalAcres, 3342);
  assert.equal(file.snow.baseDepth_cm, 76.2);
  assert.equal(file.snow.snowfall24h_cm, 5.1);
  assert.deepEqual(file.today.resortNotes, ["Grippy corduroy & sun."]);
});

test("Aspen Snowmass shows no status from a report of last week", () => {
  assert.throws(
    () =>
      read(
        "aspen-snowmass",
        snowReport("03:27 AM Dec 23, 2026"),
        aspenExtra,
        aspenMap,
      ),
    /7 days old/,
  );
});

test("Aspen Snowmass keeps its lifts when the trail report does not answer", () => {
  const { file } = read(
    "aspen-snowmass",
    snowReport("03:27 AM Dec 30, 2026"),
    { lifts: aspenExtra.lifts },
    aspenMap,
  );
  assert.equal(file.today.lifts["Alpha Express"].open, true);
  assert.equal(file.today.unreportedTrails.length, aspenMap.trails.length);
});

const copperTrails = `| Name | Sector | Status | Difficulty | Groom Status | Features | Additional Notes |
|---|---|---|---|---|---|---|
| Corduroy | Center | open | easiest | groomed | N/A | N/A |
| West Ten | West | open | easiest | not_groomed | N/A | N/A |
| West Ten | Cross Country Skiing | closed | easiest | not_groomed | N/A | N/A |
| Long Way (U) | East | open | easiest | groomed | N/A | N/A |
| Long Way (L) | East | open | easiest | not_groomed | N/A | N/A |
| Half Way (U) | East | open | easiest | groomed | N/A | N/A |
| Half Way (L) | East | closed | easiest | not_groomed | N/A | N/A |
| Steeps | Bowl | expected | extreme | not_groomed | N/A | N/A |
| Pipe | Center | open | easiest | not_groomed | N/A | **CLOSED** this morning. |
| Skin Track | Uphill Trails | open | easiest | not_groomed | N/A | N/A |
| Berms | Mountain Biking | closed | easiest | not_groomed | N/A | N/A |
| Ridge Walk | Hiking | closed | easiest | not_groomed | N/A | N/A |
| Big Air | Woodward Mountain Park | open | terrain_park | groomed | N/A | N/A |`;
const copperExtra = (day) => ({
  lifts: `| Name | Sector | Status | Type |
|---|---|---|---|
| Alpha | Center | open | quad |
| Bravo | West | closed | double |`,
  snow: `Report title: Snow Report ${day} 05:00:00
Published Date: ${day} 05:00:00
Base Depth: 25
24 Hour Total: 1 inches`,
});
const copperMap = {
  lifts: ["Alpha", "Bravo"],
  trails: [
    "Corduroy",
    "West Ten",
    "Long Way",
    "Half Way",
    "Steeps",
    "Pipe",
    "Skin Track",
    "Berms",
    "Ridge Walk",
    { name: "Big Air", park: true },
  ],
};

test("Copper Mountain shows its downhill runs, not its other trails", () => {
  const { file, conflicts } = read(
    "copper-mountain",
    copperTrails,
    copperExtra("2026-12-30"),
    copperMap,
  );
  assert.equal(file.reportedOn, "2026-12-30");
  assert.deepEqual(file.today.lifts, {
    Alpha: { open: true },
    Bravo: { open: false },
  });
  assert.deepEqual(conflicts, []);
  assert.deepEqual(file.today.closedTrails, []);
  // Two halves with the same status make a whole run. Two others do not.
  assert.deepEqual(file.today.unreportedTrails, [
    "Half Way",
    "Steeps",
    "Pipe",
    "Skin Track",
    "Berms",
    "Ridge Walk",
  ]);
  assert.deepEqual(file.today.groomedTrails, ["Corduroy", "Big Air"]);
  assert.deepEqual(file.today.openParks, ["Big Air"]);
  assert.equal(file.snow.baseDepth_cm, 63.5);
});

test("Copper Mountain shows no status when its daily report is from last week", () => {
  assert.throws(
    () =>
      read(
        "copper-mountain",
        copperTrails,
        copperExtra("2026-12-23"),
        copperMap,
      ),
    /7 days old/,
  );
});
