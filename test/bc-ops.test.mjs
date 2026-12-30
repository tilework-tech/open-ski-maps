import assert from "node:assert/strict";
import test from "node:test";
import { convert } from "../pipeline/live/ops/refresh.mjs";
import { sources } from "../pipeline/live/ops/sources.mjs";
import { readStatus } from "../pipeline/live/ops/read.mjs";

function report(slug, text, extra) {
  const source = sources.find((s) => s.slug === slug);
  assert.ok(source, slug);
  return readStatus(text, source, extra);
}

test("Panorama reads the status column, even beside contradictory comments", () => {
  const rows = report(
    "panorama",
    `<div id="lifts-info"><table><tr><td>Summit</td><td><span class="label">Closed</span></td><td>Open Friday</td></tr></table></div>
<div id="trails-info"><table><tr><td>Track</td><td></td><td><span class="label">Race in Progress</span></td><td><svg class="groomed-icon"></svg></td><td></td></tr></table></div>`,
  );
  assert.deepEqual(
    rows.map((r) => [r.kind, r.name, r.open]),
    [
      ["lift", "Summit", false],
      ["trail", "Track", false],
    ],
  );
  assert.ok(rows[1].groomed);
});

test("Silver Star keeps alpine reports apart from Nordic trails and tubing", () => {
  const rows = report(
    "silver-star",
    JSON.stringify({
      lift: [
        { name: "Comet", status: "open" },
        { name: "Tube Town Carpet", status: "open" },
      ],
      trail: [
        {
          type: "alpine_trail",
          name: "Ridge",
          status: "closed",
          groom_status: "groomed_am",
          include: true,
        },
        {
          type: "cross_country_trail",
          name: "Ridge",
          status: "open",
          include: true,
        },
        {
          type: "alpine_trail",
          name: "Hidden",
          include: false,
          status: "open",
        },
      ],
    }),
  );
  assert.deepEqual(
    rows.map((r) => [r.name, r.open]),
    [
      ["Comet", true],
      ["Ridge", false],
    ],
  );
  assert.ok(rows[1].groomed);
});

test("Big White uses the lift icon and the run's own grooming label", () => {
  const lifts = `Last Updated: <strong>December 29th, 2026 2:00 PM</strong><div class="row panel"><div class="columns closed_icon"><strong>Cliff Chair</strong><i>Open tomorrow</i></div></div>`;
  const trails = `Last Updated: <strong>December 29th, 2026 9:00 AM</strong><div class="run-line"><div class="run-name">Way<div>Note</div></div><img alt="Open and Groomed"></div>`;
  const rows = report("big-white", lifts, { trails });
  assert.deepEqual(
    rows.map((r) => [r.name, r.open]),
    [
      ["Cliff Chair", false],
      ["Way", true],
    ],
  );
  assert.ok(rows[1].groomed);
  assert.deepEqual(
    report("big-white", lifts, { trails: trails.replace("29th", "22nd") }).map(
      (r) => r.name,
    ),
    ["Cliff Chair"],
  );
});

test("Revelstoke keeps grooming and marginal conditions separate from openings", () => {
  const rows = report(
    "revelstoke",
    `<div class="lifts-runs__header"><h2>Ripper</h2><span class="lift-status lift-status--open"></span></div>
<table class="lifts-runs__table"><tr><td class="run-name">Way</td><td class="run-info"><span class="run-status run-status--groomed"></span></td></tr>
<tr><td class="run-name">Glade</td><td class="run-info"><span class="run-status run-status--standby"></span></td></tr></table>`,
  );
  assert.deepEqual(
    rows.map((r) => [r.name, r.open]),
    [
      ["Ripper", true],
      ["Way", null],
      ["Glade", null],
    ],
  );
  assert.ok(rows[1].groomed);
});

const field = (key, html) =>
  `parent.document.getElementById('${key}').innerHTML= "${html} ";`;
const date =
  field("snowReportTH_SnowreportLiftsSaveDate", "DECEMBER 29, 2026 | 9:00am") +
  field("snowReportTH_SnowreportBowlsSaveDate", "DECEMBER 29, 2026 | 9:01am");
const chair = field(
  "snowReportPioneerStatus",
  "PIONEER: <span>CLOSED</span> | Opens at 10:00am",
);
test("Kicking Horse uses the current lift status and only same-day bowl reports", () => {
  const text =
    date +
    chair +
    field("snowReportSuperBowl", "T2 NORTH: <span>OPEN</span><br>");
  const rows = report("kicking-horse", text);
  assert.deepEqual(
    rows.map((r) => [r.name, r.open]),
    [
      ["PIONEER", false],
      ["T2 NORTH", true],
    ],
  );
  assert.deepEqual(
    report(
      "kicking-horse",
      text.replace("29, 2026 | 9:01", "24, 2026 | 9:01"),
    ).map((r) => r.name),
    ["PIONEER"],
  );
});
test("Fernie grooming never opens a closed or unreported trail", () => {
  const text =
    date +
    chair +
    field(
      "snowReportCedarBowl",
      "<table class='bowlTblStatus'><tr><td>Closed</td><td>RIDGE</td></tr></table>",
    ) +
    field("GroomReportSaveDate", "Last Grooming Update: 2026-12-29 06:30") +
    field(
      "cedar-element-fernie",
      "<table class='groomTable'><tr><td class='run-name'>Path</td><td class='glyphicon-ok'></td></tr><tr><td class='run-name'>Ridge</td><td class='glyphicon-ok'></td></tr></table>",
    );
  const source = sources.find((s) => s.slug === "fernie");
  assert.ok(source);
  const { file } = convert(
    { text },
    source,
    {
      timeZone: "America/Edmonton",
      lifts: [{ name: "Pioneer", id: "1" }],
      trails: [
        { name: "Ridge", id: "2" },
        { name: "Path", id: "3" },
      ],
    },
    new Date("2026-12-29T19:00:00Z"),
  );
  assert.deepEqual(file.today.closedTrails, ["2"]);
  assert.deepEqual(file.today.unreportedTrails, ["3"]);
  assert.deepEqual(file.today.groomedTrails, ["2", "3"]);
  assert.equal(file.reportedOn, "2026-12-29");
});

test("an open upper section at Revelstoke cannot open the full trail", () => {
  const table = (status) =>
    `<table class="lifts-runs__table"><tr><td class="run-name">Pitch Black</td><td class="run-info"><span class="run-status run-status--${status}"></span></td></tr></table>`;
  for (const other of ["closed", "standby", "groomed", "open"]) {
    const rows = report("revelstoke", table("open") + table(other));
    assert.deepEqual(
      rows.map((r) => [r.name, r.open, !!r.groomed]),
      [["Pitch Black", other === "open" ? true : null, false]],
    );
  }
});

test("Fernie's paired bowl rows apply to both named runs", () => {
  const rows = report(
    "fernie",
    date +
      field(
        "snowReportLizardBowl",
        "<table class='bowlTblStatus'><tr><td>Closed</td><td>THE BEAR / BEAR RIDGE</td></tr><tr><td>Open</td><td>BOOMERANG / LINDA'S</td></tr></table>",
      ),
  );
  assert.deepEqual(
    rows.map((r) => [r.name, r.open]),
    [
      ["Bear", false],
      ["Bear Ridge", false],
      ["Boomerang", true],
      ["Linda's Run", true],
    ],
  );
});

test("summer and hidden updates cannot refresh Silver Star's alpine report", () => {
  const source = sources.find((s) => s.slug === "silver-star");
  const updated = Date.parse("2026-12-29T18:00Z") / 1000;
  assert.equal(
    source.updated(
      JSON.stringify({
        lift: [
          { name: "Comet", updated: updated - 86400 },
          { name: "Bike", season: "summer", updated },
        ],
        trail: [
          { type: "alpine_trail", include: false, updated },
          { type: "nordic", include: true, updated },
        ],
      }),
    ),
    "2026-12-28",
  );
});

test("Hudson Bay keeps each lift's date separate from older trail updates", () => {
  const card = (name, status, date) =>
    `<div role="listitem"><h2>${name}</h2><h2>${status}</h2><p>Groomed Runs:</p><ul><li>Ridge</li></ul><p>Last Updated:</p><p>December ${date}, 2026 at 9 am</p></div>`;
  const rows = report(
    "hudson-bay-mountain",
    card("South Chair Lift", "CLOSED", 28) +
      card("North T-Bar", "OPEN", 29) +
      card("North Lodge", "OPEN", 29) +
      card("Local Terrain Park", "CLOSED", 29),
  );
  assert.deepEqual(
    rows.filter((r) => r.open !== null).map((r) => [r.kind, r.name, r.open]),
    [
      ["lift", "North T-Bar", true],
      ["trail", "Local Terrain Park", false],
    ],
  );
  assert.ok(rows.at(-1).park);
});

test("Powder King separates split runs and does not promote a request-only tow", () => {
  const rows = report(
    "powder-king",
    `<p>CHAIR LIFT - OPEN</p><h3>T - BAR - CLOSED</h3>
    <p>HANDLE TOW (Strawberry Fields) - Request at Rental Shop</p>
    <table><tr><td></td><td>24 Hour</td><td>48 Hour</td><td>Base</td></tr><tr><td>⬤</td><td>1 Ridge</td><td>Open But Marginal</td></tr>
    <tr><td>⬤</td><td>2 Peak</td><td><p>Upper: CLOSED</p><p>Lower: OPEN</p></td></tr></table>`,
  );
  assert.ok(!rows.some((r) => r.name === "Hour"));
  assert.deepEqual(
    rows.filter((r) => r.open !== null).map((r) => [r.kind, r.name, r.open]),
    [
      ["lift", "CHAIR LIFT", true],
      ["lift", "T - BAR", false],
      ["trail", "Ridge", true],
      ["trail", "Upper Peak", false],
      ["trail", "Lower Peak", true],
    ],
  );
});

test("Troll applies a shared report only to the named lifts and distinguishes the park", () => {
  const rows = report(
    "troll-resort",
    `<p>Red + Yellow Lifts: OPEN</p><p>Black Lift: Open Friday</p><p>Terrain Park: CLOSED</p>`,
  );
  assert.deepEqual(
    rows.filter((r) => r.open !== null).map((r) => [r.kind, r.name, r.open]),
    [
      ["lift", "Red", true],
      ["lift", "Yellow", true],
      ["trail", "Terrain Park", false],
    ],
  );
  assert.ok(rows.at(-1).park);
});

test("Sasquatch strips difficulty symbols, preserves grooming and refuses stale reports", () => {
  const slug = "sasquatch",
    text = JSON.stringify({
      status_updated: "December 9, 2026 8:08 am",
      lifts: [
        {
          lift_name: "North Chair",
          lift_status: "closed: 🔴 Closed",
          runs: [
            { run_name: "◆ Steep", run_status: "open", groomed: true },
            { run_name: "🟦 Ridge", run_status: "marginal", groomed: false },
          ],
        },
      ],
    });
  const rows = report(slug, text);
  assert.deepEqual(
    rows.map((r) => [r.name, r.open]),
    [
      ["North Chair", false],
      ["Steep", true],
      ["Ridge", null],
    ],
  );
  assert.ok(rows[1].groomed);
  assert.throws(
    () =>
      convert(
        { text },
        sources.find((s) => s.slug === slug),
        { timeZone: "America/Vancouver" },
        new Date("2026-12-29T20:00Z"),
      ),
    /days old/,
  );
});
