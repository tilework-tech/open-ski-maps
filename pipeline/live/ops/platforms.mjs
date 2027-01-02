// Report systems that several resorts share. Each one is a part of a source, or
// a function that makes one. See sources.mjs for the fields.
import { between, closingTime } from "./hours.mjs";
import {
  attribute,
  centimetres,
  excerpt,
  onPage,
  picture,
  plainText,
  snowfall,
  suffix,
} from "./read.mjs";
import { statusOf, told } from "./status.mjs";

/** Cell of a table row, counted from one. */
export const cell = (n) => `td:nth-child(${n})`;
export const table = (rows, kind, name, status, more) => ({
  kind,
  rows,
  name: cell(name),
  status: cell(status),
  ...more,
});

/** The value that a script of the page assigns to a variable, or undefined. */
function assigned(html, variable) {
  const start = html.search(
    new RegExp(variable.replaceAll(".", "\\.") + "\\s*=\\s*\\{"),
  );
  if (start < 0) return undefined;
  const from = html.indexOf("{", start);
  let depth = 0,
    quoted = false;
  for (let i = from; i < html.length; i++) {
    const c = html[i];
    if (quoted) {
      if (c === "\\") i++;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === "{") depth++;
    else if (c === "}" && !--depth) return JSON.parse(html.slice(from, i + 1));
  }
  return undefined;
}

/** The status of a Vail lift, in the order of the numbers that its page lists. */
const VAIL_LIFT = ["closed", "open", "on hold", "scheduled", "unknown"];
/**
 * The websites of Vail Resorts. Each page holds the data for its own scripts.
 * `area` picks one of the mountains that share a website, and `clean` cuts names.
 */
export function vail(
  slug,
  name,
  site,
  { area, clean, report, snow, ...more } = {},
) {
  const folder = `https://www.${site}/the-mountain/mountain-conditions/`;
  const inches = (measure) =>
    centimetres(measure?.Inches?.split("-")[0] ?? null, "in");
  return {
    slug,
    provider: "vail-resorts",
    name,
    url: folder + (report ?? "lift-and-terrain-status.aspx"),
    also: { snow: folder + (snow ?? "snow-and-weather-report.aspx") },
    read(html) {
      const feed = assigned(html, "FR.TerrainStatusFeed");
      if (!feed) return [];
      const here = (place) => !area || place === area,
        named = ({ Name }) => (clean ? Name.replace(clean, "") : Name);
      return [
        ...feed.Lifts.filter((lift) => here(lift.Mountain)).map((lift) => ({
          kind: "lift",
          name: named(lift),
          ...told(VAIL_LIFT[lift.Status] ?? `Status ${lift.Status}`),
          ...(Number.isFinite(lift.WaitTimeInMinutes) && {
            wait: lift.WaitTimeInMinutes,
          }),
          ...between(lift.OpenTime, lift.CloseTime),
        })),
        ...feed.GroomingAreas.filter((part) => here(part.Name))
          .flatMap((part) => part.Trails)
          .map((trail) => ({
            kind: "trail",
            name: named(trail),
            ...(trail.Difficulty === 5 && { park: true }),
            ...told(trail.IsOpen),
            groomed: !!trail.IsGroomed,
          })),
      ];
    },
    snow(_, extra) {
      const data = extra.snow && assigned(extra.snow, "FR.snowReportData");
      return data
        ? snowfall({
            base: inches(data.BaseDepth),
            fresh: inches(data.TwentyFourHourSnowfall),
          })
        : null;
    },
    ...more,
  };
}

/** The hours of a Boyne lift. A comment about other times makes them unsure. */
function boyneHours({ openTime, closeTime, comment }) {
  const found = between(openTime, closeTime),
    // Neither field has a weekday, so any date will do.
    [stated, other] = [found?.hours, comment].map((text) =>
      closingTime(text, "2026-01-01"),
    );
  return /\d|noon|clos/i.test(comment ?? "") && other !== stated
    ? undefined
    : found;
}

/**
 * The resorts of Boyne. Their report pages load this file without a key. Areas
 * and places called Nordic hold cross-country tracks, which the maps leave out.
 * `area` selects one area and its base station. `without` excludes whole areas,
 * including their other stations (for example, Alpental Top).
 */
export function boyne(
  slug,
  name,
  site,
  code,
  { area, without = [], ...more } = {},
) {
  const inches = (measure) =>
      centimetres(measure?.inches?.split("-")[0] ?? null, "in"),
    alpine = ({ name = "" }) =>
      !/^nordic\b/i.test(name) &&
      (!area || name === area) &&
      !without.some((prefix) => name.startsWith(prefix));
  return {
    slug,
    provider: "boyne-resorts",
    name,
    url: `https://www.${site}/api/reportpal?resortName=${code}&useReportPal=true`,
    page: `https://www.${site}/mountain-report`,
    updated: /"updated":"([^"]+)"/,
    read: (text) =>
      JSON.parse(text)
        .facilities.areas.area.filter(alpine)
        .flatMap((area) => [
          ...(area.lifts?.lift ?? []).map((lift) => ({
            kind: "lift",
            name: lift.name,
            ...told(lift.status),
            ...boyneHours(lift),
          })),
          ...[
            ...(area.freestyleTerrain?.parks?.park ?? []),
            ...(area.freestyleTerrain?.pipes?.pipe ?? []),
          ].map((park) => ({
            kind: "trail",
            name: park.name,
            park: true,
            ...told(park.status),
            groomed: !!park.groomed,
            counts: { jumps: park.jumpsOpen, jibs: park.jibsOpen },
          })),
          ...(area.trails?.trail ?? []).map((trail) => ({
            kind: "trail",
            name: trail.name,
            ...told(trail.status),
            groomed: !!trail.groomed,
          })),
        ]),
    snow(text) {
      const places = (
          JSON.parse(text).currentConditions?.resortLocations?.location ?? []
        ).filter(alpine),
        // A base of zero means that nobody has measured it there.
        place =
          places.find(
            (p) => inches(p.baseMin ?? p.base) || inches(p.baseMax),
          ) ?? places[0];
      if (!place) return null;
      return snowfall({
        base: inches(place.baseMin ?? place.base),
        max: inches(place.baseMax),
        fresh: inches(place.snow24Hours),
      });
    },
    acres(text) {
      // The acres of the whole resort say nothing about a part of it.
      if (area || without.length) return {};
      const { areaOpen, totalTrailArea } =
        JSON.parse(text).currentConditions.resortwide ?? {};
      return { open: areaOpen?.acres, total: totalTrailArea?.acres };
    },
    notes: (text) =>
      (JSON.parse(text).comments?.comment ?? [])
        // The others can be a placeholder, or be left over from another season.
        .filter(({ name }) => name === "Comment")
        .map(({ text }) => excerpt(plainText(text ?? ""))),
    ...more,
  };
}

/** The badges of a row, without those with the color of its difficulty. */
const mountainCapitalBadge = suffix(
  "m-status-",
  '[class*="m-status-"]:not([class*="blue"]):not([class*="green"]):not([class*="black"])',
);
/**
 * The status on the websites of Mountain Capital Partners, from a class. A row that
 * shows none can still name one, but that alone opens nothing.
 */
export const mountainCapital = (row) => {
  const shown = mountainCapitalBadge(row);
  if (shown) return shown;
  const own = suffix("m-lift-status-")(row) || suffix("m-terrain-status-")(row);
  return own === "open" ? "" : own;
};

/** Rows of a Markdown table, by the names of its columns. */
function markdown(text) {
  const [head, , ...rows] = text
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .map((line) =>
      line
        .split("|")
        .slice(1, -1)
        .map((part) => part.trim()),
    );
  return rows.map((row) =>
    Object.fromEntries(head.map((name, i) => [name, row[i]])),
  );
}
/**
 * Tables that a resort's report page offers "for AI agents crawling this page".
 * `parks` is the sector that holds the terrain parks. `exclude` tells
 * which rows are no downhill runs, such as bike trails. `spell` writes out the
 * short forms in a name.
 */
export function forAgents(
  slug,
  provider,
  name,
  site,
  { parks, exclude, spell = (name) => name, ...more } = {},
) {
  const api = `https://api.${site}/api/v1/dor/agent-friendly/`;
  const rows = (text, kind) =>
    markdown(text ?? "")
      .filter((row) => !exclude?.(row))
      .map((row) => ({
        kind,
        name: spell(row.Name),
        ...(parks && row.Sector === parks && { park: true }),
        // An open run whose note starts with "Closed" has no clear status.
        ...told(
          /^\W*closed\b/i.test(row["Additional Notes"]) &&
            statusOf(row.Status) === "open"
            ? "open, closed"
            : row.Status,
        ),
        ...(kind === "trail"
          ? { groomed: /^groomed/.test(row["Groom Status"]) }
          : row.Hours && { hours: row.Hours }),
      }));
  return {
    slug,
    provider,
    name,
    url: api + "trails",
    also: { lifts: api + "lifts", snow: api + "snow-reports" },
    page: `https://www.${site}/the-mountain/mountain-report/`,
    invited: true,
    read: (text, extra) => [
      ...rows(text, "trail"),
      ...rows(extra.lifts, "lift"),
    ],
    snow: { page: "snow", base: "Base Depth", fresh: "24 Hour Total" },
    ...more,
  };
}

/**
 * The four mountains of Aspen Skiing Company. Their pages load one file each for
 * the snow, the lifts and the runs, without a key. Only the snow report has a
 * date, so an old one stops the other two. `folder` is the mountain's part of the
 * website and `mountain` its name in the files.
 */
export function aspen(slug, name, folder, mountain, more) {
  const site = "https://www.aspensnowmass.com",
    file = (report) =>
      `${site}/AspenSnowmass/${report}/Feed?mountain=${mountain}`,
    inches = (measure) => centimetres(measure?.inches ?? null, "in");
  return {
    slug,
    provider: "aspen-skiing-company",
    name,
    url: file("SnowReport"),
    also: { lifts: file("LiftStatus"), trails: file("GroomingReport") },
    page: `${site}/four-mountains/${folder}/snow-and-grooming-report`,
    updated: (text) => JSON.parse(text).lastUpdated,
    read: (_, { lifts, trails }) => [
      ...(lifts ? JSON.parse(lifts).liftStatuses : []).map((lift) => ({
        kind: "lift",
        name: lift.liftName,
        ...told(lift.status),
        hours: lift.hoursOfOperation,
      })),
      ...(trails ? JSON.parse(trails).areas : [])
        .filter((area) => area.name !== "Uphill Routes")
        .flatMap((area) => area.trails)
        .map((trail) => ({
          kind: "trail",
          name: trail.name,
          ...(trail.difficulty === "terrain-park" && { park: true }),
          // `isOpen` says whether gated terrain has opened this season.
          ...told(trail.isDayOpen),
          groomed: trail.isGroomed,
        })),
    ],
    snow(text) {
      const { snowBase, snow24Hours } = JSON.parse(text);
      return snowfall({ base: inches(snowBase), fresh: inches(snow24Hours) });
    },
    acres: (text) => JSON.parse(text).acres ?? {},
    notes: (text) => [plainText(JSON.parse(text).today ?? "")],
    ...more,
  };
}

/**
 * The dashboard of Killington and Pico. Its only date belongs to the snow report,
 * which can stay unchanged for days while lifts and trails change.
 */
export const dashboard = {
  groups: [
    {
      kind: "lift",
      rows: ".lift-row",
      name: ".lift-name",
      status: attribute("[data-lift-status]", "data-lift-status"),
      hours: ".lift-hours",
    },
    {
      kind: "trail",
      rows: '.trail-row[data-type="alpine_trail"]',
      name: ".trail-name",
      status: attribute("[data-trail-status]", "data-trail-status"),
      groomed: '[data-filter-values*="trail-feature::groomed"]',
    },
    {
      kind: "trail",
      park: true,
      rows: '.trail-row[data-type="terrain_park_trail"]',
      name: ".trail-name",
      status: attribute("[data-trail-status]", "data-trail-status"),
    },
  ],
  snow: { fresh: "24 Hour", updated: /Updated (\w+ \d+, 20\d\d)/ },
};

/** A report widget with one icon for the status and one for grooming. */
export const widget = {
  updated: /Updated:?\s*(.{0,40})/,
  groups: ["lift", "trail"].map((kind) => ({
    kind,
    rows: `.SnowReport-section--${kind}s .SnowReport-feature`,
    name: ".SnowReport-feature-title",
    status: ".SnowReport-item-status:not(:has(.pti-groomed))",
    groomed: kind === "trail" ? ".pti-groomed" : undefined,
    hours: kind === "lift" ? ".time-lift" : undefined,
  })),
  snow: { base: "Base Depth", fresh: "(?:Past|Last) 24 Hours" },
  acres: "Open Acres|Acreage Open",
  notes: ".SnowReport-section--written, .SnowReport-section.written",
};

export const pgri = {
  groups: [
    {
      kind: "lift",
      name: '[data-title="Lift Name"]',
      hours: '[data-title="Hours of Operation"]',
    },
    {
      kind: "trail",
      name: '[data-title="Run Name"]',
      groomed: /(?<!un)groomed/i,
    },
  ].map((group) => ({
    ...group,
    rows: "tr",
    // The icon beside a closed run is a tick too, so only the class counts.
    status: suffix("", 'td[data-title="Status"]'),
  })),
  snow: { base: "Current Base", fresh: "Last 24 hrs\\." },
};

export const slopeAccess = {
  groups: ["slope", "trail"].map((name) => ({
    kind: name === "slope" ? "lift" : "trail",
    rows: `.${name}-access-name`,
    name: "strong",
    open: '.status-icon[src*="green-check"]',
    closed: '.status-icon[src*="red-x"]',
    mark: picture(".status-icon"),
    clean: /:$/,
  })),
  snow: { base: "Base Lo", max: "Base Hi", fresh: "Snow Last 24 Hours" },
};
