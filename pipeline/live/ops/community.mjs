// Small community hills of British Columbia, whose pages are written by hand.
import {
  centimetres,
  onPage,
  plainText,
  readSnow,
  snowfall,
  tidy,
  verdict,
  wording,
} from "./read.mjs";

/** The text of an element, one line for each line break. */
function linesOf(element) {
  for (const br of element.querySelectorAll("br")) br.replaceWith("\n");
  return element.textContent.split("\n").map(tidy).filter(Boolean);
}
const lift = (name, open) => ({ kind: "lift", name, open });
// Shorter plans than those that `wording` knows: "Open Sat/Sun", "Open weekends only".
const PLANNED =
  /\b(?:except|only|if|when|weekends?|weekdays?|mon|tues?|wed|thu(?:rs?)?|fri|sat|sun)\b/i;
const status = (text) => (PLANNED.test(text) ? null : wording(text));
/** A written day such as "December 29, 2026" as a number, or NaN. */
const dayOf = (text) => Date.parse((text ?? "") + " UTC");

/**
 * The day of a page of Baldy, as 2026-12-29. It has the day that somebody wrote and
 * the day of the last edit. The older one counts, because either can move alone.
 */
const baldyDay = (html) =>
  onPage(html, (page) => {
    const saved = page.querySelector(".updated")?.textContent.slice(0, 10),
      written = tidy(page.body.textContent).matchAll(
        /\b\w+day, (\w+ \d{1,2}, 20\d\d)/g,
      );
    const days = [saved, ...Array.from(written, ([, day]) => day)]
      .map(dayOf)
      .filter(Number.isFinite);
    return saved && new Date(Math.min(...days)).toISOString().slice(0, 10);
  });
/** Baldy lists its runs under the lift that serves them, with an icon for each fact. */
function baldyStatus(text, { home }) {
  const runs = onPage(text, (page) =>
    [...page.querySelectorAll("table")].flatMap((table) => {
      const [head, ...rows] = [...table.querySelectorAll("tr")].map((row) => [
        ...row.querySelectorAll("td, th"),
      ]);
      // The table of Nordic trails has no such column.
      if (tidy(head?.[3]?.textContent ?? "") !== "Groomed") return [];
      const shows = (cell, mark) => !!cell.querySelector(`[alt^="${mark}"]`);
      return rows.flatMap(([, label, open, groomed]) => {
        const name = tidy(label?.textContent ?? "");
        if (!name || !groomed) return [];
        return {
          kind: "trail",
          name,
          ...(name === "Terrain Park" && { park: true }),
          open: verdict(shows(open, "open"), shows(open, "closed")),
          groomed: shows(groomed, "open"),
        };
      });
    }),
  );
  if (!home || baldyDay(home) !== baldyDay(text)) return runs;
  // Only this headline of the home page says that the chairs run.
  const running = onPage(home, (page) =>
    [...page.querySelectorAll("h1, h2")].some((e) =>
      /^all chairs(?:, all runs)? open\W*$/i.test(tidy(e.textContent)),
    ),
  );
  return running
    ? [...runs, lift("Eagle Chair", true), lift("Sugarlump Chair", true)]
    : runs;
}

/** The runs that Murray Ridge means by "all runs". A park has its own line. */
const MURRAY_RUNS = [
  "Apollo",
  "Bunny Hill",
  "Cassiar",
  "Cinnabar",
  "Fort Navigation",
  "Haslinger",
  "Hat Lake",
  "Jae Rae",
  "K&D Trail",
  "Lodge",
  "Middle River",
  "Molstar",
  "Nancy Greene",
  "Newlands",
  "Northern Mountain",
  "Pinewood",
  "Shaw",
  "Stones Bay",
  "Stuart Lake",
  "Takla",
  "Timber Bay",
  "Tuck",
  "Willick",
];
/**
 * The latest report among the news of Murray Ridge, as its day and its lines.
 * There is none if it, or a newer post, speaks of a closure of the whole hill.
 */
const murrayReport = (text) =>
  onPage(text, (page) => {
    const CLOSURE = /\bclos(?:ed|ure|ing)\b/i;
    for (const title of page.querySelectorAll(".entry-title")) {
      const post =
        title.closest("article") ?? title.parentElement.parentElement;
      const lines = [...post.querySelectorAll(".entry-content p")].flatMap(
        linesOf,
      );
      if (CLOSURE.test(title.textContent)) return;
      // Colons come and go from one day to the next.
      const after = (label) =>
        lines
          .map((line) =>
            line.match(new RegExp(`^${label}\\s*:?\\s*(.*)$`, "i")),
          )
          .find(Boolean)?.[1] ?? "";
      if (
        lines.some((line) => /^(?:lifts|runs open|groomed runs)\b/i.test(line))
      )
        return {
          day: post.querySelector("time.published")?.getAttribute("datetime"),
          lifts: after("lifts open"),
          runs: after("runs open"),
          groomed: after("groomed runs"),
          fresh: after("new snow - last 24 hr"),
        };
      if (CLOSURE.test(lines.join(" "))) return;
    }
  });
function murrayStatus(text) {
  const report = murrayReport(text);
  if (!report) return [];
  const { lifts, runs, groomed } = report,
    both = /^both\W*$/i.test(lifts),
    all = /^all runs(?: are)? open\W*$/i.test(runs);
  const names = (list) => list.split(",").map(tidy).filter(Boolean);
  return [
    ...(both || /^t[ -]?bar\W*$/i.test(lifts) ? [lift("T-Bar", true)] : []),
    ...(both || /^rope tow\W*$/i.test(lifts) ? [lift("Rope Tow", true)] : []),
    ...(all ? MURRAY_RUNS : []).map((name) => ({
      kind: "trail",
      name,
      open: true,
    })),
    // "Outruns closed, Bunny Hill closed" stands under the heading of open runs.
    ...names(runs).flatMap((part) => {
      const name = part.match(/^(.+?) closed\W*$/i)?.[1];
      return name && !/\ball\b/i.test(name)
        ? [{ kind: "trail", name, open: false }]
        : [];
    }),
    ...names(groomed).map((name) => ({
      kind: "trail",
      name,
      open: null,
      groomed: true,
    })),
  ];
}

/** Mount Timothy sets each label and its value as two headings in a row. */
const headings = (text) =>
  onPage(text, (page) =>
    [...page.querySelectorAll(".elementor-heading-title")].map((e) =>
      tidy(e.textContent),
    ),
  );
const timothyDay = (text) => {
  const all = headings(text);
  return all[all.findIndex((h) => /^last updated:?$/i.test(h)) + 1];
};

export const community = [
  {
    slug: "baldy-mountain-bc",
    name: "Baldy Mountain Resort",
    url: "https://baldyresort.com/baldy-weather-cams/",
    also: { home: "https://baldyresort.com/" },
    updated: baldyDay,
    read: baldyStatus,
    aliases: {
      "Terrain Park": "Cascade Terrain Park",
      Stemwinder: "Stemwinder Trail",
      "J.J. Shortcut": "J.J.'s Short Cut",
      "South Ridge": "South Ridge Trail",
      "The Wizard": "Wizard",
      "F.W. Prospector": "Fenwick-Wilson's Prospect",
      "Sugarlump Chair": "Sugarlump Chair (Alyce)",
    },
    snow: (text) => {
      // The three values stand in the row above their labels.
      const words = plainText(text.replace(/<\/t[dh]>/gi, " |$&"));
      const [, fresh, , base] =
        words.match(
          /(\d+)\s*cm\s*\|\s*(\d+)\s*cm\s*\|\s*(\d+)\s*cm\s*\|\s*24 Hour\s*\|\s*7 Days\s*\|\s*Base/i,
        ) ?? [];
      return base
        ? snowfall({
            base: centimetres(base, "cm"),
            fresh: centimetres(fresh, "cm"),
          })
        : null;
    },
  },
  {
    slug: "murray-ridge",
    name: "Murray Ridge Ski Area",
    url: "https://www.murrayridge.com/conditions",
    updated: (text) => murrayReport(text)?.day,
    read: murrayStatus,
    snow: (text) => {
      const depth = murrayReport(text)?.fresh?.match(/^(\d+) ?cm/i)?.[1];
      return depth ? snowfall({ fresh: centimetres(depth, "cm") }) : null;
    },
  },
  {
    slug: "mount-timothy",
    name: "Mount Timothy Recreation Resort",
    url: "https://skitimothy.com/the-mountain/lifts-runs/",
    also: { snow: "https://skitimothy.com/the-mountain/snow-report/" },
    updated: timothyDay,
    read: (text) => {
      const all = headings(text),
        list = all.slice(all.indexOf("Current Lift Status") + 1);
      return list.flatMap((name, i) =>
        /\b(?:chair|t-bar|carpet|platter)\b/i.test(name)
          ? [lift(name, status(list[i + 1] ?? ""))]
          : [],
      );
    },
    aliases: { "Timothy T-Bar": "T-Bar" },
    snow: (text, { snow }) => {
      // The two pages have their own dates. Older snow is not the snow of the list.
      return snow && dayOf(timothyDay(snow)) >= dayOf(timothyDay(text))
        ? readSnow(snow, {
            snow: { base: "Mid Mtn\\. Snow Base", fresh: "New Snow" },
          })
        : null;
    },
  },
  {
    slug: "purden-ski-village",
    name: "Purden Ski Village",
    url: "https://www.purden.com/snowreport.html",
    updated: (text) =>
      plainText(text).match(/REPORTS FOR:\s*(.{4,14}?\b20\d\d)/i)?.[1],
    read: (text) =>
      onPage(text, (page) =>
        [...page.querySelectorAll("tr")].flatMap((row) => {
          const [label, value] = row.querySelectorAll("td"),
            name = tidy(label?.textContent ?? "");
          if (!value || !/^\w+(?: creek)? chair$/i.test(name)) return [];
          // Under "CLOSED" stands the day of the next opening. Under "OPEN" a day is a plan.
          const words = linesOf(value);
          const open = /^closed\W*$/i.test(words[0] ?? "")
            ? false
            : status(words.join(" "));
          return [lift(name, open)];
        }),
      ),
    aliases: { "Baker Chair": "Baker Creek Lift" },
    snow: {
      base: "PACKED BASE(?:[\\s|]*estimate)?",
      fresh: "PAST 24 HOURS",
      unit: "cm",
    },
  },
];
