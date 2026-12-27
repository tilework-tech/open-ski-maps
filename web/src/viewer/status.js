import { scene } from "./data";
export const statusSource = "sample-until-resort-feed";
function seedFor(feature) {
  let seed = 0;
  for (const c of feature.name || String(feature.id))
    seed = (Math.imul(seed, 31) + c.charCodeAt(0)) >>> 0;
  return seed;
}
export function closed(f, previous) {
  if (f.historical) return true;
  if (f.lit && !f.seats) return false;
  if (f.demoClosed) return !!f.demoClosed[+previous];
  if (f.seats && scene.closures)
    return scene.closures[+previous].includes(f.name);
  return (seedFor(f) + (previous ? 2 : 4)) % 5 === 0;
}
export const trailVisible = (f, previous, all) => all || !closed(f, previous);
export function wait(f, previous) {
  if (closed(f, previous)) return null;
  if (f.type === "magic_carpet") return previous ? 3 : 1;
  if (f.wait) return f.wait[+previous];
  return (seedFor(f) + (previous ? 5 : 0)) % 16;
}
export const queueSide = (lift) => lift.queueSide ?? 1;
