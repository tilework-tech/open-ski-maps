import test from "node:test";
import assert from "node:assert/strict";
import { convert } from "../pipeline/live/ops/refresh.mjs";
import { sources } from "../pipeline/live/ops/sources.mjs";

const now = new Date("2026-12-30T20:00Z");
function report(
  slug,
  text,
  extra = {},
  trails = [{ name: "Birch", id: "run" }],
) {
  const source = sources.find((s) => s.slug === slug);
  assert.ok(source, slug);
  return convert(
    { text, extra },
    source,
    {
      timeZone: "America/Denver",
      lifts: [{ name: "Aspen", id: "lift" }],
      trails,
    },
    now,
  ).file;
}

test("Arapahoe Basin uses its own winter report and ignores scheduled chairs", () => {
  const resort = (Name, StatusEnglish) => ({
    Name,
    SnowReport: { LastUpdate: "2026-12-30", BaseArea: {}, SnowBaseRangeCM: "" },
    MountainAreas: [
      {
        Lifts: [{ Name: "Aspen", StatusEnglish: "Scheduled" }],
        Trails: [{ Name: "Birch", StatusEnglish }],
      },
    ],
  });
  const file = report(
    "arapahoe-basin",
    JSON.stringify({
      Resorts: [
        resort("Arapahoe Basin Summer", "Open"),
        resort("Arapahoe Basin", "Closed"),
      ],
    }),
  );
  assert.deepEqual(file.today.closedTrails, ["run"]);
  assert.deepEqual(file.today.lifts, {});
  assert.equal(file.reportedOn, "2026-12-30");
});

test("Eldora keeps Nordic and uphill reports separate from downhill runs", () => {
  const file = report(
    "eldora",
    `| Name | Sector | Status | Groom Status |
|---|---|---|---|
| Birch | Nordic | open | groomed |
| Birch | Uphill | open | groomed |
| Birch | Alpine | closed | not_groomed |
| Oak | Alpine | open | groomed |`,
    {
      lifts: `| Name | Sector | Status |
|---|---|---|
| Aspen | Alpine | open |`,
    },
    [
      { name: "Birch", id: "run" },
      { name: "Oak", id: "open" },
      { name: "Missing", id: "other" },
    ],
  );
  assert.equal(file.today.lifts.lift.open, true);
  assert.deepEqual(file.today.closedTrails, ["run"]);
  assert.deepEqual(file.today.groomedTrails, ["open"]);
  assert.deepEqual(file.today.unreportedTrails, ["other"]);
});

test("Purgatory separates parks, grooming and conditional chair openings", () => {
  const file = report(
    "purgatory",
    `<ul>
 <li class="m-lift-status-open-as-needed"><h3>Aspen</h3><div class="m-status-open-as-needed">Open as needed</div></li>
 <li class="m-filter-target m-filter-status m-filter-value-groomed"><h4>Birch</h4><div class="m-status-closed">Closed</div></li>
 <li class="m-terrain-status-open"><h3>Pine</h3><div class="m-status-open">Open</div></li></ul>`,
    {},
    [
      { name: "Birch", id: "run" },
      { name: "Pine", id: "park", park: true },
    ],
  );
  assert.deepEqual(file.today.lifts, {});
  assert.deepEqual(file.today.closedTrails, ["run"]);
  assert.deepEqual(file.today.groomedTrails, ["run"]);
  assert.deepEqual(file.today.openParks, ["park"]);
});

test("Monarch reads the status column independently of the grooming checkmark", () => {
  const text = `<p>Last Updated: December 30, 2026 - 05:35 AM</p>
 <table class="lifts-table"><tbody><tr><td data-label="Lift Name">Aspen</td><td data-label="Status">Open</td></tr></tbody></table>
 <table class="trails-table"><tbody><tr><td data-label="Trail">Birch</td><td data-label="Difficulty"><svg><ellipse fill="#FF9800"/></svg></td><td data-label="Groomed"><svg><circle fill="#48A75E"/></svg></td><td data-label="Status">Closed</td></tr></tbody></table>`;
  const file = report("monarch-mountain", text, {}, [
    { name: "Birch", id: "run", park: true },
  ]);
  assert.equal(file.today.lifts.lift.open, true);
  assert.deepEqual(file.today.closedTrails, ["run"]);
  assert.deepEqual(file.today.groomedTrails, ["run"]);
  assert.throws(
    () =>
      report("monarch-mountain", text.replace("December 30", "December 22")),
    /days old/,
  );
});

test("Eldora does not open school or race terrain to the public", () => {
  const file = report(
    "eldora",
    `| Name | Sector | Status | Additional Notes |
|---|---|---|---|
| Birch | Alpine | open | Open for Race Team Training |
| Oak | Alpine | closed | N/A |`,
    {
      lifts: `| Name | Sector | Status | Hours |
|---|---|---|---|
| Aspen | Alpine | open | Ski & Ride School Only |`,
    },
    [
      { name: "Birch", id: "run" },
      { name: "Oak", id: "closed" },
    ],
  );
  assert.deepEqual(file.today.lifts, {});
  assert.deepEqual(file.today.unreportedTrails, ["run"]);
});
