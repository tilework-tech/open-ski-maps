// Joins the names in a report to the features of a map. It prefers no status
// over a wrong one. A name matches in full, or without its generic words when
// one feature fits. Spelling differences need an alias that a person checked.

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
export const plain = (name) =>
  name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/(?<=\w{2})[’'`´](?=s\b)/g, "")
    .replace(/[^a-z0-9]+/g, " ")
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
 * whether it is open, with the names that found no feature and those whose rows
 * disagree. `aliases` maps a name in the report to a name on the map, or to
 * null for something that the map leaves out on purpose.
 */
export function matchFeatures(rows, { lifts, trails }, aliases = {}) {
  const names = { lift: namesOf(lifts), trail: namesOf(trails) };
  const known = new Map(
    Object.entries(aliases).map(([from, to]) => [plain(from), to]),
  );
  const joined = (name) => plain(name).replaceAll(" ", "");
  const exactly = (name, kind) => names[kind].get(plain(name));
  function loosely(name, kind) {
    const heart = core(name, kind);
    const only = (rule) => {
      const found = [...names[kind]].filter(
        ([other, features]) =>
          rule(other) && (kind === "trail" || suits(name, features)),
      );
      return found.length === 1 ? found[0][1] : undefined;
    };
    return (
      only((other) => joined(other) === joined(name)) ??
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
    unmatched = [];
  for (const row of rows) {
    const alias = known.get(plain(row.name));
    if (alias === null) continue;
    const kinds = row.kind === "any" ? ["lift", "trail"] : [row.kind];
    const features = find(alias ?? row.name, kinds);
    if (!features) unmatched.push(row.name);
    else
      for (const { id } of features)
        claims.set(id, [...(claims.get(id) ?? []), row]);
  }
  const status = new Map(),
    conflicts = new Set();
  for (const [id, found] of claims) {
    // A row without a clear status says nothing, so it cannot disagree.
    const answers = new Set(
      found.map((row) => row.open).filter((open) => open !== null),
    );
    if (answers.size > 1) conflicts.add(found[0].name);
    else if (answers.size) status.set(id, [...answers][0]);
  }
  return { status, matched: claims.size, unmatched, conflicts: [...conflicts] };
}
