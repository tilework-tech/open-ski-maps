// The one place that says what the words of a report mean. Every reader hands over
// the raw status, such as "Open", "wind_hold" or "Partiellement ouvert".
//
// - `open`: for everybody, now, and all of it. Every word must be understood, so
//   that "Open Friday" or "Open - Members" opens nothing.
// - `closed`
// - `scheduled`: expected to open, without another day. Every word counts here too.
// - `hold`: on hold, on standby or delayed.
// - `partial`: a part is open.
// - `unknown`: anything else. `npm run live:ops -- --names` lists those words.
import { CALENDAR } from "./dates.mjs";

const word = (words, flags = "iu") =>
  new RegExp(`(?<![\\p{L}\\d])(?:${words})(?![\\p{L}\\d])`, flags);
const TIME = String.raw`\d{1,2}(?:(?::| ?h ?)\d\d| ?h)?(?: ?[ap]\.? ?m\.?)?`;
const OPENS = "open|opened|ouverte?s?|✅|✔️?",
  CLOSES = "closed?|closures?|ferm[ée]e?s?|fermetures?|❌",
  PLANS = "scheduled|expected|projected|forecast|planned|pr[ée]vue?s?",
  WAITS = "delay\\p{L}*|retard\\p{L}*";
const OPEN = word(OPENS),
  CLOSED = word(CLOSES),
  HOLD = word("(?:on)?hold|stand ?by|en attente"),
  DELAYED = word(WAITS),
  SCHEDULED = word(PLANS),
  PARTIAL = word("partial\\p{L}*|partiel\\p{L}*|partly");
/** A section of a run or a lift. */
const SECTION = word("upper|lower|mid(?:way| ?station)", "giu");
const DENIED = word("not|never|no|non|pas|\\p{L}+n['’]t|cannot|aucune?");
/** Another day, or no day at all. */
const SOMETIME = word(
  "yet|encore|soon|bient[ôo]t|until|jusqu\\p{L}*|tomorrow|demain|later|" +
    "weekends?|weekdays?|mon|tues?|wed|thu(?:rs?)?|fri|sat|sun|will|plan|" +
    "opening|reopen\\p{L}*|pending|tbd|" +
    CALENDAR,
);
/** "Closed to snowboarders" is open to others. */
const FOR_SOME = word(`(?:${CLOSES}) (?:to|except|aux?)`);
/** Words that change nothing about a status: what it is of, and the snow. */
const HARMLESS = [
  "trails?|lifts?|runs?|slopes?|pistes?|park|status|statut|check|and|et|now|today|for the day",
  "(?:un)?groomed|damée?s?|(?:with )?(?:natural|machine ?made|man ?made) snow",
  "packed powder|hard ?pack|(?:but )?marginal|\\d+ features?",
  // Hours from one time to another, but not the time when it opens.
  `(?:from )?${TIME} ?(?:-|–|—|to|à) ?${TIME}`,
].join("|");
const [IN_OPEN, IN_PLAN] = [
  [OPENS, HARMLESS],
  [
    PLANS,
    WAITS,
    HARMLESS,
    `to (?:be )?(?:open|operate)|open|opening|ouvertures?|(?:at |à )?${TIME}`,
  ],
].map((words) => word(words.join("|"), "giu"));
/** Whether a text holds nothing besides words of a pattern. */
const isAll = (text, words) => !/[\p{L}\d]/u.test(text.replace(words, " "));

/** Codes as words: "lower_open" as "lower open" and "OnHold" as "On Hold". */
const spoken = (raw) =>
  raw
    .normalize("NFC")
    .replace(/(?<=\p{Ll})(?=\p{Lu})/gu, " ")
    .replace(/(?<=\p{L})-(?=\p{L})/gu, " ")
    .replace(/[\s_]+/g, " ")
    .trim();

/**
 * What a status means: "open", "closed", "scheduled", "hold", "partial" or
 * "unknown". Some feeds give true for open and false for closed. `marks` holds
 * the classes and icon names beside the words. They are full of other things, so
 * only their own words for a status count.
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
  if (SCHEDULED.test(said))
    return isAll(text, IN_PLAN) && !isClosed ? "scheduled" : "unknown";
  if (SOMETIME.test(text)) return "unknown";
  if (DELAYED.test(said)) return "hold";
  if (PARTIAL.test(said))
    return isOpen || isClosed || /^\p{L}+$/u.test(said) ? "partial" : "unknown";
  if (isOpen && isClosed) return "unknown";
  const sections = new Set(text.toLowerCase().match(SECTION));
  if (sections.size)
    return isOpen && sections.size === 1 ? "partial" : "unknown";
  if (isOpen) return isAll(text, IN_OPEN) ? "open" : "unknown";
  return isClosed && !FOR_SOME.test(text) ? "closed" : "unknown";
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
