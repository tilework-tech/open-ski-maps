import { Window } from "happy-dom";

const word = (words) =>
  new RegExp(`(?<![\\p{L}])(?:${words})(?![\\p{L}])`, "iu");
const OPEN = word("open|opened|ouverte?s?|✅|✔️?");
// Plans and denials: "Not open", "Open Friday", "Ouverte bientôt".
const HEDGED = word(
  "not|never|no|non|pas|yet|encore|soon|bient[ôo]t|will|plan\\p{L}*|until|" +
    "jusqu\\p{L}*|reopen\\p{L}*|opening|hold|pending|partial\\p{L}*|expected|" +
    "(?:mon|tues|wednes|thurs|fri|satur|sun)day|" +
    "lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche",
);
const CLOSED = word("closed?|ferm[ée]e?s?|❌");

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
      new window.DOMParser().parseFromString(
        html
          .replace(/<!--[\s\S]*?-->/g, "")
          .replace(/<(script|style|noscript|iframe)\b[\s\S]*?<\/\1>/gi, ""),
        "text/html",
      ),
    );
  } finally {
    void window.happyDOM.close();
  }
}
export const tidy = (text) => text.normalize("NFC").replace(/\s+/g, " ").trim();

/** True for open, false for closed, and null for anything else or for both. */
export const verdict = (open, closed) => (open === closed ? null : !!open);
export const wording = (text) =>
  HEDGED.test(text) ? null : verdict(OPEN.test(text), CLOSED.test(text));

/** The words, labels, classes and icon names of an element, as one text. */
function signs(element) {
  const attributes = ["class", "title", "alt", "src", "aria-label"];
  return [element, ...element.querySelectorAll("*")]
    .flatMap((e) => attributes.map((name) => e.getAttribute(name) ?? ""))
    .concat(element.textContent)
    .join(" ");
}
const shows = (row, selector) =>
  row.matches(selector) || !!row.querySelector(selector);

/**
 * The rows of a page, as { kind, name, open }. Each group of a source gives the
 * selectors of its rows and names, and either the element with the status
 * (`status`) or marks that only open and closed rows have (`open`, `closed`).
 * A name in several elements is a list of selectors. `clean` cuts the rest.
 */
export function readStatus(text, source) {
  if (source.read) return source.read(text);
  return onPage(text, (page) =>
    source.groups.flatMap(({ kind, rows, name, status, open, closed, clean }) =>
      [...page.querySelectorAll(rows)].flatMap((row) => {
        const label = name
          ? [name].flat().map((part) => row.querySelector(part)?.textContent)
          : [row.textContent];
        const title = tidy(tidy(label.join(" ")).replace(clean ?? "", ""));
        const place = status ? row.querySelector(status) : null;
        if (!title || (status && !place)) return [];
        return {
          kind,
          name: title,
          open: status
            ? HEDGED.test(place.textContent)
              ? null
              : verdict(OPEN.test(signs(place)), CLOSED.test(signs(place)))
            : verdict(shows(row, open), shows(row, closed)),
        };
      }),
    ),
  );
}

/** The data that a Next.js page carries for its own scripts. */
export const nextData = (html) =>
  JSON.parse(
    html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)[1],
  ).props.pageProps;
