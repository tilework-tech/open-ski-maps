import { Window } from "happy-dom";
import { ticked, told } from "./status.mjs";

/** Leaves out every part from `open` to its end. A part without an end goes to the end. */
function without(html, open, closing) {
  const kept = [];
  let at = 0;
  for (;;) {
    open.lastIndex = at;
    const found = open.exec(html);
    if (!found) return kept.join("") + html.slice(at);
    kept.push(html.slice(at, found.index));
    const end = closing(found);
    end.lastIndex = open.lastIndex;
    if (!end.test(html)) return kept.join("");
    at = end.lastIndex;
  }
}
// The parser would try to load what a link such as a preload names.
const quiet = (html) =>
  without(
    without(html, /<!--/g, () => /-->/g),
    /<(script|style|noscript|iframe)\b/gi,
    ([, name]) => new RegExp(`</${name}\\s*>`, "gi"),
  ).replace(/<link\b[^>]*>/gi, "");

/**
 * Gives `use` a page as a document and returns its answer. Scripts, styles and
 * frames never load. The document is gone afterwards, so that a run over many
 * large pages fits in memory.
 */
export function onPage(html, use) {
  const window = new Window({
    settings: {
      disableJavaScriptFileLoading: true,
      disableCSSFileLoading: true,
      disableIframePageLoading: true,
    },
  });
  try {
    return use(
      new window.DOMParser().parseFromString(quiet(html), "text/html"),
    );
  } finally {
    void window.happyDOM.close();
  }
}
export const tidy = (text) => text.normalize("NFC").replace(/\s+/g, " ").trim();

/** An attribute of the elements of a row that a selector finds, as one text. */
export const attribute = (selector, name) => (row) =>
  [row, ...row.querySelectorAll(selector)]
    .filter((element) => element.matches(selector))
    .map((element) => element.getAttribute(name) ?? "")
    .join(" ");
/**
 * What follows a prefix in the classes of a row, such as "open" in "status-open".
 * A selector says whose classes count. With "" as the prefix, these are all except
 * those that the selector names.
 */
export function suffix(prefix, selector = `[class*="${prefix}"]`) {
  const classes = attribute(selector, "class");
  return (row) =>
    classes(row)
      .split(/\s+/)
      .filter((name) => name.startsWith(prefix))
      .filter((name) => !selector.includes("." + name))
      .map((name) => name.slice(prefix.length))
      .join(" ");
}
/** The name of the picture that a selector finds, also when it loads later. */
export const picture = (selector) => (row) =>
  ["data-src", "src"]
    .map((name) => row.querySelector(selector)?.getAttribute(name) ?? "")
    .find((address) => address && !address.startsWith("data:"))
    ?.match(/([^/]+?)(?:\.\w+)?(?:\?.*)?$/)?.[1];

/** The words, labels, classes and icon names of an element, as one text. */
function signs(element) {
  const attributes = ["class", "title", "alt", "src", "aria-label"];
  return [element, ...element.querySelectorAll("*")]
    .flatMap((e) => attributes.map((name) => e.getAttribute(name) ?? ""))
    .concat(element.textContent)
    .join(" ");
}
/** What an element says to a reader, with the labels of its icons. */
const said = (element) =>
  [element, ...element.querySelectorAll("[title], [alt], [aria-label]")]
    .flatMap((e) =>
      ["title", "alt", "aria-label"].map((a) => e.getAttribute(a)),
    )
    .concat(element.textContent)
    .join(" ");
const shows = (row, selector) =>
  row.matches(selector) || !!row.querySelector(selector);

/** Every piece of text in an element, in order. */
function pieces(element) {
  const words = [],
    walk = (node) => {
      for (const child of node.childNodes)
        if (child.nodeType === 3) words.push(tidy(child.data));
        else walk(child);
    };
  walk(element);
  return words.filter(Boolean);
}
/** The pieces of a page with bars between them, so that labels stay apart. */
const wordsOf = (html) => onPage(html, (page) => pieces(page.body).join(" | "));

/** The hours in the elements of a row that a selector or a function finds, as { hours }. */
function hoursOf(row, find) {
  const hours =
    typeof find === "function"
      ? find(row)
      : [...row.querySelectorAll(find)]
          .map((element) => pieces(element).join(" "))
          .join(" ");
  return hours ? { hours } : undefined;
}

/** Whether a row says that its run was groomed. A pattern reads its words. */
const isGroomed = (row, mark) =>
  mark instanceof RegExp ? mark.test(pieces(row).join(" ")) : shows(row, mark);

/**
 * The rows of a page, as { kind, name, open, state, said, groomed }. Each group of
 * a source gives the selectors of its rows and names, and the element with the status
 * (`status`). When its words are in a class or an attribute, `status` is a function
 * that takes them from the row. For signs that are no words, such as a tick, `open`
 * and `closed` select them, and `mark` is a function that names any other sign.
 * status.mjs says what the words mean. A name in several elements is a list of
 * selectors. `clean` cuts the rest. `park` is true, or a pattern for the names of terrain parks. `groomed` is a mark or a pattern that only groomed runs have.
 * `hours` selects the elements with the hours of a lift, or is a function that gives them. `extra` holds the texts of the source's other pages.
 */
export function readStatus(text, source, extra = {}) {
  if (source.read) return source.read(text, extra);
  return onPage(text, (page) =>
    source.groups.flatMap((group) =>
      [...page.querySelectorAll(group.rows)].flatMap((row) => {
        const { kind, name, status, open, closed, mark, clean, groomed } =
          group;
        const label = name
          ? [name].flat().map((part) => row.querySelector(part)?.textContent)
          : [row.textContent];
        const title = tidy(tidy(label.join(" ")).replace(clean ?? "", ""));
        const isWord = typeof status === "string",
          place = isWord ? row.querySelector(status) : null;
        if (!title || (isWord && !place)) return [];
        return {
          kind,
          name: title,
          ...((group.park instanceof RegExp
            ? group.park.test(title)
            : group.park) && { park: true }),
          ...(place
            ? told(said(place), signs(place))
            : status
              ? told(status(row))
              : ticked(shows(row, open), shows(row, closed), mark?.(row))),
          ...(groomed && { groomed: isGroomed(row, groomed) }),
          ...(group.hours && hoursOf(row, group.hours)),
        };
      }),
    ),
  );
}

// A measure such as 12, 8 - 24" or 30 cm. A number that counts hours or days is none.
const AMOUNT = String.raw`(?<![\d.])(\d{0,4}\.?\d{1,4})(?![\d.])`,
  UNIT = String.raw`(cm\b|in\b|inch(?:es)?\b|po\b|pouces?\b|["”″“])?`,
  MEASURE =
    `${AMOUNT}\\s*${UNIT}(?:\\s*(?:-|–|—|to|à)\\s*${AMOUNT})?[\\s|]*${UNIT}` +
    String.raw`(?!\s*(?:h\b|hrs?\b|hours?|heures?|days?|jours?|ft\b|feet\b|foot\b|m\b|m[èe]tres?\b|met(?:er|re)s?\b|['’′]|%|°|\/))`;
const GAP = String.raw`[\s:|()]*`;

/** Inches or centimetres as centimetres, or null for anything but a number. */
export function centimetres(value, unit) {
  const number = value === "" || value === null ? NaN : Number(value);
  if (!Number.isFinite(number) || number < 0) return null;
  return +(number * (/^c/i.test(unit) ? 1 : 2.54)).toFixed(1);
}

/** Snow in the form that the map reads, or null when nothing is reported. */
export function snowfall({ base, max, fresh }) {
  // Reports show a base of zero when nobody has measured it.
  const most = max && max > (base ?? 0) ? max : null,
    depth = most === null ? base || null : (base ?? null);
  if (depth === null && most === null && (fresh ?? null) === null) return null;
  return {
    baseDepth_cm: depth,
    ...(most !== null && { baseMax_cm: most }),
    snowfall24h_cm: fresh ?? null,
  };
}

/**
 * The depth of the snow and the snowfall of the last 24 hours. A source gives the
 * labels beside them, as patterns: `snow: { base, max, fresh }`. `before` lists the
 * labels that stand after their value, or is true for all of them, `unit` is the unit of bare numbers
 * (inches, unless it says "cm"), and `page` names another page of the source.
 */
export function readSnow(text, { snow }, extra = {}) {
  if (!snow) return null;
  if (typeof snow === "function") return snow(text, extra);
  const html = snow.page ? extra[snow.page] : text;
  if (!html) return null;
  const words = wordsOf(html);
  const read = (key) => {
    const label = snow[key];
    if (!label) return [];
    const isBefore = snow.before === true || !!snow.before?.includes(key);
    const parts = [MEASURE, `(?<![\\p{L}\\d])(?:${label})(?!\\p{L})`];
    const pattern = (isBefore ? parts : parts.reverse()).join(GAP);
    const found = words.match(new RegExp(pattern, "iu"));
    if (!found) return [];
    const [, low, unit, high, unitAfter] = found,
      used = unitAfter ?? unit ?? snow.unit ?? "in";
    return [centimetres(low, used), high ? centimetres(high, used) : null];
  };
  const [base, high] = read("base"),
    [most] = read("max"),
    [fresh] = read("fresh");
  return snowfall({ base, max: most ?? high, fresh });
}

/**
 * The open ground in acres, with the total if the report has it, or null.
 * `acres` is the label in front of the numbers, as a pattern, or a function that
 * gives { open, total } from the text. With { label, both: true }, a number alone
 * does not count, because it may be the total.
 */
export function readAcres(text, { acres }, extra = {}) {
  if (!acres) return null;
  let found;
  const { label: name = acres, both = false } = acres;
  if (typeof acres === "function") found = acres(text, extra);
  else {
    const number = String.raw`(\d[\d,]*\.?\d*)`,
      label = `(?<![\\p{L}\\d])(?:${name})(?!\\p{L})`,
      // Whatever else follows makes it another number, such as 45% or 24 hours.
      end = String.raw`(?=\s*(?:ac(?:res?)?(?!\p{L})|\||$))`,
      pattern = `${label}${GAP}${number}(?:\\s*(?:/|of)\\s*${number})${both ? "" : "?"}${end}`,
      [, open, total] = wordsOf(text).match(new RegExp(pattern, "iu")) ?? [];
    found = {
      open: open?.replaceAll(",", ""),
      total: total?.replaceAll(",", ""),
    };
  }
  const whole = (value) => {
    const n = value === "" || value == null ? NaN : Math.round(Number(value));
    return Number.isFinite(n) && n >= 0 ? n : null;
  };
  const open = whole(found?.open),
    total = whole(found?.total);
  if (open === null) return null;
  return {
    openAcres: open,
    ...(total && total >= open && { totalAcres: total }),
  };
}

/** Notes are quoted in part, with a link to the report that holds them. */
const LONGEST_NOTE = 300,
  MOST_NOTES = 2;
export function excerpt(text) {
  const note = tidy(text.replace(/\[[^[\]]*\]/g, " "));
  if (note.length <= LONGEST_NOTE) return note;
  const start = note.slice(0, LONGEST_NOTE - 2),
    end = Math.max(
      ...[". ", "! ", "? "].map((stop) => start.lastIndexOf(stop)),
    );
  return (
    (end > 60 ? start.slice(0, end + 1) : start.replace(/\s\S*$/, "")) + " …"
  );
}
/** What the resort says about the day. `notes` is a selector or a function. */
export function readNotes(text, { notes }, extra = {}) {
  if (!notes) return [];
  const found =
    typeof notes === "function"
      ? notes(text, extra)
      : onPage(text, (page) =>
          [...page.querySelectorAll(notes)].map((e) => e.textContent),
        );
  return (
    found
      .map(excerpt)
      // Some notes are only the address of a picture.
      .filter((note) => /\p{L}/u.test(note) && !/^https?:\/\/\S+$/.test(note))
      .slice(0, MOST_NOTES)
  );
}
/** The words of a piece of HTML, with a space where a tag was. */
export const plainText = (html) =>
  onPage(html.replace(/<(?:br|\/p|\/li|\/h\d|\/div)\b/gi, " $&"), (page) =>
    tidy(page.body.textContent),
  );

/** The data that a Next.js page carries for its own scripts. */
export const nextData = (html) =>
  JSON.parse(
    html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)[1],
  ).props.pageProps;
