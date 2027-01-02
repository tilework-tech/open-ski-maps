import { json } from "./http.mjs";
import { contains, distance, rings } from "./geometry.mjs";

const servers = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];
export async function overpass(query) {
  let failure;
  for (const server of servers)
    try {
      const answer = await json(server, {
        body: new URLSearchParams({ data: query }),
        timeout: 200000,
        tries: 3,
      });
      // Overpass reports timeouts inside a normal answer.
      if (answer.remark) throw new Error("Overpass: " + answer.remark);
      return answer;
    } catch (error) {
      failure = error;
    }
  throw failure;
}
const box = ([west, south, east, north]) =>
  [south, west, north, east].map((v) => v.toFixed(5)).join();

export const resortQuery = (
  bounds,
) => `[out:json][timeout:120][bbox:${box(bounds)}];
(way["aerialway"];way["piste:grooming"="halfpipe"];way["man_made"="piste:halfpipe"];way["piste:type"~"downhill|snow_park|halfpipe"];relation["piste:type"~"downhill|snow_park|halfpipe"];way["landuse"="winter_sports"];relation["landuse"="winter_sports"];);out geom;`;

// An outline can only be cut at the edge of the map where all of it is known.
const rivers =
  '(relation["natural"="water"]["water"="river"];relation["waterway"="riverbank"];);out geom;';

export const mapQuery = (
  bounds,
) => `[out:json][timeout:180][bbox:${box(bounds)}];
(way["aerialway"];way["piste:grooming"="halfpipe"];way["man_made"="piste:halfpipe"];way["piste:type"];way["abandoned:piste:type"];way["landuse"="winter_sports"];relation["landuse"="winter_sports"];way["waterway"~"^(river|stream|canal|ditch)$"];way["natural"="water"];way["waterway"="riverbank"];way["building"];way["amenity"];way["tourism"~"^(alpine|wilderness)_hut$"];way["highway"];node["natural"="peak"];node["amenity"];node["shop"];node["tourism"];node["emergency"];);out geom;
(relation["natural"="water"]["water"!="river"];relation["piste:type"~"downhill|snow_park|halfpipe"];relation["route"~"hiking|ski|piste"]["name"];);out geom(${box(bounds)});
${rivers}`;

/** Only the water, in the same order as in `mapQuery`. */
export const waterQuery = (
  bounds,
) => `[out:json][timeout:180][bbox:${box(bounds)}];
(way["waterway"~"^(river|stream|canal|ditch|riverbank)$"];way["natural"="water"];);out geom;
relation["natural"="water"]["water"!="river"];out geom(${box(bounds)});
${rivers}`;

export const latLon = (g) => g && [g.lat, g.lon];
const gone = (t, active = false) =>
  ["abandoned", "disused", "demolished", "proposed", "construction"].some(
    (k) => !(active && k === "abandoned") && t[k] && t[k] !== "no",
  );
const carriers = new Set([
  "gondola",
  "cable_car",
  "mixed_lift",
  "chair_lift",
  "drag_lift",
  "t-bar",
  "j-bar",
  "platter",
  "rope_tow",
  "magic_carpet",
]);
export const isLift = (e, config) =>
  e.type === "way" &&
  carriers.has(e.tags?.aerialway) &&
  !gone(e.tags, config?.lifts?.[e.id]?.retired === false) &&
  e.geometry?.length > 1;
const pipeTag = (t) =>
  t["piste:grooming"] === "halfpipe" ||
  t.man_made === "piste:halfpipe" ||
  /(^|;)halfpipe(;|$)/.test(t["piste:type"]);
export const isDownhill = (t = {}) =>
  (/(^|;)(downhill|snow_park)(;|$)/.test(t["piste:type"]) || pipeTag(t)) &&
  !gone(t);

/** A shared park-and-pipe run does not locate the pipe itself. */
export function parkFlags(t) {
  const name = t["piste:name"] ?? t.name ?? "";
  if (
    pipeTag(t) ||
    (/\b(?:half|super)[ -]?pipe$/i.test(name) &&
      !/(?:&|\band\b|\/)\s*(?:half|super)[ -]?pipe$/i.test(name))
  )
    return { park: true, halfpipe: true };
  if (
    /(^|;)snow_park(;|$)/.test(t["piste:type"]) ||
    /^terrain park$/i.test(t.description) ||
    /\bterrain park$/i.test(name)
  )
    return { park: true };
  return {};
}

/** Some resorts put the piste tags on a relation around untagged ways. */
export function inheritPistes(elements) {
  const ways = new Map(
    elements.filter((e) => e.type === "way").map((e) => [e.id, e]),
  );
  for (const r of elements) {
    if (r.type !== "relation" || !isDownhill(r.tags)) continue;
    const { type, route, ...tags } = r.tags;
    if (type === "multipolygon") {
      // A pack outline cannot represent holes. Never fill them with park terrain.
      if (!parkFlags(tags).park || r.members.some((m) => m.role === "inner"))
        continue;
      const edges = r.members
        .filter((m) => m.type === "way" && m.geometry?.every(Boolean))
        .map((m) => m.geometry.map(latLon));
      for (const [i, outline] of rings(edges).entries()) {
        const id = "relation-" + r.id + (i ? "-" + i : "");
        ways.set(id, {
          type: "way",
          id,
          geometry: outline.map(([lat, lon]) => ({ lat, lon })),
          tags: { ...tags, area: "yes" },
        });
      }
      continue;
    }
    for (const m of r.members) {
      if (m.type !== "way" || !(m.geometry?.length > 1)) continue;
      const own = ways.get(m.ref);
      if (own?.tags?.["piste:type"]) continue;
      ways.set(m.ref, {
        type: "way",
        id: m.ref,
        geometry: own?.geometry ?? m.geometry,
        tags: { ...own?.tags, ...tags },
      });
    }
  }
  return [...elements.filter((e) => e.type !== "way"), ...ways.values()];
}

/**
 * Decide which runs and lifts belong to the resort: the config bbox, else the
 * OSM winter sports areas at the center plus whatever touches them, else every
 * lift and run that connects to the lift nearest the center.
 */
export function membership(config, frame, elements) {
  const line = (e) =>
    e.geometry.filter(Boolean).map((g) => frame.project(latLon(g)));
  if (config.bbox) {
    const [west, south, east, north] = config.bbox;
    return {
      by: "config bbox",
      has: (e) =>
        e.geometry.some(
          (g) =>
            g && g.lon > west && g.lon < east && g.lat > south && g.lat < north,
        ),
    };
  }
  const areas = elements
    .filter((e) => e.tags?.landuse === "winter_sports")
    .map((e) => ({
      name: e.tags.name ?? "",
      outlines:
        e.type === "way"
          ? [line(e)]
          : rings(
              e.members
                .filter((m) => m.role !== "inner" && m.geometry?.every(Boolean))
                .map((m) => line(m)),
            ),
    }));
  const inside = ({ outlines }, path) =>
    path.filter((p) => outlines.some((o) => contains(p, o))).length >=
    path.length / 2;
  const home = frame.project(config.center);
  const features = elements
    .filter(
      (e) => isLift(e, config) || (e.type === "way" && isDownhill(e.tags)),
    )
    .map((e) => ({ id: e.id, path: line(e), lift: isLift(e, config) }));
  const lifts = features.filter((f) => f.lift);
  // Nordic centers and villages can share the resort's name, so count lifts.
  const wanted = config.name.toLowerCase();
  const [area] = areas
    .filter(
      (a) =>
        a.name.toLowerCase().includes(wanted) ||
        a.outlines.some((o) => contains(home, o)),
    )
    .map((a) => ({
      ...a,
      lifts: lifts.filter((l) => inside(a, l.path)).length,
    }))
    .sort((a, b) => b.lifts - a.lifts);
  const touches = (a, b, reach) =>
    a.path.some((p) => b.path.some((q) => distance(p, q) < reach));
  const near = (f) => Math.min(...f.path.map((p) => distance(p, home)));
  let seeds, reach, by, rivals;
  if (area?.lifts) {
    seeds = features.filter((f) => inside(area, f.path));
    // Outlines often miss newer terrain, but a neighbor's own runs stay out.
    rivals = areas.filter((a) => a.name !== area.name);
    reach = 80;
    by = ("OSM winter sports area " + area.name).trim();
  } else {
    seeds = [...lifts].sort((a, b) => near(a) - near(b)).slice(0, 1);
    rivals = [];
    reach = 400;
    by = "lifts and runs connected to the center";
  }
  const members = new Set(seeds.map((f) => f.id)),
    queue = [...seeds],
    open = features.filter(
      (f) => !members.has(f.id) && !rivals.some((a) => inside(a, f.path)),
    );
  while (queue.length) {
    const f = queue.pop();
    for (const other of open)
      if (!members.has(other.id) && touches(f, other, reach)) {
        members.add(other.id);
        queue.push(other);
      }
  }
  return { by, has: (e) => members.has(e.id) };
}
