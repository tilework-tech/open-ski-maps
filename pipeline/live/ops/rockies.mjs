// Resorts of the Canadian Rockies populate the snow report from an iframe.
// Read its literal assignments as data, without running the site's scripts.
import {
  centimetres,
  onPage,
  plainText,
  snowfall,
  tidy,
  wording,
} from "./read.mjs";

function fields(text) {
  const assignments =
    /getElementById\('([\w-]+)'\)\.innerHTML\s*=\s*"([^"\r\n]*)"/g;
  return Object.fromEntries(
    Array.from(text.matchAll(assignments), ([, id, value]) => [
      id,
      value.trim(),
    ]),
  );
}

const day = (value) => value?.split("|")[0].trim();
const liftDate = (data) => day(data.snowReportTH_SnowreportLiftsSaveDate);

// Only these Fernie pairs describe two individually mapped runs.
const pairs = new Map([
  ["THE BEAR / BEAR RIDGE", ["Bear", "Bear Ridge"]],
  ["BOOMERANG / LINDA'S", ["Boomerang", "Linda's Run"]],
]);

/**
 * The runs of Nakiska's two list pages. A list names a run without a word about
 * it, and leaves out every other run. The list of open runs has no date, so it
 * counts only while a report of the same day as the lifts gives as many open runs.
 */
function lists(data, { runs, grooming }) {
  const date = Date.parse(liftDate(data) + " UTC"),
    isToday = (text) => Date.parse(day(text) + " UTC") === date;
  const names = (html) =>
    onPage(html, (page) =>
      [...page.querySelectorAll(".table-groom .run-name")].map((e) =>
        tidy(e.textContent),
      ),
    );
  const open = runs ? names(runs) : [];
  const isCurrent =
    isToday(data.snowReportTH_SnowreportTodaySaveDate) &&
    open.length === Number(data.snowReportRunsOpen);
  const stamp = grooming?.match(/>\s*(\p{L}+ \d+, 20\d\d) \|/u)?.[1];
  const listed = new Set(isCurrent ? open : []),
    groomed = new Set(stamp && isToday(stamp) ? names(grooming) : []);
  return [...new Set([...listed, ...groomed])].map((name) => ({
    kind: "trail",
    name,
    open: listed.has(name) || null,
    groomed: groomed.has(name),
  }));
}

function read(text, extra) {
  const data = fields(text),
    date = liftDate(data);
  const bowls = date && date === day(data.snowReportTH_SnowreportBowlsSaveDate);
  const grooming = data.GroomReportSaveDate?.match(/\d{4}-\d\d-\d\d/)?.[0];
  const sameDay =
    grooming && Date.parse(date + " UTC") === Date.parse(grooming);
  const rows = lists(data, extra),
    tables = [];
  for (const [key, value] of Object.entries(data)) {
    if (/^snowReport\w+Status$/.test(key) && !/Park|CrossCountry/.test(key)) {
      const [, name, status] =
        value.match(/^([^:<]+):\s*<span\b[^>]*>([^<]+)<\/span>/i) ?? [];
      if (name)
        rows.push({ kind: "lift", name: tidy(name), open: wording(status) });
    }
    if (bowls && value.includes("bowlTblStatus")) tables.push(value);
    if (
      bowls &&
      /^snowReport(?:SuperBowl|BowlOver|CrystalBowl|FeuzBowl|RudiBowl)$/.test(
        key,
      )
    ) {
      for (const line of value.split(/<br\s*\/?>/i)) {
        const [, name, status] =
          line.replace(/<[^>]*>/g, "").match(/^([^:]+):(.+)$/) ?? [];
        if (name)
          rows.push({ kind: "trail", name: tidy(name), open: wording(status) });
      }
    }
    if (sameDay && /-element/.test(key) && !key.startsWith("xcountry"))
      tables.push(value);
  }
  return onPage(tables.join(""), (page) => {
    for (const row of page.querySelectorAll(".bowlTblStatus tr")) {
      const [status, title] = row.querySelectorAll("td");
      if (!title) continue;
      const label = tidy(title.textContent);
      for (const name of pairs.get(label) ?? [label])
        rows.push({ kind: "trail", name, open: wording(status.textContent) });
    }
    for (const row of page.querySelectorAll(".groomTable tr")) {
      const title = row.querySelector(".run-name");
      if (title && row.querySelector(".glyphicon-ok"))
        rows.push({
          kind: "trail",
          name: tidy(title.textContent),
          open: null,
          groomed: true,
        });
    }
    return rows;
  });
}

export function rockies(slug, name, host, aliases, also) {
  return {
    slug,
    also,
    provider: "resorts-of-the-canadian-rockies",
    name,
    url: "https://" + host + "/refresh/refresh.php",
    page: "https://" + host + "/conditions/snow-report/",
    updated: (text) => liftDate(fields(text)),
    read,
    snow(text) {
      const data = fields(text),
        depth = (id) => centimetres(data[id] ?? null, "cm");
      return snowfall({
        base: depth("snowReportNewSnowFallPack"),
        fresh: depth("snowReportNewSnowFall24"),
      });
    },
    notes: (text) => [plainText(fields(text).SnowreportComments ?? "")],
    aliases,
  };
}
