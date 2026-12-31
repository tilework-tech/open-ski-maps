import assert from "node:assert/strict";
import test from "node:test";
import { convert } from "../pipeline/live/ops/refresh.mjs";
import { sources } from "../pipeline/live/ops/sources.mjs";
import { load } from "./packs.mjs";

/** The status that a map with two lifts, two runs and a park gets from a report. */
function report(slug, text, extra) {
  const source = sources.find((s) => s.slug === slug);
  assert.ok(source, slug);
  return convert(
    { text, extra },
    source,
    {
      timeZone: "America/Denver",
      lifts: [
        { id: "a", name: "North" },
        { id: "b", name: "South" },
      ],
      trails: [
        { id: "c", name: "Pine" },
        { id: "d", name: "Fir" },
        { id: "p", name: "Cactus Park", park: true },
      ],
    },
    new Date("2026-12-30T19:00Z"),
  ).file;
}

/** The status of runs on the published map of a resort, by their names there. */
function onMap(slug, text, ...names) {
  const { lifts, trails, mountain } = load(slug);
  const { today } = convert(
    { text },
    sources.find((s) => s.slug === slug),
    { timeZone: mountain.timezone, lifts, trails },
    new Date("2026-12-30T19:00Z"),
  ).file;
  return names.map((name) => {
    const ids = trails.filter((t) => t.name === name).map((t) => t.id);
    assert.ok(ids.length, name);
    const all = (list) => ids.every((id) => list?.includes(id));
    return all(today.closedTrails)
      ? "closed"
      : all(today.unreportedTrails)
        ? "unreported"
        : all(today.groomedTrails)
          ? "open, groomed"
          : "open";
  });
}

const flight = (value) =>
  `<script>self.__next_f.push(${JSON.stringify([1, value])})</script>`;
/** The report as Taos ships it: inside script calls that split the data anywhere. */
function taos(areas) {
  const data = `29:["$","$L30",null,${JSON.stringify({ areas })}]\n`;
  return (
    `<p>Snow Fall</p><p>24 Hours</p><h4>2"</h4><p>Base Depth</p><h4>32"</h4>` +
    flight(data.slice(0, 60)) +
    flight(data.slice(60))
  );
}

test("Taos reads the areas in the page, with its night grooming", () => {
  const file = report(
    "taos-ski-valley",
    taos([
      {
        name: "Front",
        slopes: [
          { name: "Pine", open: true, conditions: "grooming-night" },
          { name: "Fir", open: false, conditions: "$undefined" },
        ],
        lifts: [{ name: "North", status: "open" }],
      },
      {
        name: "Back",
        slopes: [
          {
            name: "Cactus Park",
            open: true,
            difficulty: "terrain-park-easy",
            conditions: "moguls",
          },
        ],
        lifts: [{ name: "South", status: "on-hold" }],
      },
    ]),
  );
  assert.deepEqual(file.today.lifts, { a: { open: true } });
  assert.deepEqual(file.today.closedTrails, ["d"]);
  assert.deepEqual(file.today.groomedTrails, ["c"]);
  assert.deepEqual(file.today.openParks, ["p"]);
  assert.deepEqual(file.snow, { baseDepth_cm: 81.3, snowfall24h_cm: 5.1 });
  assert.throws(() => report("taos-ski-valley", "<p>Closed for summer</p>"));
});

test("Angel Fire tells groomed from not groomed, and a closing time from a status", () => {
  const row = (name, status, words) =>
    `<tr><td>${name}</td><td><span class="status status-${status}">${status}</span></td><td><small>${words}</small></td></tr>`;
  const file = report(
    "angel-fire",
    `<ul><li><h3>24 Hours</h3><span>1”</span></li><li><h3>Base Depth</h3><span>30”</span></li></ul>
    <table class="lift-report">${row("North", "open", "closes at 4:00 PM")}${row("South", "closed", "opens at 9:00 AM")}</table>
    <table class="trail-report">${row("Pine", "open", "groomed")}${row("Fir", "closed", "not groomed")}</table>`,
  );
  assert.deepEqual(file.today.lifts, {
    a: { open: true, closes: "16:00" },
    b: { open: false },
  });
  assert.deepEqual(file.today.closedTrails, ["d"]);
  assert.deepEqual(file.today.groomedTrails, ["c"]);
  assert.deepEqual(file.today.unreportedTrails, ["p"]);
  assert.deepEqual(file.snow, { baseDepth_cm: 76.2, snowfall24h_cm: 2.5 });
});

test("Ski Santa Fe opens nothing on a closed mountain and ignores old grooming marks", () => {
  const lifts = JSON.stringify({
    docs: [
      {
        name: "North",
        status: "Open",
        openTime: "9:00 AM",
        closeTime: "4:00 PM",
      },
      { name: "South", status: "On Hold", closeTime: "4:00 PM" },
    ],
  });
  const extra = (mountainStatus) => ({
    trails: JSON.stringify({
      docs: [
        {
          name: "Pine",
          status: "Open",
          groomingStatus: "Groomed Today",
          lastGroomed: "2026-12-06",
        },
        { name: "Fir", status: "Closed" },
        { name: "Cactus Park", status: "Open", difficulty: "Terrain Park" },
      ],
    }),
    conditions: JSON.stringify({
      mountainStatus,
      weather: { snowReport: { snow24h: 1, baseDepth: 32 } },
    }),
  });
  const open = report("ski-santa-fe", lifts, extra("open"));
  assert.deepEqual(open.today.lifts, { a: { open: true, closes: "16:00" } });
  assert.deepEqual(open.today.closedTrails, ["d"]);
  assert.deepEqual(open.today.openParks, ["p"]);
  assert.equal(open.today.groomedTrails, undefined);
  assert.deepEqual(open.snow, { baseDepth_cm: 81.3, snowfall24h_cm: 2.5 });
  const closed = report("ski-santa-fe", lifts, extra("closed-season"));
  assert.deepEqual(closed.today.lifts, {
    a: { open: false },
    b: { open: false },
  });
  assert.deepEqual(closed.today.closedTrails, ["c", "d", "p"]);
  // Without the mountain's own status, an open lift may be left over from last season.
  assert.throws(() => report("ski-santa-fe", lifts, {}));
  assert.throws(() => report("ski-santa-fe", lifts, extra(null)));
  assert.throws(() => report("ski-santa-fe", lifts, extra("on-hold")));
});

test("Ski Apache shows the day of its report, and leaves the rating out of trail names", () => {
  const table = (caption, rows) =>
    `<table class="sa-booking__table"><caption>${caption}</caption><tbody>${rows
      .map(([name, status]) => `<tr><td>${name}</td><td>${status}</td></tr>`)
      .join("")}</tbody></table>`;
  const page = (updated) =>
    `<p class="sa-updated">Today’s conditions have not been posted yet. Updated 11:52 pm ${updated}.</p>
    <dl><div><dt>New Snow (24 hrs)</dt><dd>0"</dd></div><div><dt>Base Depth</dt><dd>20"</dd></div></dl>` +
    table("Current Lift Status", [
      ["North", "Open"],
      ["South", "Closed"],
    ]) +
    table("Current Trail Status", [
      ["<svg><title>Blue Square</title></svg> Pine", "Closed"],
      ["Fir", "Open"],
    ]);
  const file = report("ski-apache", page("Dec 29"));
  assert.equal(file.reportedOn, "2026-12-29");
  assert.deepEqual(file.today.lifts, { a: { open: true }, b: { open: false } });
  assert.deepEqual(file.today.closedTrails, ["c"]);
  assert.deepEqual(file.snow, { baseDepth_cm: 50.8, snowfall24h_cm: 0 });
  assert.throws(() => report("ski-apache", page("Dec 20")), /days old/);
});

test("Arizona Snowbowl keeps park reports apart from the runs", () => {
  const file = report(
    "arizona-snowbowl",
    `<div>24″</div><div>Base Depth</div>
    <ul><li class="m-lift-status-open"><h3>North</h3><div class="has-m-h-small-font-size">Hours: 9am-4pm</div><div class="has-m-h-small-font-size m-status m-status-open">Open</div></li>
    <li class="m-lift-status-on-hold"><h3>South</h3><div class="m-status-on-hold">On Hold</div></li></ul>
    <ul><li class="m-filter-target m-filter-status m-filter-value-groomed"><h4>Pine</h4><div class="m-status-open">Open</div></li>
    <li class="m-filter-target m-filter-status m-filter-value-not-groomed"><h4>Fir</h4><div class="m-status-closed">Closed</div></li></ul>
    <ul><li class="m-terrain-status-open"><h3>Cactus Park</h3><div class="m-status-open">Open</div></li>
    <li class="m-terrain-status-open"><h3>Fir Terrain Park</h3><div class="m-status-open">Open</div></li></ul>`,
  );
  assert.deepEqual(file.today.lifts, { a: { open: true, closes: "16:00" } });
  assert.deepEqual(file.today.closedTrails, ["d"]);
  assert.deepEqual(file.today.openParks, ["p"]);
  assert.deepEqual(file.today.groomedTrails, ["c"]);
});

test("Sunrise reads its icons and refuses an old report", () => {
  const icon = (name) => `<td><img src="/uploads/${name}.png"></td>`;
  const page = (updated) => `<span>Updated: ${updated} 8:04am</span>
    <p>1“</p><p>24 hour snowfall</p><p>24“</p><p>Base Depth</p><p>29“</p><p>Season Total</p>
    <table><tr class="liftsrow"><td><img src="/uploads/open_check.png"><p>Open</p></td><td><h4>North</h4><p>Lift 1</p></td></tr>
    <tr class="liftsrow"><td><img src="/uploads/closed_x.png"><p>Closed</p></td><td><h4>South</h4><p>Lift 2</p></td></tr></table>
    <table><tr class="trailsrow">${icon("green_trail")}<td><h4>Pine</h4></td>${icon("snow_groomer")}${icon("open_check")}</tr>
    <tr class="trailsrow">${icon("blue_trail")}<td><h4>Fir</h4></td>${icon("no_snow_groomer")}${icon("closed_x")}</tr></table>`;
  const file = report("sunrise-park", page("December 30th, 2026"));
  assert.equal(file.reportedOn, "2026-12-30");
  assert.deepEqual(file.today.lifts, { a: { open: true }, b: { open: false } });
  assert.deepEqual(file.today.closedTrails, ["d"]);
  assert.deepEqual(file.today.groomedTrails, ["c"]);
  assert.equal(file.snow.baseDepth_cm, 61);
  assert.throws(
    () => report("sunrise-park", page("December 12th, 2026")),
    /days old/,
  );
});

test("the closed top of El Sol stays closed while the run below is open", () => {
  const rows = [
    ["El Sol", "open"],
    ["Upper El Sol", "closed"],
  ].map(
    ([name, status]) =>
      `<tr><td>${name}</td><td><span class="status-${status}">${status}</span></td></tr>`,
  );
  assert.deepEqual(
    onMap(
      "angel-fire",
      `<table class="trail-report">${rows.join("")}</table>`,
      "El Sol",
      "Upper El Sol",
    ),
    ["open", "closed"],
  );
});

test("a run that the map draws whole needs one answer from all its sections", () => {
  const sunrise = (rows) =>
    `Updated: December 30th, 2026 <table>${rows
      .map(
        ([name, open, groomed]) =>
          `<tr class="trailsrow"><td><h4>${name}</h4></td><td><img src="/${groomed ? "" : "no_"}snow_groomer.png"></td><td><img src="/${open ? "open_check" : "closed_x"}.png"></td></tr>`,
      )
      .join("")}</table>`;
  const runs = ["Quakie", "Lupe's Rainbow", "Spruceridge"];
  assert.deepEqual(
    onMap(
      "sunrise-park",
      sunrise([
        ["Quakie (Glade)", true],
        ["Lower Quakie", false],
        ["Lupe's Rainbow", true, true],
        ["Lower Lupe's Rainbow", true],
        ["Spruce Ridge", false],
        ["Lower Spruce Ridge", true, true],
      ]),
      ...runs,
    ),
    ["unreported", "open", "open, groomed"],
  );
  const snowbowl = (upper, lower) =>
    `<ul>${[
      ["Casino", lower],
      ["Upper Casino", upper],
    ]
      .map(
        ([name, status]) =>
          `<li class="m-filter-target m-filter-status"><h4>${name}</h4><div class="m-status-${status}"></div></li>`,
      )
      .join("")}</ul>`;
  assert.deepEqual(
    [
      ["open", "open"],
      ["closed", "open"],
      ["closed", "closed"],
    ].flatMap((state) =>
      onMap(
        "arizona-snowbowl",
        // Another run keeps the page from being refused when Casino has no status.
        snowbowl(...state) +
          `<ul><li class="m-filter-target m-filter-status"><h4>Tiger</h4><div class="m-status-open"></div></li></ul>`,
        "Casino",
      ),
    ),
    ["open", "unreported", "closed"],
  );
});
