// What the words of a report mean, from the page of a resort to the answer that the map reads.
import assert from "node:assert/strict";
import { test } from "node:test";
import { convert } from "../pipeline/live/ops/refresh.mjs";
import { sources } from "../pipeline/live/ops/sources.mjs";
import { statusOf } from "../pipeline/live/ops/status.mjs";
import { load } from "./packs.mjs";

const now = new Date("2026-12-30T15:00:00Z");
const feature = ([id, name, more]) => ({ id, name, ...more });
const pack = (lifts, trails = []) => ({
  timeZone: "America/New_York",
  lifts: lifts.map(feature),
  trails: trails.map(feature),
});
const read = (slug, text, features, extra = {}) =>
  convert(
    { text, extra },
    sources.find((s) => s.slug === slug),
    features,
    now,
  );
/** A page with one list for lifts and trails, read by the words of each row. */
const words = (rows, features, aliases) =>
  convert(
    {
      text: `<table>${rows
        .map(
          ([kind, name, status]) =>
            `<tr class="${kind}"><td>${name}</td><td>${status}</td></tr>`,
        )
        .join("")}</table>`,
      extra: {},
    },
    {
      name: "Example",
      url: "https://example.com",
      aliases,
      groups: ["lift", "trail"].map((kind) => ({
        kind,
        rows: "." + kind,
        name: "td",
        status: "td:last-child",
      })),
    },
    features,
    now,
  );

for (const [status, texts] of Object.entries({
  open: [
    "Open",
    "OPEN",
    "Ouverte",
    "Ouvert damé",
    "✅",
    "Trail Open",
    "Open and Groomed",
    "Open with Natural Snow",
    "Open But Marginal",
    "Open 9:00 am - 4:00 pm",
    "Open 9 AM to 4 PM",
    "Open for the Day",
    "Lift status: Open",
    "Open, 21 features",
    "Open - packed powder",
    true,
  ],
  closed: [
    "closed",
    "Fermée",
    "🔴 Fermé-Closed",
    "Temporarily Closed",
    "Closed for the Day",
    "closed_race_in_progress",
    "CLOSED_CONTEST",
    "wind_closure",
    "Fermeture",
    false,
  ],
  scheduled: [
    "expected",
    "Trail Expected",
    "Scheduled",
    "scheduled/delayed",
    "Scheduled to open 9:00 am",
    "Scheduled to be open",
    "Projected",
    "FORECAST",
    "Prévue",
    "Expected to Open",
    "Scheduled to Operate",
    "Ouverture prévue à 9h30",
  ],
  hold: [
    "hold",
    "On Hold",
    "OnHold",
    "wind_hold",
    "Visibility Hold",
    "Stand By",
    "Closed - Wind Hold",
    "Delayed",
    "Open on standby",
    "Delayed Open",
  ],
  partial: [
    "Partially Open",
    "Partially closed",
    "partial",
    "partially_open",
    "Partiellementouvert",
    "lower_open",
    "upper_open",
    "open_to_mid_station_only",
  ],
  unknown: [
    "",
    null,
    undefined,
    "Pending Update",
    "OUT_OF_PERIOD",
    "Groomed",
    "Marginal",
    "9 AM to 4 PM",
    // A denial, a condition or another day.
    "Not open",
    "Not on hold",
    "Not scheduled to open",
    "Open Friday",
    "Open Weekends",
    "Open weekends only",
    "Open tomorrow",
    "Open soon",
    "Opening Jan. 4 (weather permitting)",
    "Scheduled to open Friday",
    "Expected December 20th",
    "Open until noon, then closed",
    // Not for everybody.
    "Open EXPERTS ONLY",
    "open_ski_ride_school_only",
    "open-as-needed",
    "Limited Open",
    "Open for Race Training",
    "Open for the season",
    "Open to passholders",
    "Open - Race",
    "Open at 10:30am",
    "OPEN 10 AM",
    "Open at noon",
    ...["Open: 10 AM", "Open @ 10am", "Open 10 AM today", "Ouvert à 10h"],
    ...["Open Saturdays", "Open nights", "Open next week"],
    ...["Ouvert les samedis", "Ouvert prochainement", "Sera ouvert"],
    ...["Open - members", "Ouvert aux membres", "members_open"],
    ...["Open conditions permitting", "Ouvert selon les conditions"],
    ...["Open - Mechanical", "Open suspended", "Out of service, open"],
    ...["Won't open", "Cannot open", "Aucune ouverte", "Was open"],
    ...["Half open", "1 of 2 lanes open", "Upper and lower open"],
    ...["TEMPORARILY_OPEN", "OPEN_HIKING"],
    "Closed to snowboarders",
    // A closure that is planned is no plan to open.
    "Scheduled to be closed",
    "Fermeture prévue à 15h",
    ...["Scheduled for maintenance", "Entretien prévu", "Planned outage"],
    ...["Expected to remain down", "High winds expected"],
    ...["Scheduled next week", "Scheduled 01/15/2027", "Prévu le 5"],
    // Part of the grooming, or a closed part of a run that may be open.
    ...["Partially groomed", "Partiellement damé", "lower_closed"],
  ],
}))
  test(`these words mean ${status}`, () => {
    const others = texts.filter((text) => statusOf(text) !== status);
    assert.deepEqual(others, []);
  });

const pico = (rows) =>
  `<p>Updated December 30, 2026</p>` +
  rows
    .map(([kind, name, status]) =>
      kind === "lift"
        ? `<div class="lift-row" data-lift-status="${status}"><div class="lift-name">${name}</div><span class="lift-hours">8:30am – 4pm</span></div>`
        : `<div class="trail-row" data-type="alpine_trail" data-trail-status="${status}"><span class="trail-name">${name}</span></div>`,
    )
    .join("");

test("Pico: an expected lift is scheduled, and a run that is half open is partly open", () => {
  const map = load("pico"),
    idsOf = (name) =>
      [...map.lifts, ...map.trails]
        .filter((f) => f.name === name)
        .map((f) => f.id);
  const [summit] = idsOf("Summit Express Quad"),
    [golden] = idsOf("Golden Express Quad"),
    [rope] = idsOf("Outpost Rope Tow"),
    // The map draws the run in several pieces that share its name.
    goldRush = idsOf("Gold Rush");
  const { file, unmatched, lifts } = read(
    "pico",
    pico([
      ["lift", "Summit Express Quad", "expected"],
      ["lift", "Golden Express Quad", "open"],
      ["lift", "Outpost Rope Tow", "closed"],
      ["trail", "Gold Rush - Lower", "closed"],
      ["trail", "Gold Rush - Upper", "open"],
      ["trail", "Fool's Gold", "closed"],
    ]),
    { ...map, timeZone: "America/New_York" },
  );
  const { today } = file;
  assert.deepEqual(today.states, {
    [summit]: "scheduled",
    ...Object.fromEntries(goldRush.map((id) => [id, "partial"])),
  });
  // Maps that do not know the states still find what they expect.
  assert.deepEqual(today.lifts, {
    [golden]: { open: true, closes: "16:00" },
    [rope]: { open: false },
  });
  assert.deepEqual(today.closedTrails, idsOf("Fool's Gold"));
  for (const id of goldRush) assert.ok(today.unreportedTrails.includes(id));
  assert.equal(lifts.open, 1);
  assert.deepEqual(unmatched, []);
});

test("Boyne: scheduled lifts and parks on hold keep their state", () => {
  const report = {
    updated: "2026-12-30T13:00:00Z",
    currentConditions: {},
    facilities: {
      areas: {
        area: [
          {
            name: "Front",
            lifts: {
              lift: [
                { name: "Swift", status: "Scheduled" },
                { name: "Ramcharger", status: "Open" },
              ],
            },
            freestyleTerrain: {
              parks: { park: [{ name: "Swifty", status: "On Hold" }] },
            },
            trails: { trail: [{ name: "Ambush", status: "Closed" }] },
          },
        ],
      },
    },
  };
  const { file } = read(
    "big-sky",
    JSON.stringify(report),
    pack(
      [
        ["1", "Swift"],
        ["2", "Ramcharger"],
      ],
      [
        ["10", "Swifty", { park: true }],
        ["11", "Ambush"],
      ],
    ),
  );
  assert.deepEqual(file.today.states, { 1: "scheduled", 10: "hold" });
  assert.deepEqual(file.today.openParks, []);
  assert.deepEqual(file.today.closedTrails, ["11"]);
});

test("Deer Valley: the shared Alterra feed gives scheduled, hold and a section that is open", () => {
  const feed = {
    LastUpdate: "2026-12-30",
    MountainAreas: [
      {
        Lifts: [
          { Name: "Carpenter", StatusEnglish: "scheduled" },
          { Name: "Empire", StatusEnglish: "hold" },
        ],
        Trails: [
          { Name: "Ambush", StatusEnglish: "lower_open" },
          { Name: "Big Stick", StatusEnglish: "open" },
          { Name: "Little Bell", StatusEnglish: "groomers_choice" },
        ],
      },
    ],
    SnowReport: { BaseArea: {}, SnowBaseRangeCM: "" },
  };
  const { file, unknown } = read(
    "deer-valley",
    JSON.stringify(feed),
    pack(
      [
        ["1", "Carpenter"],
        ["2", "Empire"],
      ],
      [
        ["10", "Ambush"],
        ["11", "Big Stick"],
        ["12", "Little Bell"],
      ],
    ),
  );
  assert.deepEqual(file.today.states, {
    1: "scheduled",
    2: "hold",
    10: "partial",
  });
  assert.deepEqual(file.today.unreportedTrails, ["10", "12"]);
  assert.deepEqual(unknown, [["groomers_choice", 1]]);
});

test("a status in a class or an icon is read like a word, and a new one is named", () => {
  const lift = (name, status) =>
    `<li class="m-lift-status-${status}"><h3>${name}</h3><div class="m-status m-status-${status}"></div></li>`;
  const purgatory = read(
    "purgatory",
    lift("Village", "open") +
      lift("Hermosa", "on-hold") +
      lift("Needles", "scheduled") +
      lift("Legends", "mystery"),
    pack([
      ["1", "Village"],
      ["2", "Hermosa"],
      ["3", "Needles"],
      ["4", "Legends"],
    ]),
  );
  assert.deepEqual(purgatory.file.today.states, { 2: "hold", 3: "scheduled" });
  assert.deepEqual(purgatory.unknown, [["mystery", 1]]);

  const trail = (name, icon) =>
    `<div class="fx-table-groom"><div class="fx-table-cell"><img data-src="/icons/${icon}.svg"></div><div class="fx-table-cell">${name}</div></div>`;
  const rose = read(
    "mount-rose",
    "<p>Last Update: December 30, 2026</p>" +
      trail("Pines", "open") +
      trail("Ridge", "pending") +
      trail("Bowl", "pending"),
    pack(
      [],
      [
        ["1", "Pines"],
        ["2", "Ridge"],
        ["3", "Bowl"],
      ],
    ),
  );
  assert.equal(rose.file.today.states, undefined);
  assert.deepEqual(rose.file.today.unreportedTrails, ["2", "3"]);
  assert.deepEqual(rose.unknown, [["pending", 2]]);
});

test("a badge for the difficulty or for a hike is no part of the status", () => {
  const run = (name, status) =>
    `<li class="m-filter-target m-filter-status"><h4>${name}</h4><div class="m-status m-status-${status}">${status}</div><div class="m-status m-status-double-black">Expert</div></li>`;
  const runs = pack(
    [],
    [
      ["1", "Hades"],
      ["2", "Styx"],
    ],
  );
  const purgatory = read(
    "purgatory",
    run("Hades", "open") + run("Styx", "closed"),
    runs,
  );
  assert.equal(purgatory.trails.open, 1);
  assert.deepEqual(purgatory.file.today.closedTrails, ["2"]);
  const icon = (name) => `<span class="tsr-report-app-icon-${name}"></span>`,
    hike = (name, status) =>
      `<p class="tsr-report-app-trail-list-trail"><span></span><span>${name}</span><span>${icon(status)}${icon("hike")}</span></p>`;
  const telluride = read(
    "telluride",
    "<p>Last Updated: December 30, 2026</p>" +
      hike("Hades", "open") +
      hike("Styx", "hold"),
    runs,
  );
  assert.equal(telluride.trails.open, 1);
  assert.deepEqual(telluride.file.today.states, { 2: "hold" });
});

test("an icon that is neither open nor closed is named too", () => {
  const row = (name, icon) =>
    `<div class="slope-access-name"><strong>${name}:</strong><img class="status-icon" src="/images/${icon}-32.png"></div>`;
  const { file, unknown } = read(
    "searchmont-resort",
    "<p>Updated December 30</p>" +
      row("Alpha", "green-check") +
      row("Bravo", "red-x") +
      row("Charlie", "clock"),
    pack([
      ["1", "Alpha"],
      ["2", "Bravo"],
      ["3", "Charlie"],
    ]),
  );
  assert.deepEqual(file.today.lifts, { 1: { open: true }, 2: { open: false } });
  assert.equal(unknown.length, 1);
  assert.match(unknown[0][0], /clock/);
});

test("words that nobody knows are counted, and those that are known are not", () => {
  const { unknown } = words(
    [
      ["lift", "Alpha", "Open"],
      ["lift", "Bravo", "On hold"],
      ["trail", "Charlie", "Pending Update"],
      ["trail", "Delta", "Pending  Update"],
      ["trail", "Echo", "Awaiting patrol"],
      ["trail", "Foxtrot", ""],
    ],
    pack([
      ["1", "Alpha"],
      ["2", "Bravo"],
    ]),
  );
  assert.deepEqual(unknown, [
    ["Pending Update", 2],
    ["Awaiting patrol", 1],
  ]);
});

test("a report before opening time, with nothing but plans, still counts", () => {
  const { file } = words(
    [["lift", "Alpha", "Scheduled"]],
    pack([["1", "Alpha"]]),
  );
  assert.deepEqual(file.today.lifts, {});
  assert.deepEqual(file.today.states, { 1: "scheduled" });
});

test("a run in sections is partly open only when one is open and another is not", () => {
  const run = (...sections) =>
    words(
      [
        ["lift", "Alpha", "Open"],
        ...["Upper", "Middle", "Lower"].flatMap((part, i) =>
          sections[i] === undefined
            ? []
            : [["trail", `Superstar - ${part}`, sections[i]]],
        ),
      ],
      pack([["1", "Alpha"]], [["10", "Superstar"]]),
    ).file.today;
  for (const sections of [
    ["Open", "Closed"],
    ["Closed", "Open", "Open"],
    ["Open", "Scheduled"],
    ["On hold", "Open"],
    ["Open", "Closed", "Pending"],
    ["Partially open", "Closed"],
  ]) {
    const { states, unreportedTrails, closedTrails } = run(...sections);
    assert.deepEqual(states, { 10: "partial" }, sections.join());
    assert.deepEqual([unreportedTrails, closedTrails], [["10"], []]);
  }
  assert.deepEqual(run("Scheduled", "Scheduled").states, { 10: "scheduled" });
  // Nobody says that a part of it is open, or that a part is not.
  for (const sections of [
    ["Open", "Pending"],
    ["Closed", "On hold"],
    ["Pending", "Pending"],
    ["Open"],
  ])
    assert.equal(run(...sections).states, undefined, sections.join());
  assert.deepEqual(run("Closed", "Closed").closedTrails, ["10"]);
});

test("sections that a person joined to one run can disagree as well", () => {
  const { today } = words(
    [
      ["trail", "East Tamarack", "Open"],
      ["trail", "West Tamarack", "Closed"],
    ],
    pack([], [["10", "Tamarack"]]),
    { "East Tamarack": "Tamarack", "West Tamarack": "Tamarack" },
  ).file;
  assert.deepEqual(today.states, { 10: "partial" });
  const snowbowl = (name, status) =>
    `<li class="m-filter-target m-filter-status"><h4>${name}</h4><div class="m-status m-status-${status}"></div></li>`;
  const { file } = read(
    "arizona-snowbowl",
    snowbowl("Casino", "open") + snowbowl("Upper Casino", "closed"),
    pack([], [["10", "Casino"]]),
  );
  assert.deepEqual(file.today.states, { 10: "partial" });
});

test("a section that contradicts itself leaves the run without a status", () => {
  const { today } = words(
    [
      ["trail", "Easy Way", "Open"],
      ["trail", "Upper Bear", "Open"],
      ["trail", "Upper Bear", "Closed"],
      ["trail", "Lower Bear", "Closed"],
    ],
    pack(
      [],
      [
        ["10", "Bear"],
        ["11", "Easy Way"],
      ],
    ),
  ).file;
  assert.equal(today.states, undefined);
  assert.deepEqual(today.unreportedTrails, ["10"]);
});

test("two lifts, or two runs that are no sections, never make one partly open", () => {
  const { file, conflicts } = words(
    [
      ["lift", "Launch Lift #1", "Open"],
      ["lift", "Launch Lift #2", "Closed"],
      ["lift", "Alpha", "Open"],
      ["trail", "Bear Trail", "Open"],
      ["trail", "Bear Slope", "Closed"],
    ],
    pack(
      [
        ["1", "Launch"],
        ["2", "Alpha"],
      ],
      [["10", "Bear"]],
    ),
  );
  assert.equal(file.today.states, undefined);
  assert.deepEqual(file.today.lifts, { 2: { open: true } });
  assert.equal(conflicts.length, 2);
});

test("two answers about the same lift or run are a contradiction, not a part", () => {
  const { file, conflicts } = words(
    [
      ["lift", "Alpha", "Open"],
      ["lift", "Bravo", "Open"],
      ["lift", "Bravo", "Closed"],
      ["trail", "Ridge", "Open"],
      ["trail", "Ridge", "Closed"],
    ],
    pack(
      [
        ["1", "Alpha"],
        ["2", "Bravo"],
      ],
      [["10", "Ridge"]],
    ),
  );
  assert.equal(file.today.states, undefined);
  assert.deepEqual(file.today.lifts, { 1: { open: true } });
  assert.deepEqual(file.today.unreportedTrails, ["10"]);
  assert.deepEqual(conflicts, ["Bravo", "Ridge"]);
});

// Neither resort publishes a number of open runs that could show that "Groomed" means open.
test("Revelstoke: Groomed in the place of a status does not open a run", () => {
  const band = (rows) =>
    `<table class="lifts-runs__table">${rows
      .map(
        ([name, status, text]) =>
          `<tr><td class="run-name">${name}</td><td><span class="run-status run-status--${status}"><span class="status-text">${text}</span></span></td></tr>`,
      )
      .join("")}</table>`;
  const { file, unknown } = read(
    "revelstoke",
    `<p class="lifts-runs__timestamp">2026-12-30</p>` +
      band([
        ["Greenhorn", "groomed", "Groomed"],
        ["Hot Sauce", "open", "Open"],
        ["Pole Drop", "standby", "Marginal"],
        ["Snow Rodeo", "open", "Open"],
      ]) +
      band([["Snow Rodeo", "closed", "Closed"]]),
    pack(
      [],
      [
        ["1", "Greenhorn"],
        ["2", "Hot Sauce"],
        ["3", "Pole Drop"],
        ["4", "Snow Rodeo"],
      ],
    ),
  );
  assert.deepEqual(file.today.closedTrails, []);
  assert.deepEqual(file.today.unreportedTrails, ["1", "3", "4"]);
  assert.deepEqual(file.today.groomedTrails, ["1"]);
  // The two elevation bands of this run disagree.
  assert.deepEqual(file.today.states, { 4: "partial" });
  assert.deepEqual(unknown, [
    ["Groomed", 1],
    ["Marginal", 1],
  ]);
});

test("Mt. Ashland: Groomed in the place of a status does not open a run", () => {
  const { file, trails, unknown } = read(
    "mount-ashland",
    `<strong>Updated December 30, 2026 at 7 AM</strong>
    <table><tr><td>Run</td><td>Difficulty</td><td>Status</td></tr>
    <tr><td>Sonnet</td><td></td><td>Groomed</td></tr>
    <tr><td>Aisle One</td><td></td><td>Open</td></tr></table>`,
    pack(
      [],
      [
        ["1", "Sonnet"],
        ["2", "Aisle One"],
      ],
    ),
  );
  assert.deepEqual(file.today.unreportedTrails, ["1"]);
  assert.equal(file.today.states, undefined);
  assert.equal(trails.open, 1);
  assert.deepEqual(unknown, [["Groomed", 1]]);
});
