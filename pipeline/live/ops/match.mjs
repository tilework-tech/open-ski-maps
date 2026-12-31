// Joins the names in a report to the features of a map. It prefers no status
// over a wrong one. A name matches in full, or without its generic words when
// one feature fits. Spelling differences need an alias that a person checked.
import { joined, statusIn } from "./status.mjs";

const isKnown = (status) => status !== "unknown";
const ARTICLES = /^(?:the|la|le|les|l|a) /;
const GENERIC = {
  lift: new Set(
    (
      "express xpress high speed hs detachable fixed grip chair chairlift chairlifts " +
      "lift double triple quad quadruple six sixpack pack person passenger gondola " +
      "telecabine telesiege telesieges teleski tapis remontee surface conveyor " +
      "carpet magic tbar jbar tow rope handle"
    ).split(" "),
  ),
  trail: new Set("trail run slope piste".split(" ")),
};
// What a lift is, by the words in its name and by its type on the map.
const TYPES = [
  [/\b(?:quad|quadruple)\b/, ["quad", "bubble-4"]],
  [/\btriple\b/, ["triple"]],
  [/\bdouble\b/, ["double"]],
  [/\b(?:six|sixpack|6 pack)\b/, ["six", "bubble-6"]],
  [/\b(?:gondola|telecabine)\b/, ["gondola", "chondola"]],
  [
    /\b(?:carpet|tapis|conveyor|tbar|jbar|tow|rope|teleski|surface)\b/,
    ["carpet", "surface"],
  ],
];
const typesOf = (name) =>
  TYPES.filter(([word]) => word.test(plain(name))).flatMap(
    ([, types]) => types,
  );
/** Whether a name can belong to a lift. A name that says no type can. */
function suits(name, features) {
  const types = typesOf(name);
  return (
    !types.length ||
    features.some((f) => !f.archetype || types.includes(f.archetype))
  );
}
const SHORT = {
  mid: "middle",
  ext: "extension",
  blvd: "boulevard",
  mtn: "mountain",
  xcut: "crosscut",
};
const SECTIONS = {
  upper: "upper",
  middle: "middle",
  lower: "lower",
  headwall: "headwall",
  haut: "upper",
  "haut top": "upper",
  centre: "middle",
  bas: "lower",
  "bas bottom": "lower",
};
const SECTION = Object.keys(SECTIONS)
  .sort((a, b) => b.length - a.length)
  .join("|");
/** The section of a run that a name gives, first or last, and the rest of it. */
function sectionOf(name) {
  const [, first, rest = name, last] =
    plain(name).match(
      new RegExp(`^(?:(${SECTION}) )?(.+?)(?: (${SECTION}))?$`),
    ) ?? [];
  // "Lower Bear Upper" names two, so neither is its section.
  if (!first === !last) return { whole: plain(name) };
  return { section: SECTIONS[first ?? last], whole: rest };
}
/** A name with its section in front, such as "lower giant" for "Giant - Lower". */
function ordered(name) {
  const { section, whole } = sectionOf(name);
  return section ? section + " " + whole : whole;
}
/** A name without the number of its lift, such as #9. */
const numberless = (name) => name.replace(/\s*#\s*\d+\b/, "");
/** Some maps also put the number of a run first, as in "12A Coucou". */
const unlisted = (name) =>
  numberless(name).replace(/^\d+[A-Z]?(?:[.\s-]+)(?=\p{L})/u, "");

export const plain = (name) =>
  name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/(?<=\w{2})[’'`´](?=s\b)/g, "")
    .replace(/\bx-cut\b/g, "xcut")
    .replace(/^u\. /, "upper ")
    .replace(/^l\. /, "lower ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(?:mid|ext|blvd|mtn|xcut)\b/g, (word) => SHORT[word])
    .replace(/(?<=\w{2}) s\b/g, "s")
    .replace(/\b([tj]) bar\b/g, "$1bar")
    .replace(/\bglades\b/g, "glade")
    .trim()
    .replace(ARTICLES, "");

const core = (name, kind) =>
  plain(name)
    .split(" ")
    .filter((word) => !GENERIC[kind].has(word))
    .join(" ")
    .replace(ARTICLES, "");
/** Features of one kind by name. Sections that share a name count as one. */
function namesOf(features) {
  const names = new Map();
  for (const f of features)
    if (f.name && !f.retired)
      names.set(plain(f.name), [...(names.get(plain(f.name)) ?? []), f]);
  return names;
}

/**
 * Finds the feature for each row. Returns `status`, a map from feature ID to
 * whether it is open, `states`, a map from the ID of any other feature to
 * "scheduled", "hold" or "partial", and `groomed`, the IDs of groomed runs, with
 * the names that found no feature and those whose rows disagree. `aliases` maps a
 * name in the report to a name on the map, or to null for something that the map
 * leaves out on purpose.
 */
export function matchFeatures(rows, { lifts, trails }, aliases = {}) {
  const names = { lift: namesOf(lifts), trail: namesOf(trails) };
  const known = new Map(
    Object.entries(aliases).map(([from, to]) => [plain(from), to]),
  );
  const unspaced = (name) => plain(name).replaceAll(" ", "");
  const exactly = (name, kind) => names[kind].get(plain(name));
  function loosely(name, kind) {
    const heart = core(name, kind),
      bare = numberless(name);
    const only = (rule) => {
      const found = [...names[kind]].filter(
        ([other, features]) =>
          rule(other, features[0].name) &&
          (kind === "trail" || suits(name, features)),
      );
      return found.length === 1 ? found[0][1] : undefined;
    };
    return (
      only((other) => unspaced(other) === unspaced(name)) ??
      only((other) => ordered(other) === ordered(name)) ??
      // One of the two leaves out its number. Two different numbers never match.
      only((_, other) => {
        const short = unlisted(other);
        return (
          (bare === name) !== (short === other) &&
          (plain(short) === plain(bare) ||
            core(short, kind) === core(bare, kind)) &&
          core(bare, kind) !== ""
        );
      }) ??
      (heart ? only((other) => core(other, kind) === heart) : undefined)
    );
  }
  /** The feature that a row names. A row that may be of either kind needs one answer. */
  function find(name, kinds) {
    // "Summit" may be the run or the Summit Express, but "Summit Quad" is a lift.
    const typed = kinds.length > 1 && typesOf(name).length;
    const found = (typed ? ["lift", "trail"] : kinds)
      .map((kind) => exactly(name, kind) ?? loosely(name, kind))
      .filter(Boolean);
    if (typed && found.length > 1) return exactly(name, "lift") ?? found[0];
    return found.length === 1 ? found[0] : undefined;
  }

  const claims = new Map(),
    sections = new Map(),
    unmatched = [],
    isLift = new Set(lifts.map((f) => f.id));
  const claim = (features, row, name) => {
    // "Upper Bear", or "East Bear" when a person joined it to Bear.
    const part =
      !!sectionOf(row.name).section ||
      (name !== row.name && plain(row.name).includes(plain(name)));
    for (const feature of features) {
      const exact = plain(feature.name) === plain(name);
      // Alpine and park rows can share a name and disagree on opening.
      // Parks need an explicit park row and an exact name or reviewed alias.
      if (feature.park && (!row.park || !exact)) continue;
      // Older maps can have a park's name without its classification.
      if (row.park && !feature.park && (!exact || features.some((f) => f.park)))
        continue;
      claims.set(feature.id, [
        ...(claims.get(feature.id) ?? []),
        { ...row, exact, part },
      ]);
    }
  };
  for (const row of rows) {
    const alias = known.get(plain(row.name));
    if (alias === null) continue;
    const kinds = row.kind === "any" ? ["lift", "trail"] : [row.kind];
    const features = find(alias ?? row.name, kinds);
    if (features) {
      claim(features, row, alias ?? row.name);
      continue;
    }
    const { section, whole } = sectionOf(alias ?? row.name);
    if (section && row.kind !== "lift")
      sections.set(whole, [...(sections.get(whole) ?? []), { section, row }]);
    else unmatched.push(row.name);
  }
  // A run that the map keeps whole has the status that all its sections share. When
  // only some of them are open, it is partly open.
  for (const [whole, parts] of sections) {
    const features = find(whole, ["trail"]),
      rows = parts.map((part) => part.row);
    // A map that has one of the sections keeps the rest under the plain name.
    const isSplit = [...names.trail.keys()].some((name) => {
      const other = sectionOf(name);
      return other.section && other.whole === whole;
    });
    const answer = joined(rows),
      bySection = [...Map.groupBy(parts, (part) => part.section).values()];
    // Two rows of one section that disagree say nothing about the run.
    const isSure = bySection.every(
      (same) =>
        new Set(same.map(({ row }) => statusIn(row)).filter(isKnown)).size < 2,
    );
    if (
      features &&
      !isSplit &&
      isSure &&
      bySection.length > 1 &&
      isKnown(statusIn(answer)) &&
      !features.some(({ id }) => claims.has(id))
    )
      claim(
        features,
        {
          name: whole,
          ...answer,
          groomed: rows.every((row) => row.groomed),
        },
        whole,
      );
    else unmatched.push(...rows.map((row) => row.name));
  }
  const status = new Map(),
    states = new Map(),
    parkCounts = new Map(),
    waits = new Map(),
    closes = new Map(),
    groomed = new Set(),
    conflicts = new Set();
  for (const [id, rows] of claims) {
    // A park on a run speaks for the run only when the run has no row itself.
    const runs = rows.filter((row) => !row.park),
      all = runs.length ? runs : rows;
    // The row with the feature's own name counts alone, if there is one.
    const own = all.filter((row) => row.exact),
      found = own.length ? own : all;
    // A row without a clear status says nothing, so it cannot disagree with another
    // row of the same name. Two names may be two lifts, and then both must be clear.
    const isOne = new Set(found.map((row) => plain(row.name))).size === 1;
    const isParts = !isOne && !isLift.has(id) && found.some((row) => row.part);
    const answers = new Set((isParts ? [joined(found)] : found).map(statusIn)),
      isUnsure = answers.delete("unknown");
    if (!isOne && isUnsure) continue;
    if (answers.size > 1) conflicts.add(found[0].name);
    else if (answers.size) {
      const [answer] = answers;
      if (answer === "open" || answer === "closed")
        status.set(id, answer === "open");
      else states.set(id, answer);
      // Duplicate rows may describe separate sections. Never add them up.
      if (found.length === 1 && found[0].counts) {
        const entries = Object.entries(found[0].counts)
          .filter(
            ([, value]) =>
              typeof value === "number" ||
              (typeof value === "string" && /^\d+$/.test(value)),
          )
          .map(([key, value]) => [key, Number(value)])
          .filter(([, n]) => Number.isSafeInteger(n) && n >= 0);
        if (entries.length) parkCounts.set(id, Object.fromEntries(entries));
      }
    }
    // Two names are two parts of the run, and one groomed part is not all of it.
    // Rows that disagree about the opening may be two runs with one name.
    if (
      isOne && answers.size < 2
        ? found.some((row) => row.groomed)
        : found.every((row) => row.groomed)
    )
      groomed.add(id);
    // Rows that give different waits or closing times say nothing for sure.
    for (const [key, values] of [
      ["wait", waits],
      ["closes", closes],
    ]) {
      const [value, ...others] = new Set(found.map((row) => row[key]));
      if (!others.length && value !== undefined) values.set(id, value);
    }
  }
  return {
    status,
    states,
    parkCounts,
    waits,
    closes,
    groomed,
    matched: claims.size,
    unmatched,
    conflicts: [...conflicts],
  };
}
