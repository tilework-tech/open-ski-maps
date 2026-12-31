import test from "node:test";
import assert from "node:assert/strict";
import { convert } from "../pipeline/live/ops/refresh.mjs";
import { sources } from "../pipeline/live/ops/sources.mjs";

const now = new Date("2026-12-31T01:00Z");
const features = (names, more = {}) =>
  names.map((name) => ({ id: name, name, ...more[name] }));
/** What the map shows for a report, with the names of features as their IDs. */
function shown(slug, text, { lifts = [], trails = [], parks = [], extra }) {
  const source = sources.find((s) => s.slug === slug);
  assert.ok(source, slug);
  return convert(
    { text, extra },
    source,
    {
      timeZone: slug === "terry-peak" ? "America/Denver" : "America/Chicago",
      lifts: features(lifts),
      trails: [
        ...features(trails),
        ...parks.map((name) => ({ id: name, name, park: true })),
      ],
    },
    now,
  );
}

const icon = (title) =>
  `<div class="cell icon-cell status"><div class="f-icon icon-${title.toLowerCase()}" title="${title}"></div></div>`;
const row = (kind, name, status, { level, groomed } = {}) =>
  `<div class="node node--type-${kind} node--view-mode-row"><div class="${kind} component-row">
    <div class="cell title">${level ? `<div class="cell f-icon level" title="${level}">${level}</div>` : ""} ${name}</div>
    ${groomed ? '<div class="cell icon-cell condition"><div class="f-icon icon-groomed" title="Groomed"></div></div>' : ""}
    ${icon(status)}</div></div>`;
const measure = (label, inches, cm) => `<div><h3>${label}</h3>
  <span class="imperial-value"><span class="value">${inches}</span><span class="unit">in</span></span>
  <span class="metric-value"><span class="value">${cm}</span><span class="unit">cm</span></span></div>`;

test("Lutsen gives closing times, and no status while projected or on hold", () => {
  const { file, unmatched } = shown(
    "lutsen-mountains",
    `<p>OPERATIONS UPDATE (12/30): all scheduled lifts are expected to operate!</p><h2>Lifts</h2>
    ${row("lift", 'Ullr Chair <span class="t-micetype">(9:00am-4:00pm)</span>', "Projected")}
    ${row("lift", 'Raptor Express <span class="t-micetype">(9:00am-4:00pm)</span>', "Open")}
    ${row("lift", "Bridge Chair", "Closed")}
    ${row("lift", "Mystery Mountain Chair", "On Hold")}
    <h2>Primary Runs</h2>
    ${row("trail", "Big Bunny", "Open", { level: "Beginner", groomed: true })}
    ${row("trail", "Koo Koo", "Closed", { level: "Advanced", groomed: true })}
    ${row("trail", "Log Chute", "Projected", { level: "Intermediate" })}`,
    {
      lifts: [
        "Ullr Chair",
        "Raptor Express",
        "Bridge Chair",
        "Mystery Mountain Chair",
      ],
      trails: ["Big Bunny", "Koo Koo", "Log Chute"],
      extra: {
        snow: measure("24 Hours", 2, 5) + measure("Base", 20, 51),
      },
    },
  );
  assert.deepEqual(file.today.lifts, {
    "Raptor Express": { open: true, closes: "16:00" },
    "Bridge Chair": { open: false },
  });
  assert.deepEqual(file.today.closedTrails, ["Koo Koo"]);
  assert.deepEqual(file.today.unreportedTrails, ["Log Chute"]);
  assert.deepEqual(file.today.groomedTrails, ["Big Bunny", "Koo Koo"]);
  assert.deepEqual(file.snow, { baseDepth_cm: 50.8, snowfall24h_cm: 5.1 });
  // The day in the words belongs to them, and not to the table.
  assert.equal(file.reportedOn, undefined);
  assert.deepEqual(unmatched, []);
});

test("Granite Peak reads each lift above its runs, and parks apart from runs", () => {
  const lift = (name, status, ...runs) =>
    `<details><summary><div class="component-row lift-title">
      <div class="cell icon-cell status"><div class="f-icon icon-${status}" title="${status}"></div></div>${name}</div></summary>
      ${runs.join("")}</details>`;
  const { file, conflicts, unmatched } = shown(
    "granite-peak",
    lift(
      "Comet 6-Pack",
      "open",
      row("trail", "Birch", "Open", { level: "Intermediate" }),
      row("trail", "Upper Dusky", "Closed", { level: "Terrain Park" }),
    ) +
      lift(
        "Blitzen",
        "closed",
        row("trail", "The Grom Park", "Open", { level: "Terrain Park" }),
        row("trail", "Meadows", "Open", { level: "Beginner" }),
      ) +
      lift("Frosty Carpet", "17") +
      lift(
        "Santa",
        "closed",
        row("trail", "Meadows", "Closed", { level: "Beginner" }),
      ),
    {
      lifts: ["Comet", "Blitzen", "Santa", "Frosty-the-Snowman"],
      trails: ["Birch", "Meadows"],
      parks: ["Upper Dusky", "The Grom Park"],
    },
  );
  assert.deepEqual(file.today.lifts, {
    Comet: { open: true },
    Blitzen: { open: false },
    Santa: { open: false },
  });
  assert.deepEqual(file.today.openParks, ["The Grom Park"]);
  assert.deepEqual(file.today.closedTrails, ["Upper Dusky"]);
  assert.deepEqual(file.today.unreportedTrails, ["Meadows"]);
  assert.deepEqual(conflicts, ["Meadows"]);
  assert.deepEqual(unmatched, []);
});

const terry = (stamp) => {
  const item = (name, status, groomed) =>
    `<div class="dor-status-display__item"><span class="dor-status-display__badge dor-status-display__badge--${status}">${status}</span>
     <span class="dor-status-display__name">${name}</span>${groomed ? '<i title="Groomed"></i>' : ""}</div>`;
  return `<div class="dor-status-display"><div class="dor-status-display__timestamp">Updated: ${stamp}</div>
    <div class="dor-status-display__section"><h3>Lift Status</h3>${item("Kussy Express", "open")}${item("Surprise Express", "closed")}</div>
    <div class="dor-status-display__section"><h3>Trail Status</h3><div class="dor-status-display__column">
    ${item("Kussy", "closed")}${item("Surprise", "open", true)}${item("Mini Moon", "open")}</div></div></div>`;
};
const blackHills = {
  lifts: ["Kussy Express", "Surprise Express"],
  trails: ["Kussy", "Surprise", "Minni Moon"],
};

test("Terry Peak keeps a lift apart from the run of its name, and dates itself", () => {
  const { file } = shown("terry-peak", terry("12:07 PM Wednesday, Dec 30"), {
    ...blackHills,
    extra: {
      snow: `<div>New Snow (24H)</div><div>1"</div><div>Last 48hr</div><div>3"</div>
        <div>Base Depth</div><div>12&ndash;24"</div>`,
    },
  });
  assert.equal(file.reportedOn, "2026-12-30");
  assert.deepEqual(file.today.lifts, {
    "Kussy Express": { open: true },
    "Surprise Express": { open: false },
  });
  assert.deepEqual(file.today.closedTrails, ["Kussy"]);
  assert.deepEqual(file.today.unreportedTrails, []);
  assert.deepEqual(file.today.groomedTrails, ["Surprise"]);
  assert.deepEqual(file.snow, {
    baseDepth_cm: 30.5,
    baseMax_cm: 61,
    snowfall24h_cm: 2.5,
  });
});

const welch = (updated) => {
  const run = (level, name, status, note) =>
    `<div class="run"><span title="${level}"><span></span></span><span><span>${name}</span>${note ? `<span>${note}</span>` : ""}</span><span class="status ${status}"><svg></svg></span></div>`;
  return `<span>Base</span><span>24"</span>
    <p>Lookout will be closed on Saturday, January 2nd for a ski race.</p>
    <h2>Open runs</h2><span>Updated ${updated}</span>
    ${run("Easiest", "Anna’s Alley", "open")}
    ${run("Most difficult", "Cedar Fork", "closed", "Daylight only - no lights")}
    ${run("More difficult", "Allie’s Alley", "closed", "Weekends &amp; holidays only")}
    ${run("Terrain park / features", "Terrain Park", "open")}
    ${run("More difficult", "Ski Bob", "closed", "Terrain park")}
    ${run("Easiest", "Magic Carpet", "open")}`;
};
const cannonValley = {
  lifts: ["Magic Carpet", "East Quad"],
  trails: ["Anna's Alley", "Cedar Fork", "Allie's Alley"],
  parks: ["Heidi's Hollow", "Ski Bob"],
};

test("Welch Village reads runs without their notes, and its parks as parks", () => {
  const { file, unmatched } = shown(
    "welch-village",
    welch("Wed, Dec 30, 8:20 am"),
    cannonValley,
  );
  assert.equal(file.reportedOn, "2026-12-30");
  assert.deepEqual(file.today.closedTrails, [
    "Cedar Fork",
    "Allie's Alley",
    "Ski Bob",
  ]);
  assert.deepEqual(file.today.unreportedTrails, []);
  assert.deepEqual(file.today.openParks, ["Heidi's Hollow"]);
  // The open Magic Carpet of the report is a run, and says nothing about the lift.
  assert.deepEqual(file.today.lifts, {});
  assert.equal(file.snow.baseDepth_cm, 61);
  assert.deepEqual(unmatched, []);
});

test("Afton Alps matches its numbered chairs, and its waiting carpet has no status", () => {
  const lift = (Name, Status) => ({ Name, Status, Mountain: "Alps Area" });
  const trail = (Name, IsOpen, Difficulty = 1) => ({
    Name,
    IsOpen,
    Difficulty,
    IsGroomed: false,
  });
  const feed = {
    Lifts: [
      lift("Chair 1", 0),
      lift("Chair 10", 1),
      lift("Magic Conveyor", 1),
      lift("Meadows Conveyor", 3),
      lift("Tubing Carpet", 1),
    ],
    GroomingAreas: [
      {
        Name: "Alps Area",
        Trails: [
          trail("Fannie's Folly", true),
          trail("Vickie's Valley", false),
          trail("Barbi's Challenge", true),
          trail("Barbi's Challenge", false),
          trail("East", true, 5),
        ],
      },
    ],
  };
  const { file, unmatched, conflicts } = shown(
    "afton-alps",
    `<script>FR.TerrainStatusFeed = ${JSON.stringify(feed)};</script>`,
    {
      lifts: ["Chair 1", "Chair 10", "Magic Conveyor", "Meadows Conveyor"],
      trails: ["Fannie's Folley", "Vicky's Valley", "Barbi's Challenge"],
    },
  );
  assert.deepEqual(file.today.lifts, {
    "Chair 1": { open: false },
    "Chair 10": { open: true },
    "Magic Conveyor": { open: true },
  });
  assert.deepEqual(file.today.closedTrails, ["Vicky's Valley"]);
  assert.deepEqual(file.today.unreportedTrails, ["Barbi's Challenge"]);
  assert.deepEqual(conflicts, ["Barbi's Challenge"]);
  assert.deepEqual(unmatched, []);
});
