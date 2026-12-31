import test from "node:test";
import assert from "node:assert/strict";
import { convert } from "../pipeline/live/ops/refresh.mjs";
import { sources } from "../pipeline/live/ops/sources.mjs";
import { load } from "./packs.mjs";

/** Reads a report against the real map, with the statuses under their names. */
function read(slug, text, now, extra = {}) {
  const source = sources.find((s) => s.slug === slug);
  assert.ok(source, slug);
  const { mountain, lifts, trails } = load(slug);
  const { file, unmatched } = convert(
    { text, extra },
    source,
    { timeZone: mountain.timezone, lifts, trails },
    new Date(now),
  );
  const { closedTrails, unreportedTrails, groomedTrails = [] } = file.today;
  const name = new Map(trails.map((t) => [t.id, t.name])),
    names = (ids) => [...new Set(ids.map((id) => name.get(id)))].sort();
  return {
    file,
    unmatched,
    lifts: Object.fromEntries(
      lifts.flatMap((l) =>
        file.today.lifts[l.id] ? [[l.name, file.today.lifts[l.id].open]] : [],
      ),
    ),
    open: names(
      trails
        .map((t) => t.id)
        .filter(
          (id) => !closedTrails.includes(id) && !unreportedTrails.includes(id),
        ),
    ),
    closed: names(closedTrails),
    groomed: names(groomedTrails),
  };
}
const now = "2026-12-30T21:00Z";

// Schweitzer, in the public directory of Mountain Powder
const trail = (Name, StatusEnglish, Grooming = "No") => ({
    Name,
    StatusEnglish,
    Grooming,
    TrailIcon: "BlueSquare",
  }),
  area = (Name, Lifts, Trails) => ({
    Name,
    Lifts: Lifts.map(([Name, StatusEnglish]) => ({ Name, StatusEnglish })),
    Trails,
  }),
  schweitzer = (LastUpdate, ...MountainAreas) =>
    JSON.stringify({
      Resorts: [
        {
          Name: "Schweitzer Summer",
          SnowReport: { LastUpdate: "2026-12-30T08:00:00-0800" },
          MountainAreas: [
            area("Schweitzer Bowl", [["Stella Express", "closed"]], []),
          ],
        },
        {
          Name: "Schweitzer",
          SnowReport: { LastUpdate, BaseArea: {}, SnowBaseRangeCM: "" },
          MountainAreas,
        },
      ],
    });
test("Schweitzer reads both of its bowls and leaves out its cross-country trails", () => {
  const { file, lifts, open, closed, groomed } = read(
    "schweitzer",
    schweitzer(
      "2026-12-30T11:39:42-0800",
      area(
        "Schweitzer Bowl",
        [
          ["Basin Express", "open"],
          ["Sunnyside Double", "closed"],
          ["Lakeview Triple", "hold"],
        ],
        [
          trail("Gypsy", "open", "Second Shift"),
          trail("Heather's Run", "closed"),
        ],
      ),
      area(
        "Outback Bowl",
        [["Stella Express", "open"]],
        [trail("Vagabond", "open")],
      ),
      area("Cross Country Trails", [], [trail("Timber Cruiser", "open")]),
    ),
    now,
  );
  assert.equal(file.reportedOn, "2026-12-30");
  assert.deepEqual(lifts, {
    "The Basin Express": true,
    "Sunny Side": false,
    Stella: true,
  });
  assert.deepEqual(open, ["Gypsy", "Vagabond"], "a Nordic row opens no run");
  assert.deepEqual(closed, ["Heather's Run"]);
  assert.deepEqual(groomed, ["Gypsy"]);
});
test("Schweitzer refuses a report from last week", () => {
  assert.throws(
    () =>
      read(
        "schweitzer",
        schweitzer(
          "2026-12-23T11:39:42-0800",
          area("Schweitzer Bowl", [["Basin Express", "open"]], []),
        ),
        now,
      ),
    /days old/,
  );
});

// Bogus Basin
const run = (title, openingStatus, groomingStatus = "NOT_GROOMED", type) => ({
    title,
    openingStatus,
    groomingStatus,
    trailType: type ?? "DOWNHILL_SKIING",
  }),
  bogus = (lifts, day = "Wednesday, December 30th") =>
    `<h2>Current Conditions</h2><p>${day}</p><p>Updated 9:45 am</p><p>Posted January 4th</p>
    <x-filterable-lift-trail-status data-data='${JSON.stringify({ lifts }).replaceAll('"', "&quot;")}'></x-filterable-lift-trail-status>`,
  chair = (title, openingStatus, ...trails) => ({
    title,
    openingStatus,
    trails,
  });
const bogusSnow = (day) =>
  `<p>Base Depth</p><p>34</p><p>in</p><p>Season Total</p><p>78</p><p>24H</p><p>5</p><p>″</p><p>Last update:</p><p>${day}, 6:09 AM</p>`;
test("Bogus Basin reads lifts, runs and last night's grooming", () => {
  const { file, lifts, open, closed, groomed } = read(
    "bogus-basin",
    bogus([
      chair(
        "Superior Express",
        "OPEN",
        run("Shindig", "OPEN", "EVENING_GROOMED"),
        run("Matchless", "OPEN", "H48_GROOMED"),
        run("Tiger", "CLOSED"),
        run("Liberty", "ON_HOLD"),
        run("Sunset", "OPEN", "UNDEF", "SKI_TOURING"),
      ),
      chair("Showcase Chair", "CLOSED", run("Alpine", "OPEN")),
      chair("Bitterroot Chair", "OPEN"),
      chair("Terrain Parks", "UNDEF"),
    ]),
    now,
    {
      snow: bogusSnow("December 30th"),
    },
  );
  assert.equal(file.reportedOn, "2026-12-30");
  assert.deepEqual(lifts, {
    "Superior Express #3": true,
    "Showcase Chair #4": false,
    "Bitterroot #5": true,
  });
  assert.deepEqual(open, ["Alpine", "Matchless", "Shindig"]);
  assert.deepEqual(closed, ["Tiger"]);
  assert.deepEqual(groomed, ["Shindig"], "two days old is not groomed today");
  assert.equal(file.snow.baseDepth_cm, 86.4);
  assert.equal(file.snow.snowfall24h_cm, 12.7);
});
test("Bogus Basin leaves out snow from an earlier day", () => {
  const { file } = read(
    "bogus-basin",
    bogus([chair("Superior Express", "OPEN", run("Shindig", "OPEN"))]),
    now,
    { snow: bogusSnow("December 28th") },
  );
  assert.equal(file.snow, undefined);
});
test("Bogus Basin refuses a page that still shows an older day", () => {
  assert.throws(
    () =>
      read(
        "bogus-basin",
        bogus(
          [chair("Superior Express", "OPEN", run("Shindig", "OPEN"))],
          "Friday, December 25th",
        ),
        now,
      ),
    /days old/,
  );
});

// Tamarack Resort
const label = (text) =>
    `<span class="sr-icon-label"><span>${text}</span></span>`,
  tamarackRow = ([name, status, condition = ""]) =>
    `<tr><th scope="row"><span class="sr-trail__name">${name}</span></th><td data-label="Condition">${condition && label(condition)}</td><td data-label="Status">${label(status)}</td></tr>`,
  tamarack = ({
    lifts = [],
    runs = [],
    nordic = [],
    liftDay = "2026/12/30 10:22",
    runDay = "2026/12/30 12:16",
    snowDay = "30 Dec 2026 at 6:41 AM",
  }) => `<p class="sr-summary__updated">Last update: ${snowDay}</p>
    <ul><li><span>2"</span><span>24 HRS Summit</span></li><li><span>37"</span><span>Summit Base Depth</span></li></ul>
    <p class="sr-report__updated">Last update: ${liftDay}</p>
    <table class="sr-table sr-table--lifts sr-table--cols-2">${lifts.map(([name, status]) => `<tr><th scope="row">${name}</th><td data-label="Operating Hours">09:00 AM - 03:30 PM</td><td data-label="Status">${label(status)}</td></tr>`).join("")}</table>
    <p class="sr-report__updated">Last update: 2026/12/22 06:56</p>
    <table class="sr-table sr-table--lifts sr-table--cols-1"><tr><th scope="row">Uphill Access</th><td data-label="Status">${label("Open")}</td></tr></table>
    <p class="sr-report__updated">Last update: ${runDay}</p>
    <div id="sr-panel-downhill"><table>${runs.map(tamarackRow).join("")}</table></div>
    <div id="sr-panel-nordic"><table>${nordic.map(tamarackRow).join("")}</table></div>`;
const tamarackDay = {
  lifts: [
    ["Summit Express", "Open"],
    ["Wildwood Express", "Closed"],
    ["Buttercup Chair", "Open at noon"],
  ],
  runs: [
    ["Ladle", "Open", "Groomed"],
    ["Vista", "Closed"],
    ["Discovery", "Closed"],
  ],
  nordic: [["Discovery", "Open", "Groomed"]],
};
test("Tamarack reads its lifts and downhill runs, not its Nordic trails", () => {
  const { file, lifts, open, closed, groomed } = read(
    "tamarack",
    tamarack(tamarackDay),
    now,
  );
  assert.equal(file.reportedOn, "2026-12-30");
  assert.deepEqual(lifts, {
    "Summit Express": true,
    "Wildwood Express": false,
  });
  assert.deepEqual(open, ["Ladle"]);
  assert.deepEqual(closed, ["Discovery", "Vista"]);
  assert.deepEqual(groomed, ["Ladle"]);
  assert.equal(file.snow.baseDepth_cm, 94);
  assert.equal(file.snow.snowfall24h_cm, 5.1);
});
test("Tamarack's open lifts say when they close", () => {
  const { today } = read("tamarack", tamarack(tamarackDay), now).file;
  const { lifts } = load("tamarack");
  const closes = (name) =>
    today.lifts[lifts.find((l) => l.name === name).id]?.closes;
  assert.equal(closes("Summit Express"), "15:30");
  assert.equal(closes("Wildwood Express"), undefined, "it is closed");
});
test("Tamarack is as old as the older of its lift and run lists", () => {
  const { file, lifts, open } = read(
    "tamarack",
    tamarack({ ...tamarackDay, runDay: "2026/12/29 16:00" }),
    now,
  );
  assert.equal(file.reportedOn, "2026-12-29");
  assert.equal(lifts["Summit Express"], true);
  assert.deepEqual(open, ["Ladle"]);
  for (const old of ["liftDay", "runDay"])
    assert.throws(
      () =>
        read(
          "tamarack",
          // The same day of the year before is not today.
          tamarack({ ...tamarackDay, [old]: "2025/12/30 10:22" }),
          now,
        ),
      /days old/,
    );
});
test("Tamarack's run in two colors has a status only when both agree", () => {
  const wildwood = (green, condition) =>
    read(
      "tamarack",
      tamarack({
        ...tamarackDay,
        runs: [
          ["Ladle", "Open"],
          ["Wildwood Way Blue", "Open", "Groomed"],
          ["Wildwood Way Green", green, condition],
        ],
      }),
      now,
    );
  assert.deepEqual(wildwood("Closed").open, ["Ladle"]);
  assert.deepEqual(wildwood("Closed").closed, []);
  assert.deepEqual(wildwood("Open").groomed, [], "one part was not groomed");
  assert.deepEqual(wildwood("Open", "Groomed").groomed, ["Wildwood Way"]);
});
test("Tamarack leaves out snow that is older than its lists", () => {
  const { file } = read(
    "tamarack",
    tamarack({ ...tamarackDay, snowDay: "28 Dec 2026 at 6:41 AM" }),
    now,
  );
  assert.equal(file.snow, undefined);
});

// Silver Mountain Resort
const badge = (status) =>
    `<span class="status-badge" data-status="${status.toLowerCase()}">${status}</span>`,
  silver = (lifts, day = "Dec 30, 9:33 AM") =>
    `<p class="trail-summary"><span>26 of 78 runs groomed.</span><span>Last updated ${day}</span></p>` +
    lifts
      .map(
        ([name, status, ...runs]) =>
          `<details><summary class="status-list__head"><h2 class="status-list__name">${name}</h2>${badge(status)}</summary><ul>${runs
            .map(
              ([run, open, groomed]) =>
                `<li class="status-list__row"><span class="status-list__row-name">${run}</span>${groomed ? '<span class="groomed-tag">Groomed</span>' : ""}${badge(open)}</li>`,
            )
            .join("")}</ul></details>`,
      )
      .join("");
const silverSnow = (day) =>
  `<h3>Special Notes and Events</h3><p>${day} 05:05 AM Come and ski.</p><p>2 in.</p><p>Last 24 Hours</p><p>45 in.</p><p>Summit Snow Depth</p>`;
test("Silver Mountain leaves out snow from an earlier day", () => {
  const { file } = read("silver-mountain", silver([["Chair 2", "Open"]]), now, {
    snow: silverSnow("12/28/26"),
  });
  assert.equal(file.snow, undefined);
});
test("Silver Mountain reads chairs, runs in sections and grooming", () => {
  const { file, lifts, open, closed, groomed, unmatched } = read(
    "silver-mountain",
    silver([
      [
        "Chair 2",
        "Open",
        ["Upper Quicksilver", "Open"],
        ["Lower Quicksilver", "Closed", true],
        ["Main Terrain Park", "Closed"],
      ],
      [
        "Chair 4",
        "Closed",
        ["East Tamarack", "Open", true],
        ["West Tamarack", "Open"],
        ["Upper Centennial", "Open"],
        ["Middle Centennial", "Closed"],
        ["Half Pipe", "Open"],
        ["Upper Gold", "Open", true],
        ["Lower Gold", "Open"],
      ],
      ["Prospector Adventure", "Open", ["Easy Street", "Open"]],
    ]),
    now,
    {
      snow: silverSnow("12/30/26"),
    },
  );
  assert.equal(file.reportedOn, "2026-12-30");
  assert.deepEqual(lifts, {
    "Chair 2": true,
    "Chair 4": false,
    "Moving Carpet": true,
  });
  assert.deepEqual(open, [
    "Easy Street",
    "Gold",
    "Half Pipe",
    "Lower Gold",
    "Quicksilver",
    "Tamarack",
  ]);
  assert.deepEqual(
    closed,
    ["Lower Quicksilver"],
    "sections of Centennial differ",
  );
  assert.deepEqual(
    groomed,
    ["Gold", "Lower Quicksilver"],
    "only one side of Tamarack was groomed",
  );
  assert.deepEqual(unmatched, ["Main Terrain Park"]);
  assert.equal(file.snow.baseDepth_cm, 114.3);
  assert.equal(file.snow.snowfall24h_cm, 5.1);
});
test("Silver Mountain refuses a report from last week", () => {
  assert.throws(
    () => read("silver-mountain", silver([["Chair 2", "Open"]], "Dec 23"), now),
    /days old/,
  );
});

// Lost Trail Ski Area
const heading = (text) => `<div class="elementor-heading-title">${text}</div>`,
  lostTrail = ({
    day = "December 30, 2026 6:00 am",
    lifts = "5/5",
    trails = "69/69",
    hours = "HOLIDAY HOURS: Open EVERY DAY December 17 through January 4",
  } = {}) =>
    [
      "Snow Report for " + day,
      "New Snow, 24 hours",
      '3"',
      "Snow Depth - Top",
      '38"',
      "Snow Depth - Bottom",
      '29"',
      "Number of Lifts Open",
      lifts,
      "Trails Open",
      trails,
      "Terrain Parks Open",
      "0/2",
      "Lift Report",
      "Open Thursday—Sunday.",
      ...[1, 2, 3, 4, 5].flatMap((n) => ["Chair " + n, "9:30 am"]),
    ]
      .map(heading)
      .join("") + `<p>${hours}</p>`;
test("Lost Trail opens its chairs and named runs when its report counts all of them", () => {
  const { file, lifts, open, closed } = read("lost-trail", lostTrail(), now);
  assert.equal(file.reportedOn, "2026-12-30");
  assert.deepEqual(lifts, {
    "Chair 1": true,
    "Chair 2": true,
    "Huckleberry Lift": true,
    "Saddle Mountain Lift Chair 4": true,
    "Chair 5": true,
  });
  assert.ok(open.includes("Thunder") && open.includes("Bunny Hill"));
  for (const gated of ["Hollywood Bowl", "The Play Ground", "Burnt Trees"])
    assert.ok(!open.includes(gated), "gates decide on " + gated);
  assert.deepEqual(closed, []);
  assert.deepEqual(file.snow, {
    baseDepth_cm: 73.7,
    baseMax_cm: 96.5,
    snowfall24h_cm: 7.6,
  });
});
test("Lost Trail does not say which chairs run when only some do", () => {
  const { lifts, open } = read("lost-trail", lostTrail({ lifts: "4/5" }), now);
  assert.deepEqual(lifts, {}, "hours are a plan");
  assert.ok(open.includes("Thunder"));
  assert.throws(
    () => read("lost-trail", lostTrail({ lifts: "4/5", trails: "60/69" }), now),
    /No status/,
  );
});
test("Lost Trail is closed when its report counts none", () => {
  const { lifts, open, closed } = read(
    "lost-trail",
    lostTrail({ lifts: "0/5", trails: "0/69" }),
    now,
  );
  assert.deepEqual(lifts, {
    "Chair 1": false,
    "Chair 2": false,
    "Huckleberry Lift": false,
    "Saddle Mountain Lift Chair 4": false,
    "Chair 5": false,
  });
  assert.deepEqual(open, []);
  assert.ok(closed.includes("Thunder"));
});
test("Lost Trail has no status on a weekday when it stays closed", () => {
  const on = (day, hours) => () =>
    read(
      "lost-trail",
      lostTrail({ day: day + ", 2027 6:00 am", hours }),
      `2027-01-${day.slice(-2)}T18:00Z`,
    );
  const usual = "HOURS: 9:30am to 4pm";
  assert.throws(on("January 05"), /No status/, "a Tuesday after the holidays");
  assert.throws(on("January 13", usual), /No status/, "a Wednesday");
  assert.equal(on("January 04")().lifts["Chair 1"], true, "a holiday Monday");
  assert.equal(on("January 14", usual)().lifts["Chair 1"], true, "a Thursday");
});
test("Lost Trail gives no status when its totals no longer fit the lists", () => {
  assert.throws(
    () => read("lost-trail", lostTrail({ lifts: "3/3", trails: "9/9" }), now),
    /No status/,
  );
});
test("Lost Trail's report counts only on its own day", () => {
  assert.throws(
    () =>
      read("lost-trail", lostTrail({ day: "December 29, 2026 6:00 am" }), now),
    /1 days old/,
  );
});
