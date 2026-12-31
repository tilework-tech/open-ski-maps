// The one peak that every map marks. OpenStreetMap often names the summit, but
// many maps have no named peak, or only a minor one on their flank. No DOM or WebGL.

/** A named peak this close to the top of the resort is that top, in meters. */
const BESIDE = 500,
  BELOW = 50;
/** A peak above the lifts is the summit of the resort up to this far away. */
const NEAR = 1000;
/** Two measurements of one summit can differ by this much. */
const AGREE = 15;
/** How far a peak on the map can be from the highest ground of its summit. */
const OFF = 40;
/** How far the pin may move uphill from the top lift or run. */
const CLIMB = 120;

/** The highest node of the elevation grid around a place. */
function highest(pack, x, z, reach) {
  const { dem, demScale, size, spacing, radius, elevation } = pack,
    node = (v) => Math.round((v + radius) / spacing),
    inside = (v) => Math.max(0, Math.min(size - 1, v));
  let best = -1,
    at = 0;
  for (let j = inside(node(z - reach)); j <= inside(node(z + reach)); j++)
    for (let i = inside(node(x - reach)); i <= inside(node(x + reach)); i++) {
      const k = j * size + i;
      if (dem[k] <= best) continue;
      const away = Math.hypot(
        i * spacing - radius - x,
        j * spacing - radius - z,
      );
      if (away > reach + spacing / 2) continue;
      best = dem[k];
      at = k;
    }
  // A place beyond the grid has no node near it.
  if (best < 0) return { x, z, elevation: elevation(x, z) };
  return {
    x: (at % size) * spacing - radius,
    z: Math.floor(at / size) * spacing - radius,
    elevation: best * demScale,
  };
}

/**
 * Where the resort is highest: at its upper weather point, if that has the right
 * height, or else at its highest lift or run.
 */
function top(pack) {
  const { trails, lifts, elevation, radius, mountain } = pack,
    { coordinates } = mountain.weather?.summit ?? {};
  if (Array.isArray(coordinates)) {
    const point = pack.project(coordinates),
      off = elevation(...point) - mountain.elevation.summit_m;
    if (point.every((v) => Math.abs(v) <= radius) && Math.abs(off) <= AGREE)
      return point;
  }
  let best = [0, 0],
    high = -Infinity;
  for (const { path } of [...trails, ...lifts])
    for (const [x, z] of path) {
      const here = elevation(x, z);
      if (here > high) [best, high] = [[x, z], here];
    }
  return best;
}

/** The words of a name that tell one mountain from another. */
const telling = (name) =>
  name
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(
      (word) =>
        word.length > 4 &&
        !/^(mountain|mount|resort|north|south|little|station)s?$/.test(word),
    );

/**
 * Measure the named peaks, and return the summit. When none of them is the
 * summit, that is a new place with the name of the mountain.
 */
export function findSummit(pack) {
  const { places, mountain } = pack,
    { summit_m } = mountain.elevation,
    [x, z] = top(pack),
    peaks = places.filter((p) => p.kind === "peak");
  for (const peak of peaks)
    peak.elevation_m = highest(pack, peak.x, peak.z, OFF).elevation;
  const away = (p) => Math.hypot(p.x - x, p.z - z),
    own = telling(mountain.name),
    namesake = (p) => telling(p.name).some((word) => own.includes(word)),
    // By preference, and the tallest of those that are equally good.
    [named] = [
      (p) => away(p) <= BESIDE && p.elevation_m >= summit_m - BELOW,
      (p) => namesake(p) && p.elevation_m >= summit_m - AGREE,
      (p) => away(p) <= NEAR && p.elevation_m >= summit_m - AGREE,
    ].flatMap((good) =>
      peaks.filter(good).sort((a, b) => b.elevation_m - a.elevation_m),
    );
  if (named) {
    // A grid cuts the tip off a sharp summit.
    if (summit_m - named.elevation_m <= AGREE)
      named.elevation_m = Math.max(named.elevation_m, summit_m);
    return named;
  }
  // The top lift can end a few steps below a crest. But where the highest ground
  // is as far as this looks, the slope goes on, and the resort ends on it.
  const crest = highest(pack, x, z, CLIMB),
    reached =
      crest.elevation <= summit_m + AGREE &&
      Math.hypot(crest.x - x, crest.z - z) < CLIMB - 2 * pack.spacing,
    point = reached ? [crest.x, crest.z] : [x, z];
  return {
    id: "resort-summit",
    type: "place",
    kind: "peak",
    name: mountain.name,
    /** Nobody named this place a peak. The map worked it out. */
    measured: true,
    description:
      "The highest point of the resort. The map data names no peak here, so its place is estimated.",
    point,
    x: point[0],
    z: point[1],
    y: 0,
    elevation_m: summit_m,
  };
}
