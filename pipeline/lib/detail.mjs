import { DETAIL } from "../../engine/pack.js";

/** Tiles that reach this close to a run or a lift get streamed ground, in meters. */
const NEAR = 150;

/** The tiles of 1 m ground around the runs and lifts of a pack, as [i, j]. */
export function detailTiles({ mountain, trails, lifts }) {
  const { radius_m: radius } = mountain,
    { tile } = DETAIL,
    across = Math.floor((2 * radius) / tile),
    found = new Set();
  for (const { path } of [...trails.features, ...lifts.features])
    for (let k = 0; k < path.length; k++) {
      const [a, b] = path[Math.max(0, k - 1)],
        [c, d] = path[k],
        steps = Math.max(1, Math.ceil(Math.hypot(c - a, d - b) / 50));
      for (let s = 0; s <= steps; s++) {
        const x = a + ((c - a) * s) / steps + radius,
          z = b + ((d - b) * s) / steps + radius;
        for (const u of [-NEAR, NEAR])
          for (const v of [-NEAR, NEAR])
            found.add(
              Math.floor((x + u) / tile) + "-" + Math.floor((z + v) / tile),
            );
      }
    }
  return [...found]
    .map((key) => key.split("-").map(Number))
    .filter((at) => at.length === 2 && at.every((v) => v >= 0 && v < across))
    .sort((a, b) => a[1] - b[1] || a[0] - b[0]);
}

/**
 * Hand the streamed ground of an earlier build to a new one. The tiles hold
 * heights above the sea and count from the corner of the terrain, so they fit as
 * long as that stays. Returns what somebody should know.
 */
export function keepDetail(pack, before) {
  const { detail, projection, radius_m } = before?.mountain ?? {};
  if (!detail) return [];
  if (
    radius_m !== pack.mountain.radius_m ||
    JSON.stringify(projection) !== JSON.stringify(pack.mountain.projection)
  )
    return [
      "The terrain moved, so its streamed ground is gone. Run npm run detail again",
    ];
  pack.mountain.detail = detail;
  pack.tiles = before.tiles;
  return [];
}
