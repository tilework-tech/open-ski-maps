// What a visitor sees for the reports of Dodge Ridge, Homewood, Mt. Hood Skibowl
// and Diamond Peak. The samples are invented, in the markup of the real pages.
import assert from "node:assert/strict";
import test from "node:test";
import { convert } from "../pipeline/live/ops/refresh.mjs";
import { sources } from "../pipeline/live/ops/sources.mjs";

const NOW = new Date("2026-12-29T19:00:00Z");
/** The file for a map with these lifts and trails, whose IDs are their names. */
function read(slug, text, { lifts = [], trails = [] }, now = NOW) {
  const source = sources.find((s) => s.slug === slug);
  assert.ok(source, "No source for " + slug);
  const feature = (f) => ({ id: f.name ?? f, name: f, ...(f.name && f) });
  return convert(
    { text, extra: {} },
    source,
    {
      timeZone: "America/Los_Angeles",
      lifts: lifts.map(feature),
      trails: trails.map(feature),
    },
    now,
  ).file;
}

// Dodge Ridge
const dodge = (lifts, trails, updated = "Dec 29, 8:41 AM") => {
  const rows = (list, more = "") =>
    list
      .map(
        ([name, status, groomed, state = status.toLowerCase()]) =>
          `<tr class="row r-${state}${groomed ? " rg" : ""}"><td>${more}${name}</td><td><span class="pill s-${state}">${status}</span></td><td>${groomed ? "Groomed" : ""}</td></tr>`,
      )
      .join("");
  return `<table aria-label="Lifts"><thead><tr><th>Lift</th><th>Status</th><th>Hours</th></tr></thead><tbody>${rows(lifts)}</tbody></table>
<table aria-label="Trails"><tbody>${rows(trails, '<span class="d" role="img" aria-label="Advanced"></span>')}</tbody></table>
<footer>Updated ${updated}</footer>`;
};
test("Dodge Ridge shows lifts, runs and grooming, and keeps a lift apart from its run", () => {
  const { today, reportedOn } = read(
    "dodge-ridge",
    dodge(
      [
        ["Comstock", "Closed"],
        ["Clementine", "Open"],
        ["Motherlode", "Hold"],
        // Amber on the page, whatever its words say.
        ["Gold Rush", "Open 10 AM", false, "scheduled"],
      ],
      [
        ["Comstock", "Open"],
        ["Clementine", "Open", true],
        ["Boneyard", "Closed", true],
      ],
    ),
    {
      lifts: ["Comstock", "Clementine", "Motherlode", "Gold Rush"],
      trails: [
        { id: "comstock-run", name: "Comstock" },
        { id: "clementine-run", name: "Clementine" },
        "Bone Yard",
        "Face",
      ],
    },
  );
  assert.deepEqual(today.lifts, {
    Comstock: { open: false },
    Clementine: { open: true },
  });
  assert.deepEqual(today.closedTrails, ["Bone Yard"]);
  assert.deepEqual(today.unreportedTrails, ["Face"]);
  assert.deepEqual(today.groomedTrails, ["clementine-run", "Bone Yard"]);
  assert.equal(reportedOn, "2026-12-29");
});

// Homewood
const homewood = (lifts) =>
  `<p>Updated 11:00am · Tuesday, Dec 29. Conditions reported from the summit.</p>
<span>New snow 24h</span><span>4″</span><span>Base depth</span><span>14″</span>` +
  lifts
    .map(
      ([name, status, runs = []]) =>
        `<div class="elementor-toggle-item"><a class="elementor-toggle-title">${name} | Chairlift | 9:00am – 4:00pm | ${status} | 1 / 2 runs</a><div class="elementor-tab-content">${runs
          .map(
            ([run, open, groomed]) =>
              `<div data-level="advanced" data-status="${open.toLowerCase()}"><div><span title="Advanced">◆</span><span><span>${run}</span><span>Advanced · ${groomed ? "Groomed" : "Not groomed"}</span></span></div><span><span></span>${open}</span></div>`,
          )
          .join("")}</div></div>`,
    )
    .join("");
test("Homewood shows a run by its own status, not by that of its lift", () => {
  const { today, reportedOn, snow } = read(
    "homewood",
    homewood([
      [
        "Ellis Chair",
        "Closed",
        [
          ["Rainbow Ridge", "Open", true],
          ["Main Cirque", "Closed"],
        ],
      ],
      ["Quail Chair", "Expected", [["Exhibition", "Open"]]],
      ["Old Homewood Express", "Open", [["Juniper", "Hold"]]],
    ]),
    {
      lifts: ["Ellis Chair", "Quail Chair", "Old Homewood Express"],
      trails: ["Rainbow Ridge", "Main Cirque", "Exhibition", "Juniper"],
    },
  );
  assert.deepEqual(today.lifts, {
    "Ellis Chair": { open: false },
    "Old Homewood Express": { open: true, closes: "16:00" },
  });
  assert.deepEqual(today.closedTrails, ["Main Cirque"]);
  assert.deepEqual(today.unreportedTrails, ["Juniper"]);
  assert.deepEqual(today.groomedTrails, ["Rainbow Ridge"]);
  assert.equal(snow.baseDepth_cm, 35.6);
  assert.equal(snow.snowfall24h_cm, 10.2);
  assert.equal(
    reportedOn,
    undefined,
    "The page prints the time of the visit, not of the report",
  );
});

// Mt. Hood Skibowl
const skibowl = (lifts, groomed, updated = "December 29 at 9:47 am") =>
  `<table><tr><td>Snow Depth</td><td>49"</td></tr><tr><td>New Snow (Last 24 Hours)</td><td>0.5"</td></tr></table>
<p class="sbc-note">Weather updates automatically. Snow, lift and grooming report updated ${updated}.</p>
<table class="sbc-table sbc-lifts"><thead><tr><th>Lift</th><th>Status</th><th>Notes</th></tr></thead><tbody>${lifts
    .map(
      ([name, status, note = ""]) =>
        `<tr><td>${name}</td><td><span class="sbc-pill sbc-${status.toLowerCase()}">${status}</span></td><td>${note}</td></tr>`,
    )
    .join("")}</tbody></table>
<table class="sbc-table sbc-groom"><thead><tr><th>Chairlift</th><th>Groomed</th><th>Runs</th></tr></thead><tbody>${groomed
    .map(
      ([name, mark, runs]) =>
        `<tr><td>${name}</td><td><span class="sbc-pill">${mark}</span></td><td>${runs}</td></tr>`,
    )
    .join("")}</tbody></table>`;
test("Skibowl reports lifts and grooming, and never says that a run is open", () => {
  const { today, reportedOn, snow } = read(
    "mt-hood-skibowl",
    skibowl(
      [
        ["Upper Bowl Chair", "Open"],
        ["Lower Bowl Chair", "Open", "Race teams only until noon"],
        ["Cascade Chair", "Closed", "Open again on Friday"],
        ["Multorpor Chair", "Hold"],
      ],
      [
        ["Upper Bowl Chair", "Groomed", "Skyline, Canyon"],
        ["Multorpor", "Not groomed", "Broadway"],
      ],
    ),
    {
      lifts: ["Upper Bowl", "Lower Bowl", "Cascade", "Multorpor"],
      trails: ["Skyline", "Canyon", "Broadway"],
    },
  );
  assert.deepEqual(today.lifts, {
    "Upper Bowl": { open: true },
    Cascade: { open: false },
  });
  assert.deepEqual(today.closedTrails, []);
  assert.deepEqual(today.unreportedTrails, ["Skyline", "Canyon", "Broadway"]);
  assert.deepEqual(today.groomedTrails, ["Skyline", "Canyon"]);
  assert.equal(snow.baseDepth_cm, 124.5);
  assert.equal(snow.snowfall24h_cm, 1.3);
  assert.equal(reportedOn, "2026-12-29");
});

// Diamond Peak
const diamond = (groups, updated = "12/29 @ 6:30am") => {
  const row = (name, status, header) =>
    `<div class="conditions__row conditions__row--${header ? "header" : status}"><div class="conditions__label"><h3 class="conditions__name">${name}</h3></div><div class="conditions__status">${status}</div></div>`;
  return `<p>UPDATED ${updated}: Fresh snow.</p>
<table><tr><td>New Snow Overnight</td><td>New Snow 24H Total</td><td>New Snow Storm Total</td></tr><tr><td>1"</td><td>2"</td><td>3"</td></tr>
<tr><td>Base Depth</td><td>Peak Depth</td><td>Season Total Snowfall</td></tr><tr><td>30"</td><td>40"</td><td>77"</td></tr></table>
<div class="conditions__table">${groups
    .map(
      ([name, status, runs = []]) =>
        row(name, status, true) + runs.map((run) => row(...run)).join(""),
    )
    .join("")}</div>`;
};
test("Diamond Peak counts groomed as open, because its page says so", () => {
  const { today, reportedOn, snow } = read(
    "diamond-peak",
    diamond([
      [
        "Crystal Express - High-Speed Quad",
        "open",
        [
          ["Crystal Ridge", "groomed"],
          ["Battle Born", "open"],
          ["Gnarnia", "closed"],
          ["Thunder", "on hold"],
        ],
      ],
      ["Ridge Chair - Double", "closed", [["Ridge Run", "open"]]],
    ]),
    {
      lifts: ["Crystal Express", "Ridge"],
      trails: [
        "Crystal Ridge",
        "Battle Born",
        "Gnarnia",
        "Thunder",
        "Ridge Run",
      ],
    },
  );
  assert.deepEqual(today.lifts, {
    "Crystal Express": { open: true },
    Ridge: { open: false },
  });
  assert.deepEqual(today.closedTrails, ["Gnarnia"]);
  assert.deepEqual(today.unreportedTrails, ["Thunder"]);
  assert.deepEqual(today.groomedTrails, ["Crystal Ridge"]);
  assert.equal(snow.baseDepth_cm, 76.2);
  assert.equal(snow.baseMax_cm, 101.6);
  assert.equal(snow.snowfall24h_cm, 5.1);
  assert.equal(reportedOn, "2026-12-29");
});
test("an open run at Diamond Peak never opens the terrain park on it", () => {
  const { today } = read(
    "diamond-peak",
    diamond([
      ["Crystal Express - High-Speed Quad", "open", [["Spillway", "groomed"]]],
      ["Terrain Parks", "", [["The Village - Spillway", "closed"]]],
    ]),
    {
      lifts: ["Crystal Express"],
      trails: [
        "Spillway",
        { id: "park", name: "The Village - Spillway", park: true },
      ],
    },
  );
  assert.deepEqual(today.openParks, []);
  assert.deepEqual(today.closedTrails, ["park"]);
  assert.deepEqual(today.groomedTrails, ["Spillway"]);
});

test("a lift that is open with conditions has no status", () => {
  const map = { lifts: ["Ellis Chair", "Quail Chair", "Crystal", "Ridge"] };
  for (const status of ["Delayed open", "Open at 10:30am", "Open - Race"]) {
    const liftsOf = (slug, text) => read(slug, text, map).today.lifts;
    assert.deepEqual(
      liftsOf(
        "homewood",
        homewood([
          ["Ellis Chair", status],
          ["Quail Chair", "Open"],
        ]),
      ),
      { "Quail Chair": { open: true, closes: "16:00" } },
      status,
    );
    assert.deepEqual(
      liftsOf(
        "diamond-peak",
        diamond([
          ["Crystal", status],
          ["Ridge", "open"],
        ]),
      ),
      { Ridge: { open: true } },
      status,
    );
  }
});

test("a report from days ago, or one that lost its date, says nothing about today", () => {
  const map = { lifts: ["Upper Bowl", "Comstock", "Crystal Express"] };
  const pages = {
    "dodge-ridge": (at) => dodge([["Comstock", "Open"]], [], at),
    "mt-hood-skibowl": (at) => skibowl([["Upper Bowl Chair", "Open"]], [], at),
    "diamond-peak": (at) => diamond([["Crystal Express", "open"]], at),
  };
  const old = {
    "dodge-ridge": "Dec 22, 8:41 AM",
    "mt-hood-skibowl": "December 22 at 9:47 am",
    "diamond-peak": "12/22 @ 6:30am",
  };
  for (const [slug, page] of Object.entries(pages)) {
    assert.throws(() => read(slug, page(old[slug]), map), /7 days old/, slug);
    assert.throws(() => read(slug, page(""), map), /no date/, slug);
  }
});
