// What a visitor sees for the reports of Nakiska, Mt Norquay, Whitefish, Bridger
// Bowl and Discovery, read against the real maps. The reports are invented, in
// the markup of the real pages.
import assert from "node:assert/strict";
import test from "node:test";
import { convert } from "../pipeline/live/ops/refresh.mjs";
import { sources } from "../pipeline/live/ops/sources.mjs";
import { load } from "./packs.mjs";

const NOW = new Date("2026-12-30T22:00:00Z");

function read(slug, text, { extra = {}, now = NOW } = {}) {
  const source = sources.find((s) => s.slug === slug);
  assert.ok(source, "No source for " + slug);
  const { mountain, lifts, trails } = load(slug);
  const { file, unmatched } = convert(
    { text, extra },
    source,
    { timeZone: mountain.timezone, lifts, trails },
    now,
  );
  const names = (ids = []) =>
    [...new Set(ids.map((id) => trails.find((t) => t.id === id).name))].sort();
  const { closedTrails, unreportedTrails, groomedTrails, openParks } =
    file.today;
  const hidden = new Set([...closedTrails, ...unreportedTrails]);
  return {
    file,
    unmatched,
    lifts: Object.fromEntries(
      lifts.flatMap(({ id, name }) =>
        file.today.lifts[id] ? [[name, file.today.lifts[id].open]] : [],
      ),
    ),
    open: names(trails.map((t) => t.id).filter((id) => !hidden.has(id))),
    closed: names(closedTrails),
    unreported: names(unreportedTrails),
    groomed: names(groomedTrails),
    parks: names(openParks),
  };
}

// Nakiska
const field = (id, value) =>
  `parent.document.getElementById('${id}').innerHTML= "${value} ";`;
const chair = (id, name, status) =>
  field(
    `snowReport${id}Status`,
    `${name}: <span style='font-weight:bold;'>${status}</span> | <i>Opens at 10:00 am on Sat.</i>`,
  );
const nakiska = ({ count = 2, today = "DECEMBER 30, 2026 | 4:17am" } = {}) =>
  `<html><body><script>${[
    field("snowReportTH_SnowreportTodaySaveDate", today),
    field("snowReportRunsOpen", count),
    field("snowReportNewSnowFall24", 4),
    field("snowReportNewSnowFallPack", 60),
    field("snowReportTH_SnowreportLiftsSaveDate", "Dec 30, 2026 "),
    chair("Gold", "GOLD CHAIR", "OPEN"),
    chair("Sliver", "SILVER CHAIR", "OPEN"),
    chair("Bronze", "BRONZE CHAIR", "ON HOLD"),
    chair("Oplympic", "OLYMPIC CHAIR", "CLOSED"),
  ].join("\n")}</script></body></html>`;
const runs = (names, date = "") =>
  `<h3>Report</h3><div>${date}</div><table class='table-groom table-bowl'><tbody>${names
    .map(
      (name) =>
        `<tr><td><div class='groomrunnum'>#1</div><span class='run-name'>${name}</span></td></tr>`,
    )
    .join("")}</tbody></table>`;

test("Nakiska opens the runs on its list and says nothing about the others", () => {
  const seen = read("nakiska", nakiska(), {
    extra: {
      runs: runs(["Maverick", "Whoop-Up"]),
      grooming: runs(["Maverick", "Legacy"], "DECEMBER 30, 2026 | 9:09 am"),
    },
  });
  assert.deepEqual(seen.lifts, {
    "Gold Chair": true,
    "Silver Chair": true,
    "Olympic Chair": false,
  });
  assert.deepEqual(seen.open, ["Maverick", "Whoop-Up"]);
  assert.deepEqual(seen.closed, []);
  // Groomed, but not on the list of open runs.
  assert.ok(seen.unreported.includes("Legacy"));
  assert.deepEqual(seen.groomed, ["Legacy", "Maverick"]);
  assert.equal(seen.file.reportedOn, "2026-12-30");
  assert.equal(seen.file.snow.baseDepth_cm, 60);
});
test("Nakiska's undated run list counts only when today's report has the same number of runs", () => {
  const extra = { runs: runs(["Maverick", "Whoop-Up"]) };
  for (const report of [
    nakiska({ count: 30 }),
    nakiska({ today: "DECEMBER 29, 2026 | 4:17am" }),
  ]) {
    const seen = read("nakiska", report, { extra });
    assert.deepEqual(seen.open, []);
    assert.equal(seen.lifts["Gold Chair"], true);
  }
});
test("Nakiska's run in two parts opens when both parts are on the list", () => {
  const both = runs(["Upper Sundance", "Lower Sundance"]);
  const seen = read("nakiska", nakiska(), { extra: { runs: both } });
  assert.deepEqual(seen.open, ["Sundance"]);
  const groomed = runs(
    ["Upper Sundance", "Lower Sundance"],
    "DECEMBER 30, 2026 | 9:09 am",
  );
  assert.deepEqual(
    read("nakiska", nakiska(), { extra: { runs: both, grooming: groomed } })
      .groomed,
    ["Sundance"],
  );
});
test("one part of a run at Nakiska does not open or groom the whole run", () => {
  const half = runs(["Upper Sundance"], "DECEMBER 30, 2026 | 9:09 am");
  const seen = read("nakiska", nakiska({ count: 1 }), {
    extra: { runs: half, grooming: half },
  });
  assert.deepEqual([seen.open, seen.groomed], [[], []]);
});
test("Nakiska's grooming from another day is left out", () => {
  const seen = read("nakiska", nakiska(), {
    extra: {
      runs: runs(["Maverick", "Whoop-Up"]),
      grooming: runs(["Maverick"], "DECEMBER 28, 2026 | 9:09 am"),
    },
  });
  assert.deepEqual(seen.groomed, []);
});
test("Nakiska's lifts keep their status when its other pages fail", () => {
  const seen = read("nakiska", nakiska());
  assert.equal(seen.lifts["Olympic Chair"], false);
  assert.deepEqual(seen.open, []);
});

// Mt Norquay
const norquayLift = (name, status, rows = []) =>
  `<div class="jet-toggle"><div class="jet-toggle__label-text">${name} <span class="lift-status is-${status.toLowerCase()}">${status}</span></div>
  <div class="jet-toggle__content">${rows
    .map(
      ([run, open, groomed]) =>
        `<div class="row"><div class="x conditions-run-name y"><div class="jet-listing-dynamic-field__content" >${run}</div></div><div><span class="run-status status-${open}"></span></div><div><span class="run-groomed groomed-${groomed ? "groomed" : "ungroomed"}"></span></div></div>`,
    )
    .join("")}</div></div>`;
const norquay = (day = "Wednesday, December 30") =>
  `<h3>Conditions update for ${day}.</h3>
  <p>3cm</p><p>Last 24 Hours</p><p>12cm</p><p>Last 7 Days</p>
  <h4>Snow Base - Lower Mountain</h4><p>35cm</p><p>Lower Mountain</p>
  <h4>Snow Base - Upper Mountain</h4><p>40cm</p><p>Upper Mountain</p>
  ${norquayLift("North American Chair", "Closed", [
    ["North American", "closed"],
    ["Last Chance", "closed"],
    ["Gun Run", "closed"],
    ["Artillery Chutes", "closed"],
  ])}
  ${norquayLift("Spirit Chair", "Open", [
    ["Robs Run", "open"],
    ["Spirit traverse", "open", true],
    ["Abracadabra pitch", "open"],
    ["Abracadabra lower", "open", true],
  ])}
  ${norquayLift("Mystic Chair", "On Hold", [
    ["FM 2", "open"],
    ["Goat Chutes", "open"],
    ["Last Chance", "open", true],
  ])}
  ${norquayLift("Tube Park", "Open")}`;
test("Mt Norquay reports each lift and run, and its tube park is no lift", () => {
  const seen = read("mt-norquay", norquay());
  assert.deepEqual(seen.lifts, { "North American": false, Spirit: true });
  assert.deepEqual(seen.open, [
    "Abracadabra",
    "FM2",
    "Goat Chute",
    "Rob's Run",
    "Spirit Traverse",
  ]);
  assert.deepEqual(seen.closed, [
    "Artillery Chute",
    "Gun Run",
    "North American",
  ]);
  assert.deepEqual(seen.unmatched, []);
  assert.equal(seen.file.reportedOn, "2026-12-30");
  assert.equal(seen.file.snow.baseDepth_cm, 35);
  assert.equal(seen.file.snow.baseMax_cm, 40);
  assert.equal(seen.file.snow.snowfall24h_cm, 3);
});
test("Mt Norquay's two runs named Last Chance have no status when they differ", () => {
  const seen = read("mt-norquay", norquay());
  assert.ok(seen.unreported.includes("Last Chance"));
});
test("Mt Norquay's runs with several rows count as groomed only when all rows say so", () => {
  assert.deepEqual(read("mt-norquay", norquay()).groomed, ["Spirit Traverse"]);
});

// Whitefish
const mark = (open) =>
  `<img class="wmr-status-img" alt="${open ? "Open" : "Closed"}" src="/assets/is_${open ? "open" : "closed"}.svg">`;
const whitefishLift = (name, open, rows) =>
  `<div class="wmr-lift-section"><div class="wmr-accordion-header"><span>${name}</span></div><div class="wmr-accordion-content"><div class="wmr-lift-status-bar"><span class="wmr-lift-hours">Hours (9am - 4pm)</span>${open === undefined ? "" : `<div class="wmr-col-status">${mark(open).replace("wmr-status-img", "wmr-status-img wmr-lift-status-img")}</div>`}</div>${rows
    .map(
      ([run, runOpen, groomed]) =>
        `<div class="wmr-run-row"><p class="wmr-run-name">${run}</p>${groomed ? '<div class="wmr-col-groomed" aria-label="Groomed" title="Groomed"></div>' : ""}<div class="wmr-col-status">${mark(runOpen)}</div></div>`,
    )
    .join("")}</div></div>`;
const whitefish = (day = "Wednesday, Dec. 30, 2026:") =>
  `<div>Summit</div><div><span>Past 24 Hours</span><span>2"</span></div><div><span>Settled Base</span><span>61"</span></div>
  <h3>Today's Snow Reporter: Doc</h3><p><strong>${day}</strong></p><p>Snow through Jan. 2.</p>
  ${whitefishLift("Chair 1 - Big Mountain Express", true, [
    ["Toni Matt", true, true],
    ["Bench Runs", true],
    ["Good Medicine", false],
  ])}
  ${whitefishLift("Chair 11 - Flower Point", false, [["Ridge Run", true]])}
  ${whitefishLift("Bigfoot T-Bar 2", true, [["Lynx", true]])}
  ${whitefishLift("Terrain Parks", undefined, [
    ["Minnow Park", true],
    ["2nd Street Park", false],
    ["Depot Terrain Park", false],
    ["Lower Central Avenue", false],
  ])}`;
test("Whitefish reports lifts, runs and parks apart from each other", () => {
  const seen = read("whitefish", whitefish());
  assert.deepEqual(seen.lifts, {
    "Chair 1 Big Mountain Express": true,
    "Bigfoot T-Bar": true,
    "Chair 11 Flower Point": false,
  });
  assert.deepEqual(seen.open, [
    "Bench Run",
    "Lynx",
    "Minnow Park",
    "Ridge Run",
    "Toni Matt",
  ]);
  assert.deepEqual(seen.parks, ["Minnow Park"]);
  assert.deepEqual(seen.closed, ["2nd Street", "Good Medicine", "The Depot"]);
  assert.deepEqual(seen.unmatched, ["Lower Central Avenue"]);
  // The closed park on Central Avenue does not close the run beside it.
  assert.ok(seen.unreported.includes("Central Avenue"));
  assert.deepEqual(seen.groomed, ["Toni Matt"]);
  assert.equal(seen.file.reportedOn, "2026-12-30");
  assert.equal(seen.file.snow.baseDepth_cm, 154.9);
  assert.equal(seen.file.snow.snowfall24h_cm, 5.1);
});

// Bridger Bowl
const bridgerLift = ([name, status]) =>
  `<li><div><svg class="fa-circle text-green-600"></svg><span class="shrink-0 font-bold">${name}</span><span aria-hidden="true"></span><span class="shrink-0">${status}</span></div></li>`;
const bridger = (day = "Wednesday, December 30th, 2026") =>
  `<p>Last updated ${day} at 12:01pm</p><p>Base Depth</p><p>43″</p>
  <section><h3>Weekly</h3><ul><li><div><span class="font-bold">Wed</span><span>0″</span></div></li></ul></section>
  <section><h3 id="lift-status">Lift Status</h3><ul>${[
    ["Sunnyside", "Open"],
    ["Bridger", "Closed"],
    ["Pierre's Knob", "On Hold"],
    ["Schlasman's", "Opening at 10am"],
    ["Snowflake", "Open"],
  ]
    .map(bridgerLift)
    .join("")}</ul></section>`;
test("Bridger Bowl reports its lifts and leaves every run unreported", () => {
  const seen = read("bridger-bowl", bridger());
  assert.deepEqual(seen.lifts, {
    Sunnyside: true,
    Bridger: false,
    Snowflake: true,
  });
  assert.deepEqual([seen.open, seen.closed], [[], []]);
  assert.equal(seen.file.snow.baseDepth_cm, 109.2);
  assert.equal(seen.file.reportedOn, "2026-12-30");
  assert.deepEqual(seen.unmatched, []);
});

// Discovery
const discoveryRow = ([name, status, condition = "--"]) =>
  `<tr class="odd"><td><img alt="Black" /></td><td>${name}</td><td>
  ${status} </td><td> ${condition} </td><td>${status === "Closed" ? "Closed" : "--"}</td></tr>`;
const discovery = (day = "December 30, 2026", jubilee = "ON HOLD") =>
  `<div>55 TRAILS OPEN</div><div>26 BASE DEPTH</div>
  <section id="section1"><h4 class="">UPDATED: ${day} at 9:28 am</h4>
  <h4>EASY TRIPLE CHAIR - OPEN &nbsp;&nbsp;&nbsp; TOTEMOFF MAGIC CARPET - CLOSED</h4>
  <table id="trail"><tr class="even"><td></td><td><h5>Run</h5></td><td><h5>Status</h5></td><td><h5>Condition</h5></td><td><h5>Comments</h5></td></tr>
  ${[["Lums Run", "Open", "Groomed"]].map(discoveryRow).join("")}</table>
  <h4>JUBLIEE TRIPLE CHAIR - ${jubilee}</h4><table id="trail">
  ${[
    ["Sapphire", "Closed", "Groomed"],
    ["Sunnyvale Terrain Park", "Open"],
  ]
    .map(discoveryRow)
    .join("")}</table>
  <h4> RUMSEY DOUBLE CHAIR - CLOSED </h4>
  <h4>SILVER CHIEF TRIPLE CHAIR - OPEN</h4><table id="trail">
  ${[
    ["Upper Claim Jumper", "Open", "Groomed"],
    ["Lower Claim Jumper", "Open"],
    ["Upper Southern Cross", "Open"],
    ["Lower Southern Cross", "Closed"],
    ["Catch-A-Wave", "Open", "Early Season Conditions"],
    ["Tap'er Lite", "Closed"],
    ["Russell", "Closed"],
  ]
    .map(discoveryRow)
    .join("")}</table></section>`;
test("Discovery's headings report the lifts, two in one line where it does so", () => {
  const seen = read("discovery", discovery());
  assert.deepEqual(seen.lifts, {
    Easy: true,
    "Totemoff Carpet": false,
    Rumsey: false,
    "Silver Chief": true,
  });
});
test("a plan or a condition beside a lift at Discovery does not open it", () => {
  const lift = (status) =>
    read("discovery", discovery("December 30, 2026", status)).lifts.Jubilee;
  assert.equal(lift("OPEN"), true);
  assert.equal(lift("CLOSED"), false);
  for (const plan of [
    "OPEN FRIDAY",
    "OPEN WEEKENDS ONLY",
    "OPEN AT 10 AM",
    "OPEN - ON HOLD",
  ])
    assert.equal(lift(plan), undefined, plan);
});
test("the snow depths in Discovery's header have no date and stay out", () => {
  assert.equal(read("discovery", discovery()).file.snow, undefined);
});
test("Discovery's run in two parts is partly open when only one part is", () => {
  const seen = read("discovery", discovery());
  assert.deepEqual(seen.open, ["Catchwave", "Claimjumper", "Lum's Run"]);
  assert.deepEqual(seen.closed, ["Russel", "Sapphire", "Tap Lite"]);
  assert.deepEqual(seen.unmatched, ["Sunnyvale Terrain Park"]);
  assert.ok(seen.unreported.includes("Southern Cross"));
  const southernCross = load("discovery").trails.find(
    (f) => f.name === "Southern Cross",
  );
  assert.equal(seen.file.today.states[southernCross.id], "partial");
  assert.deepEqual(seen.groomed, ["Lum's Run", "Sapphire"]);
  assert.equal(seen.file.reportedOn, "2026-12-30");
});

for (const [slug, page] of [
  ["mt-norquay", norquay("Saturday, December 26")],
  ["whitefish", whitefish("Sunday, Dec. 27, 2026:")],
  ["bridger-bowl", bridger("Saturday, December 26th, 2026")],
  ["discovery", discovery("December 26, 2026")],
])
  test("an old report is refused at " + slug, () => {
    assert.throws(() => read(slug, page), /days old/);
  });
