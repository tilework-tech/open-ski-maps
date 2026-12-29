import { contains } from "./geometry.js";

/** A run or lift further away than this, in meters, says little about a place. */
const BESIDE = 400;
/** The same for a named area, which is one point for a wide place. */
const AROUND = 1000;

function distance(x, z, [a, b], [c, d]) {
  const dx = c - a,
    dz = d - b,
    t = ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1),
    along = Math.max(0, Math.min(1, t));
  return Math.hypot(x - a - dx * along, z - b - dz * along);
}

/**
 * What a map point is near, as { name, away } with the distance in meters, or
 * null when nothing on the map is close. It names only what the pack names.
 */
export function whereabouts({ trails, lifts, mountain }, x, z) {
  const lines = [...trails, ...lifts].filter((f) => f.name && !f.retired);
  const around = lines.find((f) => f.area && contains([x, z], f.path));
  if (around) return { name: around.name, away: 0 };
  let best = null;
  const offer = (name, away, limit) => {
    if (away <= limit && !(best?.away <= away)) best = { name, away };
  };
  for (const { name, path } of lines)
    for (let i = 1; i < path.length; i++)
      offer(name, distance(x, z, path[i - 1], path[i]), BESIDE);
  if (!best)
    for (const { name, point } of mountain.areas)
      offer(name, Math.hypot(x - point[0], z - point[1]), AROUND);
  return best && { ...best, away: Math.round(best.away) };
}
