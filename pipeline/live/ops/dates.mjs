// Reads the date of a report, in English or French.
const MONTHS = [
  "january|jan|janvier|janv",
  "february|feb|f[eé]vrier|f[eé]vr?",
  "march|mar|mars",
  "april|apr|avril|avr",
  "may|mai",
  "june|jun|juin",
  "july|jul|juillet|juil",
  "august|aug|ao[uû]t",
  "september|sept?|septembre",
  "october|oct|octobre",
  "november|nov|novembre",
  "december|dec|d[eé]cembre|d[eé]c",
];
const WEEKDAYS = [
  "sunday|dimanche",
  "monday|lundi",
  "tuesday|mardi",
  "wednesday|mercredi",
  "thursday|jeudi",
  "friday|vendredi",
  "saturday|samedi",
];
// Longer names come first, so that "mars" is not read as "mar".
const any = (names) =>
  names
    .join("|")
    .split("|")
    .sort((a, b) => b.length - a.length)
    .join("|");
/** Every month and weekday name, as part of a pattern. */
export const CALENDAR = any([...MONTHS, ...WEEKDAYS]);
const among = (names, word) =>
  names.findIndex((name) => new RegExp(`^(?:${name})$`, "iu").test(word));
const month = `(?<!\\p{L})(${any(MONTHS)})(?!\\p{L})\\.?`,
  year = "(?:,?\\s+(20\\d\\d))?";
const patterns = [
  [/\b(20\d\d)-(\d\d)-(\d\d)/, ([, y, m, d]) => [y, m, d]],
  [/\b(\d{1,2})-(\d{1,2})-(20\d\d)(?!\d)/, ([, d, m, y]) => [y, m, d]],
  [
    /\b(\d{1,2})\/(\d{1,2})(?:\/(20\d\d|\d\d))?(?!\d)/,
    ([, m, d, y], dayFirst) => (dayFirst ? [y, d, m] : [y, m, d]),
  ],
  [
    new RegExp(`${month}\\s+(\\d{1,2})(?!\\d)(?:st|nd|rd|th)?${year}`, "iu"),
    ([, m, d, y]) => [y, among(MONTHS, m) + 1, d],
  ],
  [
    new RegExp(`\\b(\\d{1,2})(?:er)?\\s+${month}${year}`, "iu"),
    ([, d, m, y]) => [y, among(MONTHS, m) + 1, d],
  ],
];
const DAY = 86400000;
/** The date at a resort, as 2026-12-27. */
export const localDate = (time, timeZone = "America/New_York") =>
  new Intl.DateTimeFormat("en-CA", { timeZone }).format(time);
/** What clocks at a resort show, in minutes after midnight. */
export function localMinutes(time, timeZone = "America/New_York") {
  const [hours, minutes] = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
  })
    .format(time)
    .split(":")
    .map(Number);
  return hours * 60 + minutes;
}
const midnight = (y, m, d) => {
  const time = Date.UTC(y, m - 1, d);
  return new Date(time).getUTCMonth() === m - 1 ? time : NaN;
};

/** A moment in universal time, such as 2026-12-30T00:40:00Z. */
const MOMENT = /\b20\d\d-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?Z/g;

/** A day in words, alone or after a time, as in "3:21 pm today". */
const RELATIVE =
  /^\s*(?:\d{1,2}:\d\d\s*[ap]\.?m\.?,?\s+)?(today|yesterday)\.?\s*$/i;

/**
 * The first date in a text and its age in whole days, as { date, age }, or null when
 * there is none. A date without a year is the latest one that has passed, and
 * must agree with a weekday beside it. `dayFirst` reads 5/12 as 5 December.
 */
export function reportDate(text, now, { dayFirst = false, timeZone } = {}) {
  // Late in the day it is already tomorrow in universal time.
  text = text.replace(MOMENT, (at) => localDate(new Date(at), timeZone));
  const [, relative] = text.match(RELATIVE) ?? [];
  if (relative) {
    const age = /^today$/i.test(relative) ? 0 : 1,
      time = Date.parse(localDate(now, timeZone)) - age * DAY;
    return { date: new Date(time).toISOString().slice(0, 10), age };
  }
  const [first] = patterns
    .flatMap(([pattern, read]) => {
      const found = text.match(pattern);
      return found
        ? { at: found.index, date: read(found, dayFirst).map((n) => n && +n) }
        : [];
    })
    .sort((a, b) => a.at - b.at);
  if (!first) return null;
  const [y, m, d] = first.date,
    today = Date.parse(localDate(now, timeZone)),
    thisYear = new Date(today).getUTCFullYear();
  const [time] = (
    y ? [y < 100 ? 2000 + y : y] : [thisYear + 1, thisYear, thisYear - 1]
  )
    .map((candidate) => midnight(candidate, m, d))
    // A report may already be for tomorrow.
    .filter((t) => t - today <= DAY);
  if (time === undefined) return null;
  const [, name] =
    text.match(new RegExp(`(?<!\\p{L})(${any(WEEKDAYS)})(?!\\p{L})`, "iu")) ??
    [];
  if (!y && name && among(WEEKDAYS, name) !== new Date(time).getUTCDay())
    return null;
  return {
    date: new Date(time).toISOString().slice(0, 10),
    age: (today - time) / DAY,
  };
}
