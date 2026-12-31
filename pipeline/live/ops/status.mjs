// The one place that says what the words of a report mean. Every reader hands over
// the raw status, such as "Open", "wind_hold" or "Partiellement ouvert".
//
// - `open`: for everybody, now, and all of it. Any doubt makes it something else.
// - `closed`
// - `scheduled`: expected to open, without another day.
// - `hold`: on hold, on standby or delayed.
// - `partial`: a part is open.
// - `unknown`: anything else. `npm run live:ops -- --names` lists those words.
import { CALENDAR } from "./dates.mjs";

const word = (words) =>
  new RegExp(`(?<![\\p{L}])(?:${words})(?![\\p{L}])`, "iu");
const OPEN = word("open|opened|ouverte?s?|✅|✔️?");
const CLOSED = word("closed?|closures?|ferm[ée]e?s?|❌");
const HOLD = word("(?:on)?hold|stand ?by|en attente");
const DELAYED = word("delay\\p{L}*|retard\\p{L}*");
const SCHEDULED = word(
  "scheduled|expected|projected|forecast\\p{L}*|planned|pr[ée]vue?s?",
);
const PARTIAL = word("partial\\p{L}*|partiel\\p{L}*|partly");
/** A section of a run or a lift. "Upper and lower" is all of it. */
const SECTION = word("upper|lower|mid(?:way| ?station)");
const WHOLE = /upper.*lower|lower.*upper/i;
const DENIED = word("not|never|no|non|pas");
/** Another day, or no day at all. */
const SOMETIME = word(
  "yet|encore|soon|bient[ôo]t|until|jusqu\\p{L}*|tomorrow|demain|later|" +
    "weekends?|weekdays?|mon|tues?|wed|thu(?:rs?)?|fri|sat|sun|will|plan|opening|reopen\\p{L}*|pending|tbd|" +
    CALENDAR,
);
/** Open, but not for everybody or not all the time. */
const LIMITED = word(
  "only|seulement|except\\p{L}*|limit\\p{L}*|restrict\\p{L}*|experts?|if|when|" +
    "as needed|private|priv[ée]e?s?|events?|rac(?:e|es|ing)|training|" +
    "uphill|at (?:\\d+|noon)|for(?! the day)|to(?! \\d)|pour",
);
/** "Open 10 AM" is when it opens. "Open 9 AM to 4 PM" are the hours of today. */
const START =
  /(?<!\p{L})(?:open|ouverte?s?) (?:from )?\d{1,2}(?::\d\d|h\d*)? ?(?:[ap]\.?m\.?)?$/iu;

/** Codes as words: "lower_open" as "lower open" and "OnHold" as "On Hold". */
const spoken = (raw) =>
  raw
    .normalize("NFC")
    .replace(/(?<=\p{Ll})(?=\p{Lu})/gu, " ")
    .replace(/[\s_-]+/g, " ")
    .trim();

/**
 * What a status means: "open", "closed", "scheduled", "hold", "partial" or
 * "unknown". Some feeds give true for open and false for closed. `marks` holds
 * the classes and icon names beside the words. They are full of other things, so
 * they can say what is open, but cannot limit it.
 */
export function statusOf(raw, marks = "") {
  if (typeof raw === "boolean") return raw ? "open" : "closed";
  if (typeof raw !== "string") return "unknown";
  const text = spoken(raw),
    signs = spoken(marks),
    all = `${text} ${signs}`,
    // Without any words, an icon may still have a name.
    said = /\p{L}/u.test(text) ? text : signs;
  if (DENIED.test(text)) return "unknown";
  if (HOLD.test(said)) return "hold";
  const isOpen = OPEN.test(all),
    isClosed = CLOSED.test(all);
  if (SOMETIME.test(text)) return "unknown";
  // "Scheduled to be closed" is no plan to open.
  if (SCHEDULED.test(said)) return isClosed ? "unknown" : "scheduled";
  if (DELAYED.test(said)) return "hold";
  if (PARTIAL.test(said)) return "partial";
  if (isOpen && isClosed) return "unknown";
  if (SECTION.test(text) && !WHOLE.test(text))
    return isOpen ? "partial" : "unknown";
  if (isOpen)
    return LIMITED.test(text) || START.test(text) ? "unknown" : "open";
  return isClosed ? "closed" : "unknown";
}

/** The longest part of an unknown word that is worth printing. */
const LONGEST = 60;
const VERDICTS = { open: true, closed: false };

/** The status of a row: `open` is true, false or null, and `state` says more about null. */
const fields = (status, raw) => {
  const open = VERDICTS[status] ?? null;
  if (open !== null) return { open };
  if (status !== "unknown") return { open, state: status };
  const said =
    typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : undefined;
  return { open, ...(said && { said: said.slice(0, LONGEST) }) };
};

/**
 * The fields of a row for a raw status: `open`, with `state` when it is
 * scheduled, on hold or partly open, or with `said`, the words that nobody knows.
 */
export const told = (raw, marks) =>
  fields(statusOf(raw, marks), /\S/.test(raw ?? "") ? raw : marks);

/**
 * The same for a page whose marks are no words, such as a green tick and a red
 * cross. `raw` names whatever stands in their place.
 */
export const ticked = (open, closed, raw) =>
  open === closed ? fields("unknown", raw) : told(!!open);

/** The status of a row that `told` or a reader has filled in. */
export const statusIn = ({ open, state }) =>
  state ?? (open === true ? "open" : open === false ? "closed" : "unknown");

/** The fields of a whole run from the rows of its sections. */
export function joined(rows) {
  const all = rows.map(statusIn),
    known = new Set(all);
  if (known.size === 1 && !known.has("unknown")) return fields(all[0]);
  known.delete("unknown");
  const isPart = known.has("partial") || (known.has("open") && known.size > 1);
  return isPart
    ? fields("partial")
    : fields("unknown", rows.find((row) => row.said)?.said);
}
