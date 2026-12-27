/**
 * Replace part of a three.js shader. A plain `replace` does nothing when an
 * upgrade renames the target, and the map would lose the effect without a word.
 */
export function swap(source, target, replacement) {
  if (!source.includes(target))
    throw new Error("three.js shader has changed: " + target);
  return source.replace(target, () => replacement);
}
