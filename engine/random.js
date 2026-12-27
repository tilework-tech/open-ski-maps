/** Seeded numbers from 0 to 1, so forests and skies repeat exactly. */
export function random(seed = 2345) {
  return () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
