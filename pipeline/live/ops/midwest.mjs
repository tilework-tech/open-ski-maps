// Resorts of Minnesota, Wisconsin and South Dakota with a report of their own.
import { onPage, tidy, verdict, wording } from "./read.mjs";

/** The words of an element without those of its parts that match `cut`. */
function textWithout(element, cut) {
  const copy = element.cloneNode(true);
  for (const part of copy.querySelectorAll(cut)) part.remove();
  return tidy(copy.textContent);
}

/**
 * Lutsen Mountains and Granite Peak share a system. An icon names the status:
 * Open, Closed, Projected or On Hold. Lutsen has a row for each lift. Granite
 * Peak puts the lift in the heading of its runs, and lists some runs twice.
 */
const sisters = (slug, name, site, more) => ({
  slug,
  name,
  url: `https://www.${site}/mountain-info/mountain-report`,
  also: { snow: `https://www.${site}/mountain-info/snow-weather` },
  read: (text) =>
    onPage(text, (page) =>
      [
        ...page.querySelectorAll(
          ".node--type-lift, .lift-title, .node--type-trail",
        ),
      ].map((row) => {
        const isRun = row.matches(".node--type-trail"),
          level = row.querySelector(".level")?.getAttribute("title"),
          status = row.querySelector(".status .f-icon")?.getAttribute("title");
        return {
          kind: isRun ? "trail" : "lift",
          name: textWithout(
            row.querySelector(".title") ?? row,
            ".level, .status, .t-micetype",
          ),
          ...(level === "Terrain Park" && { park: true }),
          open: wording(status ?? ""),
          ...(!isRun && {
            hours: row
              .querySelector(".t-micetype")
              ?.textContent.replace(/[()]/g, ""),
          }),
          ...(isRun && { groomed: !!row.querySelector(".icon-groomed") }),
        };
      }),
    ),
  snow: { page: "snow", base: "Base", fresh: "24 Hours" },
  ...more,
});

export const midwest = [
  sisters("lutsen-mountains", "Lutsen Mountains", "lutsen.com", {
    aliases: {
      "Chris' Couloir": "Chris's Couloir",
      "Dipsy Doodle": "Dipsey Doodle",
      // OpenStreetMap lacks this tow, and the second one is cross-country.
      "Timberjack Tow": null,
      "Ullr (Nordic)": null,
    },
  }),
  sisters("granite-peak", "Granite Peak Ski Area", "skigranitepeak.com", {
    aliases: {
      "Comet 6-Pack": "Comet",
      "Frosty Carpet": "Frosty-the-Snowman",
      "Carmie’s Couloir": "Carnie's Couloir",
      "Mamma Mie": "Mama Mie",
      "Wedge Wood": "Wedge Woods",
    },
  }),
  {
    slug: "terry-peak",
    name: "Terry Peak Ski Area",
    url: "https://terrypeak.com/trails-lifts",
    also: { snow: "https://terrypeak.com/snow-report" },
    updated: /Updated: \d+:\d+ [AP]M (\w+, \w+ \d+)/,
    groups: ["lift", "trail"].map((kind, i) => ({
      kind,
      rows: `.dor-status-display__section:nth-of-type(${i + 2}) .dor-status-display__item`,
      name: ".dor-status-display__name",
      open: ".dor-status-display__badge--open",
      closed: ".dor-status-display__badge--closed",
      groomed: kind === "trail" ? '[title="Groomed"]' : undefined,
    })),
    snow: { page: "snow", base: "Base Depth", fresh: "New Snow \\(24H\\)" },
    aliases: {
      "Mini Moon": "Minni Moon",
    },
  },
  {
    slug: "welch-village",
    name: "Welch Village",
    url: "https://www.welchvillage.com/snow-report/",
    // The day of the list of runs. The words above it have a day of their own.
    updated: /Updated (\w{3}, \w+ \d+)/,
    read: (text) =>
      onPage(text, (page) =>
        [...page.querySelectorAll(".status")].flatMap((status) => {
          const [name, note] = status.previousElementSibling?.children ?? [];
          if (!name) return [];
          const words = [
            status.parentElement.firstElementChild.getAttribute("title"),
            note?.textContent,
          ];
          return {
            kind: "trail",
            name: tidy(name.textContent),
            ...(words.some((word) => /^terrain park/i.test(word ?? "")) && {
              park: true,
            }),
            open: verdict(status.matches(".open"), status.matches(".closed")),
          };
        }),
      ),
    snow: { base: "Base" },
    aliases: {
      // The resort says that its park has a rope tow. The mapped one ends there.
      "Terrain Park": "Heidi's Hollow",
      // A run beside the lift of this name, which the map leaves unnamed.
      "Magic Carpet": null,
    },
  },
];
