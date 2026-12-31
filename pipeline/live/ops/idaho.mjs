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

/** Lost Trail sets each label and its value as two headings in a row. */
const headings = (text) =>
  onPage(text, (page) =>
    [...page.querySelectorAll(".elementor-heading-title")].map((e) =>
      tidy(e.textContent),
    ),
  );
/** Its report gives only a count, so a status is known when all or none are open. */
const counted = (all, label, listed) => {
  const [, open, total] =
    all[all.indexOf(label) + 1]?.match(/^(\d+)\s*\/\s*(\d+)$/) ?? [];
  // A smaller total leaves out something that is listed.
  if (!+total || +total < listed) return null;
  return +open === +total ? true : +open === 0 ? false : null;
};
const LOST_TRAIL_DAY = /Snow Report for (\w+ \d+, 20\d\d)/;
/**
 * Whether the page says that the ski area runs on the day of its report. It
 * closes on some weekdays, and the count of the day before may stay.
 */
const runsThatDay = (text) => {
  const words = plainText(text),
    day = new Date(words.match(LOST_TRAIL_DAY)?.[1] + " UTC"),
    [, from, to] =
      words.match(/Open every day (\w+ \d+) through (\w+ \d+)/i) ?? [];
  if (
    /Open Thursday\s*[—–-]\s*Sunday/i.test(words) &&
    [0, 4, 5, 6].includes(day.getUTCDay())
  )
    return true;
  if (!to) return false;
  const year = day.getUTCFullYear(),
    at = (date, y) => Date.parse(`${date}, ${y} UTC`);
  // The holidays cross the end of the year.
  return [year - 1, year].some((y) => {
    const start = at(from, y),
      end = at(to, y) < start ? at(to, y + 1) : at(to, y);
    return start <= +day && +day <= end;
  });
};
/**
 * The runs that its trail map names and OpenStreetMap has. Terrain that skiers
 * enter only through a gate, such as the White House, and the chutes beside it
 * are left out.
 */
const LOST_TRAIL_RUNS = [
  "Area 51",
  "B-2",
  "Bear Claw",
  "Bobcat",
  "Bobs Run",
  "Boomer",
  "Bunny Hill",
  "Candy Stick",
  "Chicken Out",
  "Dog Leg",
  "Drifter",
  "Elk Basin",
  "Elk Point Trail",
  "Far Out",
  "Femur Ridge",
  "Gun Smoke",
  "Hideout",
  "Ice Tea",
  "Lewis and Clark",
  "Lightning",
  "Lower Oreo",
  "Lynx",
  "Main Street",
  "Meadow Run",
  "Meadow Trail",
  "Moose Creek",
  "Moose Creek Glades",
  "North Bowl",
  "North Face",
  "Odyssey",
  "Oreo",
  "Outlaw",
  "Powder Bowl",
  "Raven",
  "Ripper",
  "Sacajawea",
  "Sacjac Trees",
  "Salmon",
  "Side Street",
  "Slide",
  "Sneaker",
  "South Face",
  "Southern Comfort",
  "Speedway",
  "Super G",
  "Thunder",
  "Two Dot",
  "Wapiti",
];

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
  {
    slug: "lost-trail",
    name: "Lost Trail Ski Area",
    url: "https://losttrail.com/snow-report/",
    updated: LOST_TRAIL_DAY,
    // The count may stay on the page.
    oldest: 0,
    read: (text) => {
      if (!runsThatDay(text)) return [];
      const all = headings(text),
        chairs = all.filter((name) => /^Chair \d$/.test(name)),
        lifts = counted(all, "Number of Lifts Open", chairs.length),
        trails = counted(all, "Trails Open", LOST_TRAIL_RUNS.length);
      return [
        ...chairs.map((name) => ({ kind: "lift", name, open: lifts })),
        ...LOST_TRAIL_RUNS.map((name) => ({
          kind: "trail",
          name,
          open: trails,
        })),
      ];
    },
    aliases: {
      // The resort's trail map gives these lifts both a name and a number.
      "Chair 3": "Huckleberry Lift",
      "Chair 4": "Saddle Mountain Lift Chair 4",
    },
    snow: {
      base: "Snow Depth - Bottom",
      max: "Snow Depth - Top",
      fresh: "New Snow, 24 hours",
    },
  },
];
