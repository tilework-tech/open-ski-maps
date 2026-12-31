import assert from "node:assert/strict";
import { test } from "node:test";
import { convert } from "../pipeline/live/ops/refresh.mjs";
import { sources } from "../pipeline/live/ops/sources.mjs";

// A Wednesday, at ten in the morning in Denver.
const WEDNESDAY = "2026-12-30T17:00:00Z";

/**
 * What a report says about lifts, by name: "closed", the closing time of an open
 * lift, or null for an open lift without one. Every name in `expected` is on the map.
 */
function check(source, text, expected, { extra = {}, now = WEDNESDAY } = {}) {
  const lifts = Object.keys(expected).map((name, i) => ({
    id: String(i + 1),
    name,
  }));
  const { file } = convert(
    { text, extra },
    source,
    { timeZone: "America/Denver", lifts, trails: [] },
    new Date(now),
  );
  const found = Object.fromEntries(
    lifts.map(({ id, name }) => {
      const { open, closes = null } = file.today.lifts[id] ?? {};
      if (!open) assert.equal(closes, null, name + " is not open");
      return [name, open ? closes : open === false ? "closed" : "unreported"];
    }),
  );
  assert.deepEqual(found, expected);
}
const resort = (slug) => sources.find((s) => s.slug === slug);

// The words of a report

const table = {
  name: "Example Mountain",
  url: "https://example.com/report",
  groups: [
    {
      kind: "lift",
      rows: "tr",
      name: "td:nth-child(1)",
      status: "td:nth-child(2)",
      hours: "td:nth-child(3)",
    },
  ],
};
const row = (name, status, hours) =>
  `<tr><td>${name}</td><td>${status}</td><td>${hours}</td></tr>`;
const says = (hours, now) => {
  const { file } = convert(
    { text: `<table>${row("Summit", "Open", hours)}</table>`, extra: {} },
    table,
    {
      timeZone: "America/Denver",
      lifts: [{ id: "1", name: "Summit" }],
      trails: [],
    },
    new Date(now ?? WEDNESDAY),
  );
  const { open, closes } = file.today.lifts[1];
  assert.equal(open, true, hours);
  return closes;
};

test("a closing time is read from hours in the ways that resorts write them", () => {
  for (const [hours, closes] of [
    ["9:00 AM - 4:00 PM", "16:00"],
    ["8:30am – 3:45pm", "15:45"],
    ["9am&nbsp;- 4pm", "16:00"],
    ["9a-4p", "16:00"],
    ["9:00 a.m. - 4:00 p.m. ", "16:00"],
    ["9:30 AM — 3:15 PM", "15:15"],
    ["9:30am to 4:00pm", "16:00"],
    ["Hours: 9am-3:30pm", "15:30"],
    ["Daily: 9:00 am – 4:00 pm", "16:00"],
    ["9:00am - 4:00pm daily", "16:00"],
    ["8:30 AM - Noon", "12:00"],
    ["10 AM - 12 PM", "12:00"],
    ["08:30 - 15:45", "15:45"],
    ["8 h 30 à 16 h", "16:00"],
    ["9h - 15h45", "15:45"],
  ])
    assert.equal(says(hours), closes, hours);
});

test("a lift that runs at night closes at night, also after midnight", () => {
  for (const [hours, closes] of [
    ["9:00 AM - 10:00 PM", "22:00"],
    ["3 PM - Midnight", "00:00"],
    ["9:00 AM - 12:00 AM", "00:00"],
    ["15:00 - 01:00", "01:00"],
    // The day and the night follow each other, so the lift closes once.
    ["9:00am - 4:00pm, 4:00pm - 8:30pm", "20:30"],
  ])
    assert.equal(says(hours), closes, hours);
});

test("hours by weekday give the closing time of the day at the resort", () => {
  const saturday = "2027-01-02T17:00:00Z";
  for (const [hours, midweek, weekend] of [
    ["9a-4p M–F / 8:30a–3:30p S, Su", "16:00", "15:30"],
    ["9a-4p M, W, F / 8:30a–3p S, Su", "16:00", "15:00"],
    [
      "7:45am - 10:00pm Sun - Thurs | 7:45am - 11:00pm Fri & Sat",
      "22:00",
      "23:00",
    ],
    [
      "Monday, Tuesday, Wednesday, Thursday, Friday: 8:30 am – 4:00 pm Saturday, Sunday: 8:00 am – 5:00 pm",
      "16:00",
      "17:00",
    ],
    [
      "10:00 AM - 5 PM Monday - Thursday 9:50AM-6PM Friday-Sunday",
      "17:00",
      "18:00",
    ],
    // Lifts without hours for the day say nothing about it.
    ["Saturday, Sunday: 9:00 am – 4:00 pm", undefined, "16:00"],
    ["9a-4p T, Th / 8:30a–4p S, Su", undefined, "16:00"],
    [
      "Lundi au vendredi : 8:30 - 16:00 Samedi et dimanche : Fermé",
      "16:00",
      undefined,
    ],
  ]) {
    assert.equal(says(hours), midweek, hours + " on a Wednesday");
    assert.equal(says(hours, saturday), weekend, hours + " on a Saturday");
  }
  // In the evening in Denver it is Thursday in universal time already.
  assert.equal(
    says("Wed: 9am - 8pm, Thu: 9am - 4pm", "2026-12-31T01:30:00Z"),
    "20:00",
  );
});

test("hours that are unclear, missing or not for sure give no closing time", () => {
  for (const hours of [
    "",
    "N/A",
    "--",
    "-",
    "9:00 AM -",
    "Closed",
    "Select Days Only",
    "Ski & Ride School Only",
    "Weather permitting",
    // Afternoon or morning?
    "9:00 - 4:00",
    "8 - 12",
    // Mistakes in a report
    "9:00 AM - 3:30 AM",
    "9:00 AM - 9:00 AM",
    "25:00 - 26:00",
    "9:00 AM - 4:75 PM",
    "00:00 - 00:00",
    // Conditions, seasons and nights that may not be today
    "8:30 AM - 10 PM for winter",
    "9:00am - 4:00pm daily, 4:00pm - 8:30pm for night skiing",
    "December 18th - January 2nd: 9:15am - 8:00pm | Closed 4 PM Dec 24 & 31",
    "10am-4pm during April operations",
    "9am-4pm, Fri 9am-9pm",
    // Two answers for the same hours
    "9:00am - 4:00pm, 9:00am - 8:00pm",
    "9am - 4pm, 3pm - 9pm",
    "Daily 9am-4pm, Wed 9am-9pm",
    // It closes twice.
    "9am - 12pm, 1pm - 4pm",
    "Mon - Thurs, 3:00pm - 8:00pm.  Fri - Sun & Holidays, 12:00pm - 8:00pm",
  ])
    assert.equal(says(hours), undefined, hours);
});

test("later hours of a season do not hide a closing time that stays the same", () => {
  assert.equal(
    says("9:30am to 4:00pm <br> 9:00am to 4:00pm, starting February 1"),
    "16:00",
  );
  assert.equal(
    says("9:30am to 4:00pm <br> 9:00am to 4:30pm, starting February 1"),
    undefined,
  );
  assert.equal(says("9:00am to 4:00pm, starting February 1"), undefined);
});

test("only an open lift has a closing time, and rows that disagree have none", () => {
  const rows = [
    row("Summit", "Open", "9am - 4pm"),
    row("Valley", "Closed", "9am - 4pm"),
    row("Ridge", "On Hold", "9am - 4pm"),
    row("Twin", "Open", "9am - 4pm"),
    row("Twin", "Open", "9am - 3pm"),
    row("Quiet", "Open", ""),
  ];
  check(table, `<table>${rows.join("")}</table>`, {
    Summit: "16:00",
    Valley: "closed",
    Ridge: "unreported",
    Twin: null,
    Quiet: null,
  });
});

// Shared report systems, in the shape of their own pages

test("Vail Resorts gives closing times in its lift feed", () => {
  const lift = (Name, Status, OpenTime, CloseTime) => ({
    Name,
    Status,
    OpenTime,
    CloseTime,
  });
  const feed = {
    GroomingAreas: [],
    Lifts: [
      lift("Skyline Express", 1, "10:00", "14:30"),
      lift("Village Gondola", 1, "08:00", "23:00"),
      lift("Silver Lode", 1, null, "16:00"),
      lift("Beginner Carpet", 1, null, null),
      lift("Blue Sky", 0, "09:00", "14:15"),
      lift("Orient", 3, "09:00", "14:15"),
    ],
  };
  check(
    resort("stowe"),
    `<script>FR.TerrainStatusFeed = ${JSON.stringify(feed)};</script>`,
    {
      "Skyline Express": "14:30",
      "Village Gondola": "23:00",
      "Silver Lode": "16:00",
      "Beginner Carpet": null,
      "Blue Sky": "closed",
      Orient: "unreported",
    },
  );
});

test("Boyne's closing time counts unless the comment beside it names another", () => {
  const lift = (name, status, openTime, closeTime, comment = "") => ({
    name,
    status,
    openTime,
    closeTime,
    comment,
  });
  const report = {
    updated: "2026-12-30T15:00:00Z",
    currentConditions: {},
    facilities: {
      areas: {
        area: [
          {
            name: "Main",
            lifts: {
              lift: [
                lift("Barker", "Open", "08:00", "15:30", "8AM-3:30PM"),
                lift("Chondola", "Open", "08:00", "18:00"),
                lift("Tote Road", "Open", null, "15:50", null),
                lift("White Cap", "Open", "08:00", "16:00", "8AM-3:30PM "),
                lift(
                  "Triple 60",
                  "Open",
                  "09:00",
                  "16:00",
                  "DAY OPERATIONS ONLY",
                ),
                lift("Pine", "Open", null, null, null),
                ...[
                  "9a-3p",
                  "Closes at noon",
                  "Closing at 2:30 today",
                  "Closes 14:30",
                ].map((comment, i) =>
                  lift("Changed " + (i + 1), "Open", "09:00", "16:00", comment),
                ),
                lift("Aurora", "Closed", "09:00", "15:45"),
              ],
            },
          },
        ],
      },
    },
  };
  check(resort("sunday-river"), JSON.stringify(report), {
    Barker: "15:30",
    Chondola: "18:00",
    "Tote Road": "15:50",
    "White Cap": null,
    "Triple 60": "16:00",
    Pine: null,
    "Changed 1": null,
    "Changed 2": null,
    "Changed 3": null,
    "Changed 4": null,
    Aurora: "closed",
  });
});

const days = "Sunday Monday Tuesday Wednesday Thursday Friday Saturday".split(
  " ",
);
test("Mountain Powder gives hours for each weekday and for the night", () => {
  const lift = (Name, StatusEnglish, hours, NightHours = "--") => ({
    Name,
    StatusEnglish,
    NightHours,
    Hours: Object.fromEntries(
      days.map((day) => {
        const [Open = "", Close = ""] = (hours[day] ?? hours.other ?? "").split(
          "-",
        );
        return [day, { Open, Close }];
      }),
    ),
  });
  const report = {
    LastUpdate: "2026-12-30",
    MountainAreas: [
      {
        Trails: [],
        Lifts: [
          lift("Bluebell", "open", { other: "8:30 AM-4:00 PM" }),
          lift("Chair Two", "open", {
            other: "8:30 AM-4:00 PM",
            Wednesday: "8:30 AM-8:30 PM",
          }),
          lift("Rope Tow", "open", { other: "9:00 AM-4:00 PM", Wednesday: "" }),
          lift("Half", "open", { other: "8:30 AM-" }),
          lift("Resting", "open", { other: "Closed-Closed" }),
          lift(
            "Night",
            "open",
            { other: "9:00 AM-4:00 PM" },
            "4:00 PM-9:00 PM",
          ),
          lift(
            "Perhaps",
            "open",
            { other: "9:00 AM-4:00 PM" },
            "Select nights",
          ),
          lift("Mayflower", "closed", { other: "9:15 AM-3:00 PM" }),
          lift("Sterling", "wind_closure", { other: "9:15 AM-3:00 PM" }),
        ],
      },
    ],
    SnowReport: {
      LastUpdate: "2026-12-30",
      BaseArea: {},
      SnowBaseRangeCM: "",
    },
  };
  check(resort("deer-valley"), JSON.stringify(report), {
    Bluebell: "16:00",
    "Chair Two": "20:30",
    "Rope Tow": null,
    Half: null,
    Resting: null,
    Night: "21:00",
    Perhaps: null,
    Mayflower: "closed",
    Sterling: "unreported",
  });
});

test("the tables that resorts offer to programs hold hours", () => {
  const head = `| Name | Sector | Status | Type | Vertical Rise (ft) | Hours | Additional Notes |
|---|---|---|---|---|---|---|`;
  const lifts = `${head}
| Corona | Corona | open | quad | N/A | 9a-4p M–F / 8:30a–3p S, Su | N/A |
| Caribou | Little Hawk | open | double | N/A | 9a-4p T, Th / 8:30a–4p S, Su | N/A |
| Sundance | Little Hawk | closed | double | N/A | 9a-4p M–F / 8:30a–4p S, Su | N/A |`;
  check(
    resort("eldora"),
    "",
    { Corona: "16:00", Caribou: null, Sundance: "closed" },
    { extra: { lifts } },
  );
});

const widgetLift = (name, status, hours) =>
  `<article class="SnowReport-Lift SnowReport-feature"><h3 class="SnowReport-feature-title">${name}</h3>${hours ? `<div class="time-lift">${hours}</div>` : ""}<div class="SnowReport-feature-icons"><span class="SnowReport-item-type"><span class="SnowReport-sr-label">Quad</span></span><span class="SnowReport-item-status"><i class="pti pti-${status.toLowerCase()}"></i><span class="SnowReport-sr-label">${status}</span></span></div></article>`;
const pgriLift = (name, status, hours) =>
  `<tr><td data-title="Lift Name">${name}</td><td data-title="Occupancy">4</td><td data-title="Status" class="${status}">${status}</td><td data-title="Hours of Operation"><span>${hours}</span></td></tr>`;
const dashboardLift = (name, status, hours) =>
  `<div class="lift-row" data-lift-status="${status}"><div class="lift-name">${name}</div>${hours ? `<span class="lift-hours">${hours}</span>` : ""}</div>`;
const capitalLift = (name, status, hours) =>
  `<li class="m-lift-status-${status.toLowerCase()}"><h3>${name}</h3><div><div class="has-m-h-small-font-size">Hours: ${hours}</div></div><div><div class="has-m-h-small-font-size m-status m-status-${status.toLowerCase()}">${status}</div></div></li>`;
const reportLift = (name, status, hours) =>
  `<tr><td> ${name} </td><td><span class="sr-only">Detachable Chairlift</span></td><td><span class="sr-only">Lift ${status}</span></td><td>${hours}</td></tr>`;
const listLift = (name, status, hours) =>
  `<div class="node--type-lift"><div class="title"> ${name} <div class="hours"> ${hours} </div></div><div class="icon-status"><span> ${status} </span></div></div>`;

// Each entry has an open lift, an open lift without hours or with unclear ones, and a closed lift.
for (const [slug, text, expected, extra] of [
  [
    "bolton-valley",
    `<p>Updated: December 30, 2026</p><section class="SnowReport-section--lifts">${widgetLift("Mid Mountain", "Open", "9:00am&nbsp;- 10:00pm")}${widgetLift("Snowflake", "Open")}${widgetLift("Timberline", "Closed", "9:30am&nbsp;- 3:45pm")}</section>`,
    { "Mid Mountain": "22:00", Snowflake: null, Timberline: "closed" },
  ],
  [
    "wisp",
    `<p>Updated December 30, 2026</p><table>${pgriLift("Chair 2", "open", "9:00 AM – 9:00 PM")}${pgriLift("Chair 3", "open", "Closed")}${pgriLift("Chair 4", "closed", "9:00 AM – 9:00 PM")}</table>`,
    { "Chair 2": "21:00", "Chair 3": null, "Chair 4": "closed" },
  ],
  [
    "killington",
    `<p>Updated December 30, 2026</p>${dashboardLift("Snowshed Double", "open", "9am – 2pm")}${dashboardLift("Canyon Quad", "open")}${dashboardLift("Bear Mountain Quad", "closed", "8am – 4pm")}`,
    {
      "Snowshed Double": "14:00",
      "Canyon Quad": null,
      "Bear Mountain Quad": "closed",
    },
  ],
  [
    "purgatory",
    `<ul>${capitalLift("Hermosa Park Express #3", "Open", "9am-3:30pm")}${capitalLift("Legends Express #8", "Open", "Weekends")}${capitalLift("Dasher", "Closed", "9am-4pm")}</ul>`,
    {
      "Hermosa Park Express #3": "15:30",
      "Legends Express #8": null,
      Dasher: "closed",
    },
  ],
  [
    "snowbasin",
    `<table class="mc-lifts__table">${reportLift("DeMoisy Express", "Open", "9:00 AM – 3:30 PM")}${reportLift("Porcupine", "Open", "")}${reportLift("Becker", "Closed", "9:00 AM – 4:00 PM")}</table><p>Last Updated: December 30</p>`,
    { "DeMoisy Express": "15:30", Porcupine: null, Becker: "closed" },
  ],
  [
    "banff-sunshine",
    `${listLift("Gondola", "Open", "8:00am-5:30pm")}${listLift("Standish Express Quad", "Open", "")}${listLift("Strawberry Express", "Closed", "9:30am-4:30pm")}`,
    {
      "Sunshine Village Gondola": "17:30",
      "Standish Express Quad": null,
      "Strawberry Express": "closed",
    },
  ],
])
  test(slug + " gives closing times beside its open lifts", () =>
    check(resort(slug), text, expected, { extra }),
  );

// Reports of one resort

const cells = (...parts) =>
  `<tr>${parts.map((part) => `<td>${part}</td>`).join("")}</tr>`;
for (const [slug, text, expected, extra] of [
  [
    "timberline-lodge",
    `<table><thead><tr><th>Lifts</th></tr></thead><tbody>${cells("Pucci", "Open", "Quad Express", "9:00am - 8:00pm ")}${cells("Jeff Flood", "Closed", "Quad Express", "9:00am - 3:30pm")}</tbody></table>`,
    { Pucci: "20:00", "Jeff Flood": "closed" },
  ],
  [
    "telluride",
    `<p>Last Updated: December 30, 2026</p><table id="tsr-report-app-lift-table"><tbody>${cells('<span class="tsr-report-app-icon-open"></span>', "Polar Queen Express", "Polar Queen", "9:00am - 3:30pm")}${cells('<span class="tsr-report-app-icon-closed"></span>', "Apex Lift", "Apex", "9:15am - 3:30pm")}</tbody></table>`,
    { "Polar Queen Express": "15:30", "Apex Lift": "closed" },
  ],
  [
    "panorama",
    `<p>Last published 8:05 am 30 December, 2026</p><table id="lifts-info">${cells("Discovery Quad", '<span class="label">Open</span>', "10 AM - 5 PM")}${cells("Village Gondola", '<span class="label">Open</span>', "8:30 AM - 10 PM for winter")}${cells("Red Carpet", '<span class="label">Closed</span>', "10 AM - 5 PM")}</table>`,
    {
      "Discovery Quad": "17:00",
      "Village Gondola": null,
      "Red Carpet": "closed",
    },
  ],
  [
    "smugglers-notch",
    [
      [
        "Village Lift",
        "Open",
        "Monday, Tuesday, Wednesday, Thursday, Friday: 8:30 am &#8211; 4:00 pm Saturday, Sunday: 8:00 am &#8211; 3:00 pm",
      ],
      ["Sterling Lift", "Closed", "Daily: 9:00 am &#8211; 4:00 pm"],
    ]
      .map(
        ([name, status, hours]) =>
          `<table><tr class="facility-report_item"><td><span class="facility-report_title">${name}</span><ul class="facility-report_schedule-collection"><li>${hours}</li></ul></td><td class="facility-report_status">${status}</td></tr></table>`,
      )
      .join(""),
    { "Village Lift": "16:00", "Sterling Lift": "closed" },
  ],
  [
    "powder-mountain",
    `<p>Mountain Report Wednesday, December 30 Updated 9:00 AM</p>${[
      ["Paradise Express", "Open", "9:00 AM — 3:30 PM"],
      ["Lightning Ridge", "Closed", "9:30 AM — 3:15 PM"],
    ]
      .map(
        ([name, status, hours]) =>
          `<button class="status_lift__a" aria-controls="lift-1"><span class="status_liftName__a">${name}</span><span class="status_hours__a">${hours}</span><span class="status_tag__a">${status}</span></button>`,
      )
      .join("")}`,
    { "Paradise Express": "15:30", "Lightning Ridge": "closed" },
  ],
  [
    "sun-peaks",
    ["open", "close"]
      .map(
        (icon, i) =>
          `<article class="node-type-lift"><span class="field--name-title">${["Crystal Chairlift", "Burfield Chairlift"][i]}</span><span class="notes">9:30am to 4:00pm <br /> 9:00am to 4:00pm, starting February 1</span><span class="icon-${icon}"></span></article>`,
      )
      .join(""),
    { "Crystal Chairlift": "16:00", "Burfield Chairlift": "closed" },
  ],
  [
    "manning-park",
    `<ul id="lifts">${[
      ["Bear Chair", "open"],
      ["Blue Chair", "closed"],
    ]
      .map(
        ([name, status]) =>
          `<li data-status="${status}"><span class="mtn-list__name">${name}</span><span class="mtn-note" data-note="hours"><span>9:30 AM – 4:00 PM</span></span></li>`,
      )
      .join("")}</ul>`,
    { "Bear Chair": "16:00", "Blue Chair": "closed" },
  ],
  [
    "bretton-woods",
    `<ul>${[
      ["Learning Center Quad (LCQ)", "open", "8 AM - 4 PM"],
      ["Telegraph T-Bar", "closed", ""],
    ]
      .map(
        ([name, status, hours]) =>
          `<li class="trail-reports__table-item" data-status="${status}"><div class="trail-reports__table-item--name">${name}</div><div class="trail-reports__table-item--hours">${hours}</div></li>`,
      )
      .join("")}</ul>`,
    { "Learning Center Quad": "16:00", "Telegraph T-Bar": "closed" },
  ],
  [
    "cranmore",
    `<div id="1" class="row"><div class="col">Skimobile Express</div><div class="col"><span class="status">open</span></div><div class="col"> 8:30am - 4:00pm </div></div><div id="2" class="row"><div class="col">Lookout Triple</div><div class="col"><span class="status">closed</span></div></div>`,
    { "Skimobile Express": "16:00", "Lookout Triple": "closed" },
  ],
  [
    "mont-orford",
    `<p>30 décembre 2026</p><ol><li class="item domain"><h3>Mont Giroux</h3><ol>${[
      ["Rapido", "Ouvert"],
      ["Alfred-Desrochers", "Fermé"],
    ]
      .map(
        ([name, status]) =>
          `<li class="item"><i class="status" data-tippy="${status}"></i><h4 class="title"><span class="name">${name}</span></h4><p class="hours"><span>08:30 - 15:45</span></p></li>`,
      )
      .join("")}</ol></li></ol>`,
    { "4-Triple Rapido": "15:45", "5-Quad Alfred D.": "closed" },
  ],
  [
    "greek-peak",
    `<p>Trails Updated: Wed, 12/30</p><table id="gp-lift-table"><tr data-lift-open="510" data-lift-close="1260"><td class="lift-col-name">Lift 3</td><td class="lift-col-day lift-open">8:30 AM</td><td class="lift-col-night lift-open">9:00 PM</td></tr><tr data-lift-open="" data-lift-close=""><td class="lift-col-name">Lift 1</td><td class="lift-col-day lift-open">Open</td><td class="lift-col-night lift-open">Open</td></tr><tr><td class="lift-col-name">Lift 4</td><td class="lift-col-day lift-closed">Closed</td><td class="lift-col-night lift-closed">Closed</td></tr></table>`,
    { "Lift 3": "21:00", "Lift 1": null, "Lift 4": "closed" },
  ],
  [
    "mount-abram",
    `${[
      ["Wayback Machine", "Open", "9am - 4pm | Wed - Sun"],
      ["Skyline Chair", "Open", "9am - 4pm | Thurs - Sun"],
      ["Maine T-Bar", "Closed", "Closed for the season"],
    ]
      .map(
        ([name, status, hours]) =>
          `<div class="g-cols"><div class="trail-title"><h4>${name}</h4></div><div><span class="w-post-elm-value">${status}</span></div><div><p>${hours}</p></div></div>`,
      )
      .join("")}`,
    { "Wayback Machine": "16:00", "Skyline Chair": null, "Maine T": "closed" },
  ],
  [
    "beech",
    `<table><tr><td>1 - Quad Chair<div class="scheduled-time">9:00AM - 10:00PM</div></td><td></td></tr><tr><td>7 - Quad Chair closed</td><td></td></tr></table>`,
    { "Lift 1": "22:00", "Lift 7": "closed" },
  ],
  [
    "homewood",
    `<a class="elementor-toggle-title">Ellis Chair | Chairlift | 9:00am – 4:00pm | Open | 9 / 26 runs</a><a class="elementor-toggle-title">Quail Chair | Chairlift | 9:00am – 4:00pm | Closed | 0 / 9 runs</a>`,
    { "Ellis Chair": "16:00", "Quail Chair": "closed" },
  ],
  [
    "big-white",
    `<p>Last Updated: <strong>December 30th, 2026</strong></p>${[
      ["Ridge Rocket Express Quad", "open", " - 9:15am - 4:00pm "],
      [
        "Lara’s Gondola (free access)",
        "open",
        " - 7:45am - 10:00pm Sun - Thurs | 7:45am - 11:00pm Fri &amp; Sat ",
      ],
      [
        "Bullet Express Quad",
        "open",
        " - December 18th - January 2nd: 9:15am - 8:00pm | Closed 4 PM Dec 24 &amp; 31 ",
      ],
      ["Falcon Double Chair", "closed", " - 9:45am - 3:15pm "],
    ]
      .map(
        ([name, status, hours]) =>
          `<div class="row panel"><div class="${status}_icon"> <strong>${name}</strong>${hours}<br/> <i>${status} </i> </div></div>`,
      )
      .join("")}`,
    {
      "Ridge Rocket Express Quad": "16:00",
      "Lara’s Gondola": "22:00",
      "Bullet Express Quad": null,
      "Falcon Double Chair": "closed",
    },
  ],
  [
    "hudson-bay-mountain",
    [
      ["Panorama T-Bar", "OPEN"],
      ["Skyline Chair Lift", "CLOSED"],
    ]
      .map(
        ([name, status]) =>
          `<div role="listitem"><h2>${name}</h2><h2>${status}</h2><p>Business as Usual</p><p>Regular Open/Close:</p><p>10:00am - 4:30pm</p><p>Last Updated: December 30, 2026</p></div>`,
      )
      .join(""),
    { "Panorama T-Bar": "16:30", "Skyline Chair Lift": "closed" },
  ],
  [
    "sugar-bowl",
    [
      ["Jerome Hill Express", "Open", ""],
      ["Christmas Tree Express", "Open", ' style="display:none"'],
      ["Summit Chair", "Closed", ""],
    ]
      .map(
        ([name, status, style]) =>
          `<div class="lift_status_top"><div class="fw_semi_bold">${name}</div><span data-update-id="lift_05_hours"${style}>9:00am - 4:00pm daily</span><span data-update-id="lift_05_status_text">${status}</span></div>`,
      )
      .join(""),
    // The page hides the hours of the second.
    {
      "Jerome Hill Express": "16:00",
      "Christmas Tree Express": null,
      "Summit Chair": "closed",
    },
  ],
  [
    "red-lodge-mountain",
    `<div id="sr-page-title"><span class="left">Wed, December 30, 2026</span></div>${[
      ["Triple Chair", "open", "OPEN<br>Hrs: 9:30am-3:30pm"],
      ["Miami Beach", "open", "CLOSED<br>Hrs: 9:30am-3:30pm"],
      ["Willow Creek", "closed", "OPEN<br>Hrs: 9:00am-4:00pm"],
    ]
      .map(
        ([name, status, schedule]) =>
          `<div class="chair-header"><div class="chair-status"><img alt="${status}"></div><span class="chair-schd">${schedule}</span><h2>${name}</h2></div>`,
      )
      .join("")}`,
    { "Triple Chair": "15:30", "Miami Beach": null, "Willow Creek": "closed" },
  ],
  [
    "sundance",
    `<p>Updated Dec 30 8:00 am</p><div id="lift-status"><table><tbody>${[
      [
        "Outlaw Express",
        "open",
        "Daily: 9:00am - 4:30pm, Mon/Wed/Fri/Sat: 4:30pm - 9:00pm",
      ],
      ["Stairway", "open", "Fri/Sat/Sun & Holidays: 9:00am - 4:00pm"],
      ["Wildwood", "closed", "Daily: 9:00am - 4:00pm"],
    ]
      .map(
        ([name, status, hours]) =>
          `<tr><td><span class="hdr-three">${name}</span></td><td><span class="status-indicator">${status}</span></td><td><span class="hdr-three">${hours}</span></td></tr>`,
      )
      .join("")}</tbody></table></div>`,
    { "Outlaw Express": "21:00", Stairway: null, Wildwood: "closed" },
  ],
  [
    "alta",
    `<script>window.Alta = ${JSON.stringify({
      liftStatus: {
        lifts: [
          ["Supreme", true, "15:30"],
          ["Sugarloaf", false, "16:00"],
        ].map(([name, open, closing_at]) => ({
          name,
          open,
          opening_at: "09:15",
          closing_at,
          updated_at: "2026-12-30 09:43:48",
          runs: [],
        })),
      },
      conditions: {},
    })};</script>`,
    { Supreme: "15:30", Sugarloaf: "closed" },
  ],
  [
    "grand-targhee",
    `<div class="lifts-trails">${[
      ["Shoshone", "Open"],
      ["Blackfoot", "Closed"],
    ]
      .map(
        ([name, status]) =>
          `<article class="node--type-lift season-winter"><div class="title"><button>${name}</button></div><div class="detail"><div class="field--name-field-hours"> 9:00am - 3:30pm </div></div><div class="status"> ${status} </div></article>`,
      )
      .join("")}</div>`,
    { Shoshone: "15:30", Blackfoot: "closed" },
  ],
  [
    "sasquatch",
    JSON.stringify({
      status_updated: "2026-12-30 08:00:00",
      lifts: [
        {
          lift_name: "Yeti Chair",
          lift_status: "open",
          open_time: "9:30 am",
          close_time: "4:00 pm",
        },
        {
          lift_name: "Sasquatch Chair",
          lift_status: "closed: 🔴 Closed",
          open_time: "9:30 am",
          close_time: "4:00 pm",
        },
      ],
    }),
    { "Yeti Cruiser Quad": "16:00", "Sasquatch Chair": "closed" },
  ],
  [
    "red-mountain",
    JSON.stringify({
      lifts: [
        ["Red Chair (2)", "OPEN", "15:30"],
        ["Silverlode Chair (quad)", "CLOSED", "15:30"],
        ["Magic Carpet", "OPEN", "20:00"],
      ].map(([name, status, close]) => ({
        name,
        status,
        updated_at: "2026-12-30T16:16:00Z",
        operatingHours: { open: "09:30", close },
        runs: [],
      })),
    }),
    {
      "Red Chair": "15:30",
      "Silverlode Chair": "closed",
      "Magic Carpet": "20:00",
    },
  ],
  [
    "silver-star",
    JSON.stringify({
      trail: [],
      lift: [
        ["Comet Express", "open", "9:00am - 4:00pm daily"],
        [
          "Silver Queen",
          "open",
          "9:00am - 4:30pm daily, 4:00pm - 8:30pm for night skiing",
        ],
        ["Attridge Chair", "closed", "9:00am - 4:00pm daily"],
      ].map(([name, status, hours]) => ({
        name,
        status,
        hours,
        season: "winter",
        updated: Date.parse(WEDNESDAY) / 1000,
        updated_at: Date.parse(WEDNESDAY) / 1000,
      })),
    }),
    // Nobody says which nights the second lift runs.
    {
      "Comet Express": "16:00",
      "Silver Queen": null,
      "Attridge Chair": "closed",
    },
  ],
  [
    "mt-hood-meadows",
    JSON.stringify({ data: [] }),
    {
      "Hood River Express": "16:00",
      "Vista Express": "20:00",
      Buttercup: null,
      "Heather Canyon": "closed",
    },
    {
      lifts: JSON.stringify({
        data: [
          {
            lifts: [
              ["Hood River Express", "OPEN", [["08:30", "16:00"]]],
              [
                "Vista Express",
                "OPEN",
                [
                  ["09:00", "16:00"],
                  ["16:00", "20:00"],
                ],
              ],
              ["Buttercup", "OPEN", []],
              ["Heather Canyon", "CLOSED", [["09:00", "15:30"]]],
            ].map(([name, openingStatus, times]) => ({
              name,
              openingStatus,
              openingTimesReal: times.map(([beginTime, endTime]) => ({
                beginTime,
                endTime,
              })),
            })),
          },
        ],
      }),
    },
  ],
  [
    "saddleback",
    JSON.stringify({
      data: {
        snow: { snowTotalDepth: {}, freshSnowFallDepth24H: {} },
        trailsByName: {},
        lifts: {
          a: {
            name: "Kennebago",
            openingStatus: "OPEN",
            operatingHours: { beginTime: "09:00", endTime: "15:50" },
          },
          b: { name: "Cupsuptic", openingStatus: "OPEN", operatingHours: null },
          c: {
            name: "Rangeley",
            openingStatus: "CLOSED",
            operatingHours: { beginTime: "09:00", endTime: "15:50" },
          },
        },
      },
    }),
    { Kennebago: "15:50", Cupsuptic: null, Rangeley: "closed" },
  ],
])
  test(slug + " gives closing times beside its open lifts", () =>
    check(resort(slug), text, expected, { extra }),
  );

test("Cannon gives a time for each weekday, and Bromley one with its date", () => {
  const at = (day, open, close) => ({
    open: open && `${day}T${open}:00-05:00`,
    close: close && `${day}T${close}:00-05:00`,
  });
  const week = (close, day = "2026-12-30") =>
    Array(7).fill(at(day, "08:30", close));
  const mixed = week("16:00");
  mixed[5] = at("2026-12-30", "08:30", "20:00");
  const page = (lifts) =>
    `<p>Last Updated: December 30, 2026</p><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(
      { props: { pageProps: { data: { trailsLiftsEntries: [{ lifts }] } } } },
    )}</script>`;
  check(
    resort("cannon"),
    page([
      {
        title: "Cannonball Quad Chair",
        liftStatus: "open",
        dailyHours: week("15:45"),
      },
      { title: "Peabody Express Quad", liftStatus: "open", dailyHours: mixed },
      { title: "Zoomer Triple", liftStatus: "open", dailyHours: week(null) },
      {
        title: "Tuckerbrook Quad",
        liftStatus: "closed",
        dailyHours: week("16:00"),
      },
    ]),
    {
      "Cannonball Quad Chair": "15:45",
      // Nothing says which of the seven is today.
      "Peabody Express Quad": null,
      "Zoomer Triple": null,
      "Tuckerbrook Quad": "closed",
    },
  );
  const lift = (name, fill, day, close) => ({
    row: `<div class="basis-full"><div class="flex"><svg><path fill="${fill}"></path></svg></div>${name}</div>`,
    data: {
      name,
      type: "quad",
      status: "open",
      scheduledOpen: `${day}T08:30:00-05:00`,
      scheduledClose: `${day}T${close}:00-05:00`,
    },
  });
  const all = [
    lift("Sun Mountain Express", "#6A9769", "2026-12-30", "16:00"),
    lift("Alpine Chairlift", "#6A9769", "2026-12-29", "16:00"),
    lift("Blue Ribbon Quad", "#A6002D", "2026-12-30", "16:00"),
  ];
  check(
    resort("bromley"),
    `${all.map((l) => l.row).join("")}<script type="application/json">{"report":{"lifts":${JSON.stringify(all.map((l) => l.data))}}}</script>`,
    {
      "Sun Mountain Express": "16:00",
      "Alpine Chairlift": null,
      "Blue Ribbon Quad": "closed",
    },
  );
});

test("hours in a shape that nobody expects cost nothing but the closing time", () => {
  const powder = (more) =>
    JSON.stringify({
      LastUpdate: "2026-12-30",
      MountainAreas: [
        {
          Trails: [],
          Lifts: [{ Name: "Alpha", StatusEnglish: "open", ...more }],
        },
      ],
      SnowReport: {
        LastUpdate: "2026-12-30",
        BaseArea: {},
        SnowBaseRangeCM: "",
      },
    });
  const day = { Open: "9:00 AM", Close: "4:00 PM" };
  for (const [more, closes] of [
    [{}, null],
    [{ Hours: null, NightHours: null }, null],
    [{ Hours: { Wednesday: null }, NightHours: 0 }, null],
    [{ Hours: { Wednesday: { Open: 9, Close: 16 } } }, null],
    [{ Hours: { Wednesday: day }, NightHours: null }, "16:00"],
    [{ Hours: { Wednesday: day, Friday: null } }, "16:00"],
  ])
    check(resort("deer-valley"), powder(more), { Alpha: closes });

  for (const dailyHours of [null, [null], [{ open: 9, close: 16 }], "daily"])
    check(
      resort("cannon"),
      `<p>Last Updated: December 30, 2026</p><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(
        {
          props: {
            pageProps: {
              data: {
                trailsLiftsEntries: [
                  {
                    lifts: [{ title: "Alpha", liftStatus: "open", dailyHours }],
                  },
                ],
              },
            },
          },
        },
      )}</script>`,
      { Alpha: null },
    );

  for (const openingTimesReal of [null, [null], "all day"])
    check(
      resort("mt-hood-meadows"),
      JSON.stringify({ data: [] }),
      { Alpha: null },
      {
        extra: {
          lifts: JSON.stringify({
            data: [
              {
                lifts: [
                  { name: "Alpha", openingStatus: "OPEN", openingTimesReal },
                ],
              },
            ],
          }),
        },
      },
    );

  const at = Date.parse(WEDNESDAY) / 1000;
  check(
    resort("silver-star"),
    JSON.stringify({
      trail: [],
      lift: [
        {
          name: "Alpha",
          status: "open",
          hours: { open: 9 },
          season: "winter",
          updated: at,
          updated_at: at,
        },
      ],
    }),
    { Alpha: null },
  );

  const bromley = (data) =>
    `<div class="basis-full"><div class="flex"><svg><path fill="#6A9769"></path></svg></div>Alpha [beginner]</div><script type="application/json">{"lifts":${data}}</script>`;
  const hours =
    '"scheduledOpen":"2026-12-30T08:30:00-05:00","scheduledClose":"2026-12-30T16:00:00-05:00"';
  for (const [data, closes] of [
    [`[{"name":"Alpha [beginner]","tags":["x"],${hours}}]`, "16:00"],
    [`[{"name":"Alpha [beginner]","scheduledClose":null}]`, null],
    ["[{", null],
  ])
    check(resort("bromley"), bromley(data), { "Alpha [beginner]": closes });
});

test("White Pass names the chairs that close early above its lift table", () => {
  const lifts = `<p><strong>Base area lifts:</strong> 8:45 am – 4:00 pm daily</p>
    <p><strong>Paradise Basin, High Camp, Basin Quad, and Couloir Express:</strong> Close promptly at 3:15 pm daily</p>
    <div class="content"><table>${cells("Great White Express", "OPEN")}${cells("Couloir Express", "OPEN")}${cells("Basin Quad", "CLOSED")}</table></div>`;
  check(
    resort("white-pass"),
    `<div id="snow-report"><p>Updated 12/30/2026 6:00 AM</p></div>`,
    {
      // Which lifts belong to the base area is not said.
      "Great White Express": null,
      "Couloir Express": "15:15",
      "Basin Quad": "closed",
    },
    { extra: { lifts } },
  );
});
