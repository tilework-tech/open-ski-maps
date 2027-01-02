// Streams, rivers and lakes as features of a pack. Pure: no network or files.
import {
  clip,
  distance,
  nearestOnPath,
  ring,
  rings,
  same,
  simplify,
} from "./geometry.mjs";
import { latLon } from "./osm.mjs";

const omit = (o) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const LINES = ["river", "stream", "canal", "ditch"],
  AREAS = ["lake", "pond", "reservoir", ...LINES];
/** A line this close to another, in meters, is the same water. */
const COPY = 25,
  /** What a second survey adds has to be at least this long, in meters. */
  SHORTEST = 60,
  STEP = 10;

/** A width in OpenStreetMap, in meters. Feet and inches look like 6'6". */
function width(text = "") {
  const feet = text.match(/^(\d+(?:\.\d+)?)'(?:\s*(\d+(?:\.\d+)?)")?$/),
    plain = text.match(/^(\d+(?:\.\d+)?)\s*(m|km|ft)?$/);
  const meters = feet
    ? (+feet[1] + (feet[2] ?? 0) / 12) * 0.3048
    : plain
      ? plain[1] * ({ km: 1000, ft: 0.3048 }[plain[2]] ?? 1)
      : 0;
  const rounded = +meters.toFixed(1);
  return rounded > 0 && rounded <= 500 ? rounded : undefined;
}
const set = (tag) => !!tag && tag !== "no";
/** What the tags say about a line of water. */
const about = (t) => ({
  name: t.name,
  kind: t.waterway,
  width_m: width(t.width) ?? width(t.est_width),
  // A season here is one that has water. Ski maps show the winter.
  intermittent:
    t.intermittent === "yes" ||
    (set(t.seasonal) && !t.seasonal.includes("winter")) ||
    undefined,
  underground:
    set(t.tunnel) || set(t.covered) || t.location === "underground"
      ? true
      : undefined,
});

/** The part of an outline inside the square of half-side `r`, closed again. */
function trim(outline, r) {
  if (!ring(outline) || !outline.every(Boolean)) return [];
  let path = outline.slice(0, -1);
  for (const [axis, side] of [
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
  ]) {
    const out = (p) => p[axis] * side - r,
      kept = [];
    path.forEach((b, i) => {
      const a = path.at(i - 1);
      if (out(a) > 0 !== out(b) > 0) {
        const t = out(a) / (out(a) - out(b));
        kept.push(a.map((v, k) => Math.round(v + (b[k] - v) * t)));
      }
      if (out(b) <= 0) kept.push(b);
    });
    path = kept;
  }
  path = path.filter((p, i) => !i || !same(p, path[i - 1]));
  return path.length > 2 ? [...path, path[0]] : [];
}
/** The stretches of a line that no other line shows already. */
function missing(path, known) {
  const points = [path[0]];
  for (let i = 1; i < path.length; i++) {
    const [[x, z], [u, v]] = [path[i - 1], path[i]],
      n = Math.ceil(distance(path[i - 1], path[i]) / STEP);
    for (let k = 1; k <= n; k++)
      points.push([x + ((u - x) * k) / n, z + ((v - z) * k) / n]);
  }
  const beside = points.map((p) =>
      known.find((line) => nearestOnPath(p, line) < COPY),
    ),
    parts = [];
  for (let i = 0; i < points.length; i++) {
    if (beside[i]) continue;
    const from = i;
    while (i < points.length && !beside[i]) i++;
    const part = points.slice(from, i);
    if (distance(part[0], part.at(-1)) < SHORTEST) continue;
    // It still has to meet the water that it comes from or flows into.
    if (beside[from - 1]) part.unshift(meet(part[0], beside[from - 1]));
    if (beside[i]) part.push(meet(part.at(-1), beside[i]));
    parts.push(part.map((p) => p.map(Math.round)));
  }
  return parts;
}
/** The place on a line that is closest to a point. */
function meet([x, z], line) {
  let best = [Infinity];
  for (let i = 1; i < line.length; i++) {
    const [[a, b], [c, d]] = [line[i - 1], line[i]],
      [u, v] = [c - a, d - b],
      t = Math.max(
        0,
        Math.min(1, ((x - a) * u + (z - b) * v) / (u * u + v * v || 1)),
      ),
      at = [a + u * t, b + v * t],
      away = distance(at, [x, z]);
    if (away < best[0]) best = [away, at];
  }
  return best[1];
}

/**
 * `elements` come from OpenStreetMap. `streams` come from a second survey, which
 * often traced the same water. Drawn twice, it would look like two streams.
 */
export function waterLayer({ elements, streams, frame }) {
  const line = (geometry) => geometry.map((g) => g && frame.project(latLon(g))),
    water = [];
  for (const e of elements) {
    // A fountain can be a single point.
    if (e.type === "node") continue;
    const t = e.tags ?? {},
      bank = t.waterway === "riverbank";
    if (t.natural === "water" || bank) {
      const kind =
        bank || LINES.includes(t.water)
          ? "river"
          : AREAS.find((kind) => kind === t.water);
      const outlines =
        e.type === "way"
          ? [line(e.geometry)]
          : rings(
              e.members
                .filter((m) => m.role !== "inner" && m.geometry?.every(Boolean))
                .map((m) => line(m.geometry)),
            );
      for (const outline of outlines) {
        const path = trim(outline, frame.radius);
        if (ring(path))
          water.push(
            omit({ name: t.name, kind, lake: true, path: simplify(path, 2) }),
          );
      }
    } else if (e.type === "way" && LINES.includes(t.waterway))
      for (const path of clip(line(e.geometry), frame.radius))
        water.push(omit({ ...about(t), path: simplify(path, 2) }));
  }
  const known = water.filter((w) => !w.lake).map((w) => w.path);
  for (const { name, coordinates } of streams)
    for (const path of clip(
      coordinates.map(([lon, lat]) => frame.project([lat, lon])),
      frame.radius,
    ))
      for (const part of missing(path, known))
        water.push(
          omit({
            name: name || undefined,
            kind: / River$/.test(name) ? "river" : "stream",
            path: simplify(part, 2),
          }),
        );
  return water;
}
/**
 * The same as the layer of a pack, with its license and where it came from. Without
 * `channels` it leaves out what the water is like, and the map draws plain streams.
 */
export function streamsLayer({ channels, ...input }) {
  const features = waterLayer(input);
  return {
    license: "ODbL-1.0",
    source: input.streams.length
      ? "OpenStreetMap contributors and USGS 3DHP"
      : "OpenStreetMap contributors",
    features: channels
      ? features
      : features.map(({ name, lake, path }) => omit({ name, lake, path })),
  };
}
