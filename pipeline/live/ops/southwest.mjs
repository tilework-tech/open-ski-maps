// Resorts in New Mexico and Arizona. sources.mjs describes the fields.
import { between } from "./hours.mjs";
import { word } from "./platforms.mjs";
import { centimetres, onPage, readStatus, snowfall, tidy } from "./read.mjs";

const inches = ({ base, fresh }) =>
  snowfall({ base: centimetres(base, "in"), fresh: centimetres(fresh, "in") });

const sameName = (name) => name.replaceAll("’", "'").toLowerCase();
/**
 * Joins the sections of runs that the map draws whole. A run has a status only
 * when all its sections in the report share one, and is groomed only when all are.
 * `sections` lists the names in the report by the name on the map.
 */
function joinSections(rows, sections) {
  const whole = new Map(
    Object.entries(sections).flatMap(([name, parts]) =>
      parts.map((part) => [sameName(part), name]),
    ),
  );
  const nameOf = (row) =>
    row.kind === "trail" ? whole.get(sameName(row.name)) : undefined;
  return [
    ...rows.filter((row) => !nameOf(row)),
    ...Object.keys(sections).flatMap((name) => {
      const parts = rows.filter((row) => nameOf(row) === name);
      if (!parts.length) return [];
      const [{ open }] = parts;
      return {
        kind: "trail",
        name,
        open: parts.every((row) => row.open === open) ? open : null,
        groomed: parts.every((row) => row.groomed),
      };
    }),
  ];
}

/** The mountain areas in the data that the page of Taos streams to its own scripts. */
function taosAreas(html) {
  const data = [
    ...html.matchAll(/self\.__next_f\.push\((\[1,"(?:[^"\\]|\\.)*"\])\)/g),
  ]
    .map(([, call]) => JSON.parse(call)[1])
    .join("");
  const props = data
    .split("\n")
    .map((line) => line.replace(/^[\da-f]+:/, ""))
    .find((line) => line.startsWith("[") && line.includes('"areas":[{'));
  if (!props) throw new Error("No mountain areas on the page of Taos");
  return JSON.parse(props)[3].areas;
}

/** One row for each lift or trail in a list of the Ski Santa Fe website. */
const santaFeRows = (json, kind, closed) =>
  JSON.parse(json).docs.map((row) => ({
    kind,
    name: row.name,
    open: closed ? false : word(row.status),
    ...between(row.openTime, row.closeTime),
    ...(row.difficulty === "Terrain Park" && { park: true }),
  }));

const resorts = [
  {
    slug: "taos-ski-valley",
    sections: { Castor: ["Castor", "Upper Castor"] },
    aliases: {
      Winkelreid: "Winkelried",
      Hildalgo: "Hidalgo",
      "Werner Chute": "Werner",
      "Fifth Chute Zdarsky": "Zdarsky",
    },
    name: "Taos Ski Valley",
    url: "https://www.skitaos.com/weather",
    read: (text) =>
      taosAreas(text).flatMap(({ slopes = [], lifts = [] }) => [
        ...lifts.map(({ name, status }) => ({
          kind: "lift",
          name,
          open: word(status),
        })),
        ...slopes.map(({ name, open, difficulty, conditions }) => ({
          kind: "trail",
          name,
          open,
          groomed: /^grooming-(morning|night)$/.test(conditions),
          ...(/^terrain-park/.test(difficulty) && { park: true }),
        })),
      ]),
    snow: { base: "Base Depth", fresh: "24 Hours" },
  },
  {
    slug: "angel-fire",
    aliases: {
      "Lift #1": "Dream Catcher (Lift #1)",
      "Lift #3": "Liberation Park (#3)",
      "Arriba's Pitch": "Arriba Pitch",
      "Jasper's": "Jasper",
    },
    name: "Angel Fire Resort",
    url: "https://www.angelfireresort.com/trail-and-lift-status/",
    groups: [
      {
        kind: "lift",
        rows: ".lift-report tr",
        name: "td",
        open: ".status-open",
        closed: ".status-closed",
        hours: (row) =>
          row.textContent
            .match(/closes at [\d:]+ [ap]m/i)?.[0]
            .replace(/closes at/i, "until"),
      },
      {
        kind: "trail",
        rows: ".trail-report tr",
        name: "td",
        open: ".status-open",
        closed: ".status-closed",
        groomed: /(?<!not )\bgroomed$/i,
      },
    ],
    snow: { base: "Base Depth", fresh: "24 Hours" },
  },
  {
    slug: "ski-santa-fe",
    sections: { Sunnyside: ["Sunnyside", "Lower Sunnyside"] },
    name: "Ski Santa Fe",
    url: "https://www.skisantafe.com/api/lifts?limit=100",
    page: "https://www.skisantafe.com/conditions/lift-trail-report",
    also: {
      trails: "https://www.skisantafe.com/api/trails?limit=200",
      conditions: "https://www.skisantafe.com/api/conditions",
    },
    // The lists keep "Groomed Today" for weeks, so grooming is left out.
    read(text, { trails, conditions }) {
      const { mountainStatus } = conditions ? JSON.parse(conditions) : {};
      const closed = /\bclosed\b/i.test(mountainStatus);
      if (!closed && word(mountainStatus) !== true)
        throw new Error("Ski Santa Fe did not say if it is open");
      return [
        ...santaFeRows(text, "lift", closed),
        ...(trails ? santaFeRows(trails, "trail", closed) : []),
      ];
    },
    snow(text, { conditions }) {
      const { baseDepth, snow24h } =
        JSON.parse(conditions).weather?.snowReport ?? {};
      return inches({ base: baseDepth, fresh: snow24h });
    },
  },
  {
    slug: "ski-apache",
    sections: {
      "Sierra Blanca": ["Sierra Blanca Trail", "Lower Sierra Blanca Trail"],
      Snowpark: ["Snow Park", "Lower Snow Park"],
    },
    aliases: {
      Gondola: "Apache Arrow Gondola",
      "Capitan Light": "Capitan Lite",
      "Chair #8 Lift Line": "Elk Liftline",
    },
    name: "Ski Apache",
    url: "https://www.skiapache.com/mountain-info/lift-trail-status/",
    updated: (text) =>
      onPage(
        text,
        (page) =>
          page
            .querySelector(".sa-updated")
            ?.textContent.match(/Updated (.+)/)?.[1],
      ),
    read: (text) =>
      onPage(text, (page) => {
        // Trail names start with their rating, for people who cannot see its icon.
        for (const rating of page.querySelectorAll("td svg")) rating.remove();
        return [...page.querySelectorAll(".sa-booking__table")].flatMap(
          (table) => {
            const [, kind] =
              table
                .querySelector("caption")
                ?.textContent.match(/current (lift|trail) status/i) ?? [];
            if (!kind) return [];
            return [...table.querySelectorAll("tbody tr")].map((row) => {
              const [name, status] = [...row.querySelectorAll("td")].map((td) =>
                tidy(td.textContent),
              );
              return { kind: kind.toLowerCase(), name, open: word(status) };
            });
          },
        );
      }),
    snow: { base: "Base Depth", fresh: String.raw`New Snow \(24 hrs\)` },
  },
  {
    slug: "arizona-snowbowl",
    sections: {
      Casino: ["Casino", "Upper Casino"],
      Northstar: ["Northstar", "Lower Northstar"],
      "Santa Fe": ["Santa Fe", "Lower Santa Fe"],
      "White Lightning": ["White Lightning", "Upper White Lightning"],
    },
    aliases: { "Boo Boo Catwalk": "Boo Boo", "Rt 66": "Route 66" },
    name: "Arizona Snowbowl",
    url: "https://www.snowbowl.ski/the-mountain/weather-conditions-webcams/",
    groups: [
      {
        kind: "lift",
        rows: 'li[class*="m-lift-status-"]',
        name: "h3",
        open: ".m-status-open",
        closed: ".m-status-closed",
        hours: ".has-m-h-small-font-size:not(.m-status)",
      },
      {
        kind: "trail",
        rows: "li.m-filter-target.m-filter-status",
        name: "h4",
        open: ".m-status-open",
        closed: ".m-status-closed",
        groomed: ".m-filter-value-groomed",
      },
      {
        kind: "trail",
        park: true,
        rows: 'li[class*="m-terrain-status-"]',
        name: "h3",
        open: ".m-status-open",
        closed: ".m-status-closed",
      },
    ],
    snow: { base: "Base Depth", fresh: "24 Hr", before: true },
  },
  {
    slug: "sunrise-park",
    sections: {
      Quakie: ["Quakie (Glade)", "Lower Quakie"],
      "Lupe's Rainbow": ["Lupe's Rainbow", "Lower Lupe's Rainbow"],
    },
    aliases: {
      Fairway: "Fairview",
      "Lower Spruce Ridge": "Spruceridge",
      // The map has only the lower half of this run under its name.
      "Spruce Ridge": null,
    },
    name: "Sunrise Park Resort",
    url: "https://sunrise.ski/winter/snow-report/",
    updated: /Updated:\s*(\w+ \d{1,2}(?:st|nd|rd|th)?, 20\d\d)/i,
    groups: [
      {
        kind: "lift",
        rows: ".liftsrow",
        name: "h4",
        open: 'img[src*="/open_check."]',
        closed: 'img[src*="/closed_x."]',
      },
      {
        kind: "trail",
        rows: ".trailsrow",
        name: "h4",
        open: 'img[src*="/open_check."]',
        closed: 'img[src*="/closed_x."]',
        groomed: 'img[src*="/snow_groomer."]',
      },
    ],
    snow: {
      base: "Base Depth",
      fresh: "24 hour snowfall",
      before: true,
    },
  },
];

export const southwest = resorts.map(({ sections, ...source }) =>
  sections
    ? {
        ...source,
        read: (text, extra) =>
          joinSections(readStatus(text, source, extra), sections),
      }
    : source,
);
