// Reports of ski areas in Idaho. See sources.mjs for the fields.
import { word } from "./platforms.mjs";
import { reportDate } from "./dates.mjs";
import { onPage, plainText, readSnow, tidy } from "./read.mjs";

/** Whether snow with its own date is at least as new as the report. */
const isAsNew = (snow, report) => {
  const day = (stamp) => stamp && reportDate(stamp, new Date())?.date;
  return !!day(snow) && day(snow) >= day(report);
};

/** Bogus Basin keeps its lifts, each with its runs, as data for its own scripts. */
const bogusLifts = (text) =>
  onPage(text, (page) =>
    JSON.parse(
      page
        .querySelector("x-filterable-lift-trail-status[data-data]")
        .getAttribute("data-data"),
    ),
  ).lifts;

/** The days on which Tamarack updated its lifts, its runs and its snow. */
const tamarackDays = (text) =>
  onPage(text, (page) => {
    // "2026/12/30 10:22", with the year in front
    const day = (selector) => {
      const lists = [...page.querySelectorAll(selector)],
        stamp = (list) => {
          let part = list;
          while (part && !part.matches(".sr-report__updated"))
            part = part.previousElementSibling ?? part.parentElement;
          return part?.textContent.match(/(20\d\d)\/(\d\d)\/(\d\d)/);
        };
      return lists.map(stamp)[0]?.slice(1).join("-");
    };
    return {
      lifts: day(".sr-table--lifts"),
      runs: day("#sr-panel-downhill"),
      snow: page.querySelector(".sr-summary__updated")?.textContent,
    };
  });
/** The older day of the two lists that hold a status. */
const tamarackDay = (text) => {
  const { lifts, runs } = tamarackDays(text);
  return lifts && runs && (lifts < runs ? lifts : runs);
};

/** Runs that the report splits, and that the map and the trail map keep whole. */
const SILVER_SECTIONS = {
  "East Tamarack": "Tamarack",
  "West Tamarack": "Tamarack",
  "Upper Centennial": "Centennial",
  "Middle Centennial": "Centennial",
  "Upper Gold": "Gold",
  "Upper Quicksilver": "Quicksilver",
  "Upper Ridge": "The Ridge",
  "Upper Steep & Deep": "Steep & Deep",
  "Upper Terrible Edith": "Terrible Edith",
};

export const idaho = [
  {
    slug: "bogus-basin",
    name: "Bogus Basin",
    url: "https://bogusbasin.org/your-mountain/trails-grooming/",
    also: { snow: "https://bogusbasin.org/your-mountain/conditions-webcams/" },
    updated: /Current Conditions\s*(\w+day, \w+ \d+)/,
    read: (text) =>
      bogusLifts(text).flatMap((lift) => [
        // Two headings, for parks and uphill routes, stand among the lifts.
        ...(lift.openingStatus === "UNDEF"
          ? []
          : [
              {
                kind: "lift",
                name: lift.title,
                open: word(lift.openingStatus),
              },
            ]),
        ...lift.trails
          .filter((run) => run.trailType !== "SKI_TOURING")
          .map((run) => ({
            kind: "trail",
            name: run.title,
            ...(run.trailType === "SNOWPARK" && { park: true }),
            open: word(run.openingStatus),
            // "H48" was groomed the day before.
            groomed: /^(?:MORNING|EVENING)_GROOMED$/.test(run.groomingStatus),
          })),
      ]),
    snow: (text, { snow }) =>
      snow &&
      isAsNew(
        plainText(snow).match(/Season Total.*?Last update:\s*(\w+ \d+)/i)?.[1],
        plainText(text).match(/Current Conditions\s*(\w+day, \w+ \d+)/)?.[1],
      )
        ? readSnow(snow, { snow: { base: "Base Depth", fresh: "24H" } })
        : null,
    aliases: {
      // The park beside the Explorer Carpet
      "Explorer Terrain Park": "Explorer Park",
      // Spelling
      "Emery’s Bowls": "Nugget Bowls / Emory's Bowls",
      "Ida Belle": "Ida Bell",
    },
  },
  {
    slug: "tamarack",
    name: "Tamarack Resort",
    url: "https://tamarackidaho.com/the-mountain/snow-report",
    updated: tamarackDay,
    read: (text) =>
      onPage(text, (page) =>
        [
          // The second table of this kind holds the uphill route.
          [
            "lift",
            [...page.querySelectorAll(".sr-table--lifts")]
              .slice(0, 1)
              .flatMap((table) => [...table.querySelectorAll("tr")]),
          ],
          ["trail", [...page.querySelectorAll("#sr-panel-downhill tr")]],
          ["park", [...page.querySelectorAll("#sr-panel-parks tr")]],
        ].flatMap(([list, rows]) =>
          rows.flatMap((row) => {
            const name =
                row.querySelector(".sr-trail__name") ??
                row.querySelector('th[scope="row"]'),
              said = (label) =>
                tidy(
                  row.querySelector(`td[data-label="${label}"]`)?.textContent ??
                    "",
                );
            if (!name) return [];
            return {
              kind: list === "lift" ? "lift" : "trail",
              name: tidy(name.textContent),
              ...(list === "park" && { park: true }),
              open: word(said("Status")),
              ...(list === "lift" && { hours: said("Operating Hours") }),
              ...(list !== "lift" && {
                groomed: said("Condition") === "Groomed",
              }),
            };
          }),
        ),
      ),
    aliases: {
      "Waltz (Easy Way Down)": "Waltz",
      // The map has a blue and a green part under one name, so both must agree.
      "Wildwood Way Blue": "Wildwood Way",
      "Wildwood Way Green": "Wildwood Way",
    },
    snow: (text) => {
      return isAsNew(tamarackDays(text).snow, tamarackDay(text))
        ? readSnow(text, {
            snow: {
              base: "Summit Base Depth",
              fresh: "24 HRS Summit",
              before: true,
            },
          })
        : null;
    },
  },
  {
    slug: "silver-mountain",
    name: "Silver Mountain Resort",
    url: "https://silvermt.com/snow-report/trail-status/",
    also: { snow: "https://silvermt.com/snow-report/" },
    updated: /Last updated (\w+ \d+)/,
    groups: [
      {
        kind: "lift",
        rows: ".status-list__head",
        name: ".status-list__name",
        open: '.status-badge[data-status="open"]',
        closed: '.status-badge[data-status="closed"]',
      },
      {
        kind: "trail",
        rows: ".status-list__row",
        name: ".status-list__row-name",
        open: '.status-badge[data-status="open"]',
        closed: '.status-badge[data-status="closed"]',
        groomed: ".groomed-tag",
        park: /terrain park$/i,
      },
    ],
    snow: (text, { snow }) =>
      // The only date on that page is the one of the note about the day.
      snow &&
      isAsNew(
        plainText(snow).match(/Special Notes.*?(\d+\/\d+\/\d+)/)?.[1],
        plainText(text).match(/Last updated (\w+ \d+)/)?.[1],
      )
        ? readSnow(
            // "45 in." The point would end the measure.
            plainText(snow).replace(/\bin\./g, "in"),
            {
              snow: {
                base: "Summit Snow Depth",
                fresh: "Last 24 Hours",
                before: true,
              },
            },
          )
        : null,
    aliases: {
      // The only conveyor of the report and of the map, beside Easy Street.
      "Prospector Adventure": "Moving Carpet",
      ...SILVER_SECTIONS,
      "Wardner Traverse": "Wardner Peak Traverse",
      // Spelling
      "Clam Jumper": "Claim Jumper",
    },
  },
];
