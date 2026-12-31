// Finds the time when a lift closes today in the hours that a resort writes beside
// it. Every word must be understood. Hours with a condition, a season or a gap
// give no closing time, because nobody can tell what holds today.

const NAMES = [
  "sundays?|sun|su|dimanche|dim",
  "mondays?|mon|lundi|lun",
  "tuesdays?|tues?|mardi|mar",
  "wednesdays?|weds?|mercredi|mer",
  "thursdays?|thurs?|thu|th|jeudi|jeu",
  "fridays?|fri|vendredi|ven",
  "saturdays?|sat|sa|samedi|sam",
];
/** Single letters are days only as capitals, such as M, W, F or S, Su. */
const LETTERS = { M: 1, T: 2, W: 3, F: 5, S: 6 };
const DAY = `(?:${NAMES.join("|")}|[mtwfs])(?!\\p{L})`,
  TO = String.raw`\s*(?:-|–|—|to(?!\p{L})|au(?!\p{L})|à(?!\p{L}))\s*`,
  TIME = String.raw`(?:\d{1,2}(?:\s*[:h]\s*\d\d(?!\d))?\s*(?:[ap]\.?m\b\.?|[ap]\.\sm\b\.?|[ap]\b|h\b)?|noon\b|midi\b|midnight\b|minuit\b)`;
const read = (pattern) => new RegExp(pattern, "iuy");
const TOKENS = [
  ["date", read("\\d{4}-\\d\\d-\\d\\d(?!\\d)")],
  ["hours", read(`(${TIME})${TO}(${TIME})(?![\\p{L}\\d:])`)],
  ["until", read(`until\\s+(${TIME})(?![\\p{L}\\d:])`)],
  ["days", read(`(${DAY})(?:${TO}(${DAY}))?`)],
  ["daily", read("(?:daily|every day|tous les jours)(?!\\p{L})")],
  // Other hours on some days say nothing about the rest of the week.
  ["shut", read("(?:closed|ferm[ée]e?|ouverture à venir)(?!\\p{L})")],
  ["later", read("(?:starting|beginning) \\p{L}+ \\d{1,2}(?!\\d)")],
  ["filler", read("(?:hours?|and|et|du)(?!\\p{L})|[\\s,;|/&:.–—-]+")],
];

const WEEK = ["Su", "Sa"];

const HOUR = 60,
  NIGHT = 24 * HOUR,
  /** A lift may run past midnight, but no later than this. */
  LATEST = 2 * HOUR,
  /** A closing time between the two is a mistake, such as AM in place of PM. */
  EARLIEST = 7 * HOUR;

/**
 * A written time in minutes after midnight, or null. Without AM or PM it counts
 * only when `isWhole` says that the hours are those of a whole day.
 */
function minutesOf(text, isWhole) {
  if (/^(?:noon|midi)$/i.test(text)) return 12 * HOUR;
  if (/^(?:midnight|minuit)$/i.test(text)) return 0;
  const [, hours, minutes = "0", half] = text.match(
      /^(\d+)(?:\s*[:h]\s*(\d\d))?\s*([ap])?/i,
    ),
    hour = +hours,
    minute = +minutes;
  if (minute > 59) return null;
  if (half)
    return hour >= 1 && hour <= 12
      ? ((hour % 12) + (/p/i.test(half) ? 12 : 0)) * HOUR + minute
      : null;
  return isWhole && hour < 24 ? hour * HOUR + minute : null;
}
/** Whether a time without AM or PM can only be one of a whole day. */
const whole = (text) => /^0\d|^(?:1[3-9]|2\d)\s*[:h]|h/i.test(text);

/** Hours as { open, close } in minutes, where a close after midnight is above 24 hours. */
function span(from, to) {
  const isWhole = [from, to].some((text) => text && whole(text)),
    open = from ? minutesOf(from, isWhole) : null;
  let close = minutesOf(to, isWhole);
  if (close === null) return null;
  if (close <= LATEST) {
    // An empty field can read 00:00, so only a known opening makes it midnight.
    if (open === null || open <= close) return null;
    close += NIGHT;
  } else if (close < EARLIEST || (open !== null && close <= open)) return null;
  return { open, close };
}

const dayOf = (word) =>
  LETTERS[word] ??
  NAMES.findIndex((names) => new RegExp(`^(?:${names})$`, "i").test(word));
/** The days from one to another, also across the end of the week, or null. */
function daysFrom(first, last = first) {
  const [from, to] = [first, last].map(dayOf);
  if (from < 0 || to < 0) return null;
  return Array.from(
    { length: ((to - from + 7) % 7) + 1 },
    (_, i) => (from + i) % 7,
  );
}

/**
 * The words of the hours as [{ hours, days }], or null when one is not understood.
 * `days` holds weekdays from 0 for Sunday, or dates, and is empty for every day.
 */
function entriesOf(text) {
  const entries = [];
  let at = 0,
    waiting = [],
    isDayFirst;
  while (at < text.length) {
    const token = TOKENS.map(([kind, pattern]) => {
      pattern.lastIndex = at;
      return [kind, pattern.exec(text)];
    }).find(([, found]) => found);
    if (!token) return null;
    const [kind, [all, first, second]] = token,
      last = entries.at(-1);
    at += all.length;
    if (kind === "filler") continue;
    const isDay = ["date", "days", "daily"].includes(kind);
    isDayFirst ??= isDay;
    if (isDay) {
      const days =
        kind === "date" ? [all] : daysFrom(...(first ? [first, second] : WEEK));
      if (!days) return null;
      if (isDayFirst) waiting.push(...days);
      else last.days.push(...days);
    } else if (kind === "later") {
      if (!last) return null;
      last.isLater = true;
    } else {
      const hours =
        kind === "shut"
          ? null
          : kind === "until"
            ? span(null, first)
            : span(first, second);
      if (!hours && kind !== "shut") return null;
      entries.push({ hours, days: waiting });
      waiting = [];
    }
  }
  if (waiting.length) return null;
  // Hours without a day beside hours with one may belong to any day.
  const dated = entries.filter((entry) => entry.days.length);
  return dated.length && dated.length < entries.length ? null : entries;
}

const written = (minutes) =>
  [Math.floor(minutes / HOUR) % 24, minutes % HOUR]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");

/**
 * The hours of a row from two fields of a feed, as { hours }, or undefined without a
 * closing time. The opening may be missing. A date limits them to that day.
 */
export const between = (open, close, date = "") =>
  typeof close === "string" && close
    ? { hours: `${date} ${open ? `${open} - ` : "until "}${close}`.trim() }
    : undefined;

/**
 * When a lift with these hours closes on `date`, as 16:00, or null. `date` is the
 * day at the resort, such as 2026-12-30.
 */
export function closingTime(text, date) {
  if (typeof text !== "string") return null;
  const entries = entriesOf(text.normalize("NFC").replace(/\s+/g, " ").trim());
  if (!entries) return null;
  const today = new Date(date).getUTCDay(),
    now = entries.filter(
      ({ days }) =>
        !days.length || [today, date].some((day) => days.includes(day)),
    );
  if (!now.length || now.some(({ hours }) => !hours)) return null;
  const spans = now
    .map(({ hours }) => hours)
    .sort((a, b) => (a.open ?? 0) - (b.open ?? 0));
  const closes = spans.at(-1).close;
  if (spans.every((s) => s.close === closes))
    return now.every((entry) => entry.isLater) ? null : written(closes);
  if (now.some((entry) => entry.isLater)) return null;
  // The day and the night count as one when the lift does not stop in between. Hours
  // that overlap are two answers, and nobody says which one is right.
  const isOne = spans.every(({ open }, i) => !i || open === spans[i - 1].close);
  return isOne ? written(closes) : null;
}
