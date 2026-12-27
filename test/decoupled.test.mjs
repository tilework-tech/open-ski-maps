import test from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { load, slugs } from "./packs.mjs";

const root = new URL("..", import.meta.url).pathname;
const files = globSync("engine/**/*.{js,css}", { cwd: root });
// Generic words that many names share, and numbers. They never identify one
// mountain.
const common = new Set(
  readFileSync(root + "test/common-words.txt", "utf8").split(/\s+/),
);
const generic = (word) => common.has(word) || /^\d+$/.test(word);
// Split camelCase too, so isPicoLodge cannot slip through.
const tokens = (text) =>
  text
    .replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u);

/**
 * What would give a hardcode away: a mountain's own name or any full feature
 * name. The renderer grew out of a map of Killington, so for that mountain also
 * words that recur in several names, such as a base area's.
 */
function fingerprints(slug) {
  const p = load(slug),
    names = [
      p.mountain.name,
      ...[
        ...p.trails,
        ...p.lifts,
        ...p.lodges,
        ...p.places,
        ...p.roads,
        ...p.offmap,
      ].map((f) => f.name),
    ]
      .filter(Boolean)
      .map((n) => tokens(n).filter(Boolean));
  const seen = new Map();
  for (const name of new Set(names.map((n) => n.join(" "))))
    for (const word of new Set(name.split(" ")))
      seen.set(word, (seen.get(word) ?? 0) + 1);
  const words = [...tokens(p.mountain.name), ...tokens(slug)].concat(
    slug === "killington"
      ? [...seen].filter(([, n]) => n > 2).map(([w]) => w)
      : [],
  );
  return new Set([
    ...names
      .filter((n) => n.length > 1 && !n.every(generic))
      .map((n) => n.join(" ")),
    ...words.filter((w) => w.length > 3 && !generic(w)),
  ]);
}
test("no renderer file names a mountain, run, lift or place from any pack", () => {
  assert.ok(files.length > 15);
  assert.ok(slugs.includes("killington") && slugs.length > 1);
  const source = files.map((f) => [
    f,
    " " + tokens(readFileSync(root + f, "utf8")).join(" ") + " ",
  ]);
  const found = [];
  for (const slug of slugs)
    for (const name of fingerprints(slug))
      for (const [file, text] of source)
        if (text.includes(" " + name + " "))
          found.push(`${file} uses "${name}" from ${slug}`);
  assert.deepEqual(found, []);
});
test("no renderer file holds a coordinate, time zone or weather station", () => {
  for (const file of files) {
    const text = readFileSync(root + file, "utf8");
    assert.doesNotMatch(text, /America\/|gridpoints|stations\/K/, file);
    assert.doesNotMatch(text, /-?\b(4[0-9]|7[0-9])\.\d{4,}/, file);
  }
});
