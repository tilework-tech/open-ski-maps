// Turn raw OpenStreetMap elements into pack layers. Pure: no network or files.
import {
  centroid,
  clip,
  contains,
  distance,
  nearestOnPath,
  ring,
  rings,
  same,
  simplify,
} from "./geometry.mjs";
import {
  inheritPistes,
  isDownhill,
  isLift,
  latLon,
  membership,
  parkFlags,
} from "./osm.mjs";
import { views } from "./view.mjs";
import { streamsLayer } from "./water.mjs";

const ODBL = "ODbL-1.0";
const yes = (v) => ["yes", "true", "1"].includes(v);
const omit = (o) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

const GRADES = ["novice", "easy", "intermediate", "advanced", "expert"];
const gradeOf = (tag) =>
  tag === "extreme" ? "expert" : GRADES.includes(tag) ? tag : null;
const gladed = (t) =>
  yes(t.gladed) ||
  t["piste:grooming"] === "glade" ||
  yes(t["piste:gladed"]) ||
  undefined;
const lighted = (t) => yes(t.lit) || yes(t["piste:lit"]) || undefined;

const numbers = {
  single: 1,
  double: 2,
  triple: 3,
  quad: 4,
  six: 6,
  sixer: 6,
  "6-pack": 6,
  "six-pack": 6,
  eight: 8,
};
/** The people that one chair or cabin holds, by the count or the name in OpenStreetMap. */
function recordedSeats(t) {
  const tagged = parseInt(t["aerialway:occupancy"]);
  if (tagged > 0) return tagged;
  const word = (t.name ?? "")
    .toLowerCase()
    .match(/\b(6-pack|six-pack|single|double|triple|quad|sixer|six|eight)\b/);
  return word ? numbers[word[1]] : undefined;
}
/** A common size for the 3D model when nobody recorded one. */
const usualSeats = (t) =>
  ({
    gondola: 8,
    cable_car: 60,
    mixed_lift: 6,
    "t-bar": 2,
    platter: 1,
    "j-bar": 1,
    rope_tow: 1,
    drag_lift: 1,
    magic_carpet: 1,
  })[t.aerialway] ?? 2;
function archetypeOf(t, seats) {
  if (t.aerialway === "cable_car") return "tram";
  if (t.aerialway === "gondola") return "gondola";
  if (t.aerialway === "magic_carpet") return "carpet";
  if (t.aerialway === "mixed_lift") return "chondola";
  if (t.aerialway !== "chair_lift") return "surface";
  const size = [8, 6, 4, 3, 2, 1].find((n) => seats >= n);
  if (yes(t["aerialway:bubble"]) && size >= 4) return "bubble-" + size;
  return {
    8: "eight",
    6: "six",
    4: "quad",
    3: "triple",
    2: "double",
    1: "single",
  }[size];
}
function minutesOf(t) {
  const value = t["aerialway:duration"];
  if (!value) return;
  const parts = value.split(":").map(Number);
  // OSM writes minutes, mm:ss or hh:mm:ss.
  const minutes =
    parts.length === 1
      ? parts[0]
      : parts.length === 2
        ? parts[0] + parts[1] / 60
        : parts[0] * 60 + parts[1] + parts[2] / 60;
  return minutes > 0 && minutes < 60 ? minutes : undefined;
}
const seatsFor = { eight: 8, six: 6, quad: 4, triple: 3, double: 2, single: 1 };
/**
 * Whether the seats of a lift are only a guess. A surface lift has none to count. In
 * the config, a chair model such as "six" names its seats, but "gondola" does not.
 */
const guessesSeats = (t, fix) =>
  !recordedSeats(t) &&
  !fix?.seats &&
  !(fix?.archetype in seatsFor) &&
  !/\d$/.test(fix?.archetype ?? "") &&
  !["surface", "carpet"].includes(fix?.archetype ?? archetypeOf(t, 2));
/**
 * Sets `seatsEstimated` on the lifts of a finished pack and gives the names of those
 * that have it. `tags` holds the OpenStreetMap tags by way ID, and `fixes` the lifts of
 * the config. Another count than the usual one was looked up, so it is no guess. A lift
 * that left OpenStreetMap keeps what its build said.
 */
export function markSeats(lifts, tags, fixes = {}) {
  for (const lift of lifts) {
    const t = tags.get(lift.id);
    if (!t) continue;
    if (guessesSeats(t, fixes[lift.id]) && lift.seats === usualSeats(t))
      lift.seatsEstimated = true;
    else delete lift.seatsEstimated;
  }
  return lifts.filter((l) => l.seatsEstimated).map((l) => l.name);
}
const FOOD = new Set([
  "restaurant",
  "cafe",
  "bar",
  "pub",
  "fast_food",
  "biergarten",
  "food_court",
]);
const servesFood = (t) =>
  (t.amenity ?? "").split(";").some((v) => FOOD.has(v.trim()));
// Bus stops, picnic roofs and the like. They give a skier no place to warm up.
const coldShelter =
  /public_transport|picnic|gazebo|pavilion|pergola|rock_shelter|sun_shelter|field_shelter|lean_to|parking|dugout|bomb|wildlife|shopping_cart|changing_rooms|smoking/;
const isPatrol = (t) =>
  t.emergency === "first_aid" ||
  t.amenity === "ski_patrol" ||
  /\bski patrol\b|\bfirst aid\b/i.test(t.name ?? "");
const isHut = (t) =>
  !isPatrol(t) &&
  (/^(alpine|wilderness)_hut$/.test(t.tourism ?? "") ||
    (t.amenity === "shelter" &&
      t.highway !== "bus_stop" &&
      !t.public_transport &&
      !coldShelter.test(t.shelter_type ?? "")));
const hosts =
  /hotel|motel|apartment|chalet|guest_house|hostel|house|residential/;
const sleeps = (t) => hosts.test((t.tourism ?? "") + (t.building ?? ""));
/** Whether skiers can go in, as far as OpenStreetMap says. */
const welcomes = (t) =>
  !/^(private|no)$/.test(t.access ?? "") &&
  !yes(t.disused) &&
  !yes(t.abandoned) &&
  t.seasonal !== "summer";
/** A name without accents and the words that two mappers write differently. */
function plainName(name) {
  const words = name
    .normalize("NFD")
    .replace(/\p{M}|['’]/gu, "")
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu);
  const own = words?.filter(
    (w) =>
      !/^(the|restaurant|ristorante|lodge|daylodge|hut|hutte|huette|rifugio|refuge|baita)$/.test(
        w,
      ),
  );
  return (own?.length ? own : (words ?? [name])).join(" ");
}

const liftNames = {
  tram: "Tram",
  gondola: "Gondola",
  carpet: "Magic carpet",
  surface: "Surface lift",
};

export function buildLayers({
  config,
  frame,
  elements: raw,
  streams = [],
  structures = [],
  elevation,
  slopeAt,
  flagsAt = () => 0,
  steepest,
}) {
  const warnings = [],
    elements = inheritPistes(raw);
  const line = (geometry) => geometry.map((g) => g && frame.project(latLon(g)));
  const whole = (path) => path.every((p) => p && frame.inside(p));
  const member = membership(config, frame, elements);
  const used = {
    trails: new Set(),
    lifts: new Set(),
    lodges: new Set(),
    places: new Set(),
    backcountry: new Set(),
    routes: new Set(),
  };
  function change(kind, keys, feature) {
    const table = config[kind] ?? {};
    for (const key of keys) {
      if (!(key in table)) continue;
      used[kind].add(key);
      if (table[key] === null) return null;
      const { coordinates, ...fields } = table[key];
      Object.assign(feature, fields);
      if (coordinates && kind === "lifts")
        feature.path = coordinates.map((c) => frame.project(c));
      else if (coordinates) feature.point = frame.project(coordinates);
    }
    return feature;
  }

  function profile(path) {
    let length = 0,
      steep = 0,
      nearCliff = false,
      high = -Infinity,
      low = Infinity;
    for (let i = 1; i < path.length; i++) {
      const [x, z] = path[i - 1],
        [u, v] = path[i],
        flat = Math.hypot(u - x, v - z),
        steps = Math.max(1, Math.ceil(flat / 6));
      length += Math.hypot(flat, elevation(u, v) - elevation(x, z));
      for (let j = 0; j <= steps; j++) {
        const a = x + ((u - x) * j) / steps,
          b = z + ((v - z) * j) / steps,
          h = elevation(a, b);
        high = Math.max(high, h);
        low = Math.min(low, h);
        steep = Math.max(steep, slopeAt(a, b));
        nearCliff ||= (flagsAt(a, b) & 8) > 0;
      }
    }
    return {
      length_m: Math.round(length),
      drop_m: Math.round(high - low),
      maxSlope_deg: Math.round(steep),
      nearCliff: nearCliff || undefined,
    };
  }
  const along = (path) => {
    const { length_m, drop_m, maxSlope_deg } = profile(path);
    return { length_m, drop_m, maxSlope_deg };
  };

  // Pieces of one run or route become one feature. Its ID stands for all of them.
  const joined = { trail: new Map(), offmap: new Map() };
  function join(type, from, into) {
    const pieces = joined[type];
    for (const [piece, id] of pieces) if (id === from) pieces.set(piece, into);
    pieces.set(from, into);
  }
  const ways = new Map(
    elements
      .filter((e) => e.type === "way" && e.geometry)
      .map((e) => [e.id, e]),
  );
  const former = new Set(config.formerWays);
  // A person may also decide that a run has no grade.
  const reviewed = (e) =>
    config.trails?.[e.id] && "difficulty" in config.trails[e.id];
  const trails = [],
    lifts = [],
    cuts = new Set();
  const areas = [];
  let cropped = 0;
  for (const e of ways.values()) {
    const t = e.tags ?? {};
    // A line that a person listed as a route needs no other decision.
    const route = config.routes?.[e.id];
    if (route && t["piste:difficulty"] === "freeride" && !reviewed(e)) continue;
    if (former.has(e.id) || t["abandoned:piste:type"] === "downhill") {
      cuts.add(e.id);
      continue;
    }
    if (!isDownhill(t) || !member.has(e)) continue;
    let path = line(e.geometry);
    if (yes(t.area) || (ring(path) && t.area !== "no" && !t.oneway)) {
      areas.push({ e, path });
      continue;
    }
    const grade = t["piste:difficulty"];
    const promoted = reviewed(e);
    if (grade === "freeride" && !promoted) {
      cuts.add(e.id);
      if (config.trails?.[e.id] !== null)
        warnings.push(
          `Freeride run ${e.id} (${t.name ?? "unnamed"}) went to backcountry. Review it, then set trails.${e.id}.difficulty or formerWays`,
        );
      else used.trails.add(String(e.id));
      continue;
    }
    if (!whole(path)) {
      if (config.trails?.[e.id] !== null) cropped++;
      path = clip(path, frame.radius).sort((a, b) => b.length - a.length)[0];
      if (!path) continue;
    }
    const feature = change("trails", [String(e.id)], {
      id: String(e.id),
      name: t.name ?? t["piste:name"] ?? "",
      difficulty: gradeOf(grade),
      path,
      glade: gladed(t),
      ...parkFlags(t),
      grooming:
        t["piste:type"] === "downhill" && grade !== "freeride" && !gladed(t)
          ? t["piste:grooming"] || "unknown"
          : "no",
      lit: lighted(t),
    });
    if (feature) trails.push(omit(feature));
  }
  // An area next to a line of the same name only shows how wide the run is.
  for (const { e, path } of areas) {
    const t = e.tags,
      name = t.name ?? t["piste:name"] ?? "",
      grade = gradeOf(t["piste:difficulty"]);
    // Many runs have both a line and an outline of how wide they are.
    const park = parkFlags(t);
    const lines = trails.filter(
      (run) =>
        !run.area &&
        (!park.park || (run.park && run.halfpipe === park.halfpipe)),
    );
    if (
      name
        ? lines.some((run) => run.name === name)
        : !park.park &&
          (!grade ||
            lines.some((run) => run.path.some((p) => contains(p, path))))
    )
      continue;
    if (!path.every(Boolean) || !whole(path)) {
      warnings.push(
        `Area ${e.id} (${name || "unnamed"}) crosses the edge of the terrain and is not drawn. Raise radius_m`,
      );
      continue;
    }
    if (t["piste:difficulty"] === "freeride" && !reviewed(e)) {
      if (config.trails?.[e.id] !== null)
        warnings.push(
          `Freeride area ${e.id} (${name}) is not drawn. Review it, then set trails.${e.id}.difficulty`,
        );
      else used.trails.add(String(e.id));
      continue;
    }
    const feature = change("trails", [String(e.id)], {
      id: String(e.id),
      name,
      difficulty: grade,
      path: ring(path) ? path : [...path, path[0]],
      area: true,
      ...park,
      glade: gladed(t),
      lit: lighted(t),
    });
    if (feature) trails.push(omit(feature));
  }
  if (cropped)
    warnings.push(
      cropped +
        " runs cross the edge of the terrain. Raise radius_m to show them whole",
    );
  // Chain pieces that continue the same run. Stop at a branch or a change of tags.
  for (const t of [...trails]) {
    if (!t.name || t.area || !trails.includes(t)) continue;
    for (const end of [true, false])
      for (;;) {
        const joint = t.path.at(end ? -1 : 0);
        const next = trails.filter(
          (u) =>
            u !== t &&
            !u.area &&
            [
              "name",
              "glade",
              "difficulty",
              "lit",
              "grooming",
              "park",
              "halfpipe",
            ].every((k) => u[k] === t[k]) &&
            same(u.path.at(end ? 0 : -1), joint),
        );
        if (next.length !== 1) break;
        const [u] = next;
        t.path = end
          ? t.path.concat(u.path.slice(1))
          : u.path.concat(t.path.slice(1));
        trails.splice(trails.indexOf(u), 1);
        join("trail", u.id, t.id);
      }
  }
  for (const t of trails) if (!t.area) Object.assign(t, along(t.path));

  for (const e of ways.values()) {
    if (!isLift(e, config) || !member.has(e)) continue;
    const t = e.tags;
    let path = line(e.geometry);
    // Some surface lifts are drawn as the loop of their rope. Keep the way up.
    if (
      /^(platter|t-bar|j-bar|rope_tow|drag_lift)$/.test(t.aerialway) &&
      same(path[0], path.at(-1))
    ) {
      const reach = path.map((p) => distance(path[0], p));
      path = path.slice(0, reach.indexOf(Math.max(...reach)) + 1);
    }
    // Cabin rails inside a station are tagged like lifts.
    if (t.aerialway !== "magic_carpet" && distance(path[0], path.at(-1)) < 40)
      continue;
    if (!whole(path)) {
      warnings.push(
        "Lift " + (t.name ?? e.id) + " leaves the terrain. Raise radius_m",
      );
      continue;
    }
    const id = String(e.id),
      fix = config.lifts?.[id],
      isEstimated = fix !== null && guessesSeats(t, fix),
      seats = recordedSeats(t) ?? usualSeats(t);
    if (isEstimated)
      warnings.push(
        `Lift ${id} (${t.name ?? "unnamed"}) has no seat count in OSM. Set lifts.${id}.seats`,
      );
    const feature = change("lifts", [id], {
      id,
      name: t.name ?? "",
      archetype: archetypeOf(t, seats),
      seats,
      seatsEstimated: isEstimated || undefined,
      path,
      surface: { "t-bar": "t-bar", "j-bar": "j-bar", rope_tow: "rope" }[
        t.aerialway
      ],
    });
    if (!feature) continue;
    ({ path } = feature);
    if (elevation(...path[0]) > elevation(...path.at(-1)) + 3) path.reverse();
    // A corrected model implies its seat count, and a corrected count its model.
    if (fix?.archetype && !fix.seats)
      feature.seats = +(
        /\d$/.exec(fix.archetype)?.[0] ??
        seatsFor[fix.archetype] ??
        feature.seats
      );
    else if (fix?.seats && !fix.archetype)
      feature.archetype = archetypeOf(t, fix.seats);
    // The carrier comes from the OSM tag, which a corrected model can contradict.
    if (feature.archetype === "carpet") delete feature.surface;
    // After the corrections, because a new seat count changes the lift's speed.
    feature.detachable ??=
      /express|high[- ]speed|flyer|detachable/i.test(feature.name) ||
      yes(t["aerialway:detachable"]) ||
      yes(t.detachable) ||
      feature.seats >= 6 ||
      undefined;
    feature.name ||= liftNames[feature.archetype] ?? "Chairlift";
    const { length_m } = profile(path);
    // From the lower station to the highest point. A cable can cross a valley.
    const heights = path.map((p) => elevation(...p)),
      rise = Math.max(...heights) - Math.min(heights[0], heights.at(-1));
    const speed =
      feature.archetype === "carpet"
        ? 0.7
        : feature.archetype === "tram"
          ? 8
          : feature.archetype === "gondola"
            ? 5.5
            : feature.detachable && feature.archetype !== "surface"
              ? 5
              : 2.3;
    // The tag times the ride on the line that OpenStreetMap has.
    const minutes =
      feature.minutes ?? (fix?.coordinates ? undefined : minutesOf(t));
    lifts.push(
      omit({
        ...feature,
        rise_m: Math.round(rise),
        minutes: +(minutes ?? length_m / (60 * speed)).toFixed(1),
        estimated: minutes ? undefined : true,
      }),
    );
  }

  const backcountry = offmap();
  function offmap() {
    const names = new Map(),
      extra = new Map();
    for (const e of elements) {
      if (
        e.type !== "relation" ||
        !/hiking|ski|piste/.test(e.tags?.route ?? "")
      )
        continue;
      const wanted = config.corridors?.[e.id];
      const touring =
        /ski|piste/.test(e.tags.route) &&
        !isDownhill(e.tags) &&
        !/nordic/.test(e.tags["piste:type"] ?? "nordic");
      if (!wanted && !touring) continue;
      for (const m of e.members) {
        if (m.type !== "way" || !m.geometry?.some(Boolean)) continue;
        if (!ways.has(m.ref))
          extra.set(m.ref, { id: m.ref, geometry: m.geometry, tags: {} });
        if (!names.has(m.ref)) names.set(m.ref, wanted ?? e.tags.name);
      }
    }
    const unpaved = new Set([
      "dirt",
      "gravel",
      "ground",
      "unpaved",
      "fine_gravel",
      "compacted",
      "earth",
      "grass",
      "rock",
    ]);
    const runs = new Set([
      ...trails.map((f) => f.id),
      ...joined.trail.keys(),
      ...lifts.map((f) => f.id),
    ]);
    const number = (f) => parseInt(f.id.replace("route-", ""));
    const out = [];
    for (const { id, geometry, tags: t = {} } of [
      ...ways.values(),
      ...extra.values(),
    ]) {
      const tour = t["piste:type"]?.split(";").includes("skitour");
      const road =
        t.highway === "track" ||
        (["service", "unclassified"].includes(t.highway) &&
          !["driveway", "parking_aisle"].includes(t.service) &&
          unpaved.has(t.surface));
      const listed = config.routes?.[id];
      if (config.reviewedRoutesOnly && !listed) continue;
      if (listed) used.routes.add(String(id));
      const walked = names.has(id) && !tour && t.highway === "path";
      const kind = cuts.has(id)
        ? "cut"
        : listed
          ? (listed.kind ?? "hike")
          : walked
            ? "hike"
            : tour || names.has(id)
              ? "tour"
              : road && !t["piste:type"]
                ? "track"
                : null;
      if (!kind) continue;
      // A tour up a run uses the same way, but IDs are unique across layers.
      const own = (runs.has(String(id)) ? "route-" : "") + id;
      if (own !== String(id)) join("offmap", String(id), own);
      const name =
        listed?.name ??
        names.get(id) ??
        t.name ??
        {
          cut: "",
          tour: "Ski tour",
          hike: "Hiking route",
          track: t.highway === "track" ? "Forest track" : "Unpaved road",
        }[kind];
      for (const [i, piece] of clip(line(geometry), frame.radius).entries())
        out.push({
          id: own + (i ? "-" + i : ""),
          name,
          kind,
          path: kind === "track" ? simplify(piece, 1.5) : piece,
          access: t.access,
          area: (kind === "tour" && yes(t.area) && ring(piece)) || undefined,
          ...((listed || names.has(id) || (tour && t.name)) && {
            corridor: true,
          }),
        });
    }
    // Join touching pieces of one named corridor into a single line.
    for (const f of [...out]) {
      if (!f.corridor || !out.includes(f)) continue;
      for (const start of [true, false])
        for (;;) {
          const end = f.path.at(start ? 0 : -1);
          const next = out.filter(
            (o) =>
              o !== f &&
              o.corridor &&
              o.name === f.name &&
              o.access === f.access &&
              (same(o.path[0], end) || same(o.path.at(-1), end)),
          );
          if (next.length !== 1) break;
          const [o] = next;
          if (!same(o.path.at(start ? -1 : 0), end)) o.path.reverse();
          f.path = start
            ? [...o.path.slice(0, -1), ...f.path]
            : [...f.path, ...o.path.slice(1)];
          const [keep, gone] =
            number(o) < number(f) ? [o.id, f.id] : [f.id, o.id];
          f.id = keep;
          join("offmap", gone, keep);
          if (o.kind === "hike") f.kind = "hike";
          out.splice(out.indexOf(o), 1);
        }
    }
    for (const { coordinates, ...marker } of config.markers ?? [])
      out.push({ ...marker, point: frame.project(coordinates) });
    return out
      .map(({ corridor, ...f }) =>
        change(
          "backcountry",
          [
            ...[...joined.offmap]
              .filter(([, id]) => id === f.id)
              .map(([p]) => p),
            f.id,
          ],
          f,
        ),
      )
      .filter(Boolean)
      .map((f) => {
        // Where people ski, warn about the ground. An outline shows no line.
        if (!["tour", "cut"].includes(f.kind) || !f.path || f.area) return f;
        const { maxSlope_deg, nearCliff } = profile(f.path);
        return { ...f, maxSlope_deg, nearCliff };
      })
      .map(omit);
  }

  const ends = lifts.flatMap((l) => [l.path[0], l.path.at(-1)]);
  const toLift = (p) => Math.min(Infinity, ...ends.map((q) => distance(p, q)));
  const toTrail = (p) =>
    Math.min(
      Infinity,
      ...trails.map(({ area, path }) =>
        area && contains(p, path) ? 0 : nearestOnPath(p, path),
      ),
    );
  const toResort = (p) =>
    Math.min(
      Infinity,
      ...[...lifts, ...trails].map((f) => nearestOnPath(p, f.path)),
    );

  const footprints = [];
  for (const e of ways.values()) {
    if (!e.tags?.building || e.geometry.length < 4) continue;
    const path = line(e.geometry);
    if (!path.every((p) => p && frame.inside(p, 100))) continue;
    footprints.push({ e, path, point: centroid(path) });
  }
  for (const { id, outline } of structures) {
    const path = outline.map(([lon, lat]) => frame.project([lat, lon]));
    footprints.push({ e: { id, tags: {} }, path, point: centroid(path) });
  }
  const spots = elements
    .filter(
      (e) =>
        e.tags &&
        (e.type === "node" ||
          // A road, lift or run is a line. "Ski Patrol" in its name marks no post.
          (e.type === "way" &&
            !e.tags.highway &&
            !isLift(e, config) &&
            !isDownhill(e.tags))),
    )
    .map((e) => ({
      e,
      t: e.tags,
      point:
        e.type === "node"
          ? frame.project([e.lat, e.lon])
          : centroid(line(e.geometry).filter(Boolean)),
    }))
    .filter(({ point }) => frame.inside(point, 100));
  // Shops, hotels and restaurants stand close together in a town, not on a slope.
  const trade = spots
    .filter(
      ({ t }) =>
        t.shop ||
        servesFood(t) ||
        (t.tourism && sleeps({ tourism: t.tourism })),
    )
    .map(({ point }) => point);
  const inTown = (p) => trade.filter((q) => distance(p, q) < 150).length >= 10;
  const inHotel = (p, t) =>
    !isHut(t) &&
    (sleeps(t) ||
      footprints.some(({ e, path }) => sleeps(e.tags) && contains(p, path)));
  /**
   * Whether skiers reach a place from the snow. On a slope, a short walk is fine. In a
   * town or a hotel, only what stands at the lift or the run belongs to the mountain.
   */
  function onMountain(p, t) {
    const lift = toLift(p),
      trail = toTrail(p);
    if (lift >= 200 && trail >= 150) return false;
    const town = inTown(p),
      hotel = inHotel(p, t);
    if (!town && !hotel) return true;
    return Math.min(lift, trail) < (town && hotel ? 50 : 75);
  }
  const lodgeName =
    /\b(base|day|ski|summit|mid|peak|mountain)\W?(lodge|station|house|center|centre)\b|\blodge\b|\bwarming hut\b|\bskier services\b|\bclubhouse\b/i;
  const stay = (t) =>
    sleeps(t) ||
    /\b(condo|condominium|inn|hotel|village)\b/i.test(t.name ?? "");
  const lodges = [],
    named = { ...config.lodges },
    // The plain names of each lodge, in OpenStreetMap and on the map.
    called = new Map(),
    walls = new Map(),
    huts = new Set();
  const atLodge = (name, point) =>
    lodges.some(
      (l) =>
        distance(l.point, point) < 100 && called.get(l.id).has(plainName(name)),
    );
  const outlined = new Set(footprints.map(({ e }) => e.id));
  // Of two entries for one place, the one that the config lists by ID goes first.
  const listedFirst = (list, table) =>
    list.sort((a, b) => !!table?.[b.e.id] - !!table?.[a.e.id]);
  const sites = [
    ...footprints,
    ...spots
      .filter(({ e, t }) => isHut(t) && !outlined.has(e.id))
      .map(({ e, point }) => ({ e, path: [], point })),
  ];
  listedFirst(sites, config.lodges);
  for (const { e, path, point } of sites) {
    const t = e.tags,
      keys = [String(e.id), t.name].filter(Boolean),
      listed = keys.some((k) => named[k]);
    const around = () =>
      spots.filter(
        ({ point: q }) => distance(q, point) < 45 || contains(q, path),
      );
    const hut = isHut(t) && t.name && welcomes(t) && onMountain(point, t);
    const found =
      hut ||
      (lodgeName.test(t.name ?? "") &&
        !stay(t) &&
        (toLift(point) < 200 ||
          (around().some(({ t }) => servesFood(t)) && onMountain(point, t))));
    if (!listed && !found) {
      for (const k of keys) if (k in (config.lodges ?? {})) used.lodges.add(k);
      continue;
    }
    if (listed && keys.every((k) => used.lodges.has(k))) continue;
    if (isHut(t) && !named[e.id] && atLodge(t.name ?? "", point)) continue;
    const amenities = [
      ...new Set(
        around()
          .filter(({ t }) => t.amenity || t.shop)
          .map(({ t }) => t.amenity ?? "shop:" + t.shop)
          .filter((v) => v !== "parking"),
      ),
    ];
    const feature = change("lodges", keys, {
      id: String(e.id),
      name: t.name ?? "Lodge",
      point,
      url: /^https?:/.test(t.website ?? "") ? t.website : undefined,
      amenities: amenities.length ? amenities : undefined,
    });
    if (!feature) continue;
    lodges.push(omit(feature));
    called.set(
      feature.id,
      new Set([feature.name, t.name ?? feature.name].map(plainName)),
    );
    walls.set(feature.id, path);
    if (isHut(t)) huts.add(feature.id);
  }

  const places = [],
    // What OpenStreetMap calls a place that the config renames.
    mapped = new Map();
  const taken = (name) => lodges.some((l) => l.name === name);
  function place(id, name, kind, point, more = {}) {
    if (
      (kind !== "peak" && taken(name)) ||
      lodges.some((l) => l.id === id) ||
      places.some(
        (p) =>
          p.name === name && p.kind === kind && distance(p.point, point) < 80,
      )
    )
      return;
    const feature = change("places", [id, name], {
      id,
      name,
      kind,
      point,
      ...more,
    });
    if (!feature) return;
    places.push(omit(feature));
    mapped.set(feature.id, name);
  }
  const listedPlace = (t, e) =>
    config.places?.[t.name] || config.places?.[e.id];
  const sameFood = (name, point) =>
    places.some(
      (p) =>
        p.kind === "food" &&
        distance(p.point, point) < 100 &&
        [p.name, mapped.get(p.id)].some(
          (n) => plainName(n) === plainName(name),
        ),
    );
  for (const { e, t, point } of listedFirst(spots, config.places)) {
    const id = String(e.id);
    // An entry may remove what the rules leave out anyway.
    for (const key of [id, t.name])
      if (config.places?.[key] === null && !lodges.some((l) => l.id === id))
        used.places.add(key);
    if (
      t.natural === "peak" &&
      t.name &&
      (listedPlace(t, e) || toResort(point) < 600)
    )
      place(id, t.name, "peak", point);
    else if (isPatrol(t)) {
      const lodge = lodges.find((l) => distance(l.point, point) < 60);
      if (toResort(point) < 400)
        place(id, t.name ?? "First aid · Ski patrol", "patrol", point, {
          lodge: lodge?.id,
        });
    } else if (
      t.name &&
      (listedPlace(t, e) ||
        (servesFood(t) &&
          welcomes(t) &&
          onMountain(point, t) &&
          !atLodge(t.name, point) &&
          !sameFood(t.name, point)))
    )
      place(id, t.name, "food", point);
  }
  // Config entries that OSM does not have.
  for (const [name, entry] of Object.entries(config.places ?? {}))
    if (
      entry &&
      !used.places.has(name) &&
      entry.kind &&
      (entry.coordinates || entry.lodge)
    )
      place(
        name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        name,
        entry.kind,
        entry.coordinates ? frame.project(entry.coordinates) : [0, 0],
      );
  for (const p of places)
    if (p.lodge) {
      const host = lodges.find((l) => [l.id, l.name].includes(p.lodge));
      if (host) Object.assign(p, { lodge: host.id, point: host.point });
      else warnings.push("Place " + p.name + " names unknown lodge " + p.lodge);
    }

  // The label of a lodge covers the restaurants in it, so its card names them.
  for (const l of lodges) {
    const inside = places.filter(
      (p) =>
        p.kind === "food" &&
        (p.lodge ? p.lodge === l.id : contains(p.point, walls.get(l.id))),
    );
    if (inside.length) l.dining ??= inside.map((p) => p.name).join(" · ");
  }

  // A hut keeps the usual height, because few are as tall as a base lodge.
  const lodgeAt = (point) =>
    lodges.some((l) => !huts.has(l.id) && distance(l.point, point) < 20);
  // Towns can hold thousands of houses, and each costs the viewer memory.
  const buildings = footprints
    .filter(({ point }) => toResort(point) < 1000)
    .map(({ e, path, point }) =>
      omit({
        name: e.tags.name,
        height_m: lodgeAt(point) ? 22 : undefined,
        path: simplify(path, 0.7),
        model: config.lodgeModels?.includes(String(e.id))
          ? String(e.id)
          : undefined,
      }),
    );

  const wanted = config.roads && new Set(config.roads);
  const bases = [...lodges.map((l) => l.point), ...lifts.map((l) => l.path[0])];
  const roads = [];
  for (const e of ways.values()) {
    const t = e.tags ?? {};
    const access =
      /^(trunk|primary|secondary|tertiary|unclassified)$/.test(
        t.highway ?? "",
      ) &&
      (/^(trunk|primary)$/.test(t.highway) ||
        bases.some(
          (b) => nearestOnPath(b, line(e.geometry).filter(Boolean)) < 700,
        ));
    if (wanted ? !(t.highway && wanted.has(t.name)) : !access) continue;
    for (const path of clip(line(e.geometry), frame.radius))
      roads.push(omit({ name: t.name ?? t.ref, path: simplify(path, 1) }));
  }

  for (const [kind, seen] of Object.entries(used))
    for (const key of Object.keys(config[kind] ?? {}))
      if (
        !seen.has(key) &&
        !(kind === "places" && config.places[key]?.coordinates) &&
        !(kind === "trails" && cuts.has(+key))
      )
        warnings.push(`config ${kind}.${key} matches nothing in OpenStreetMap`);
  if (!lifts.length) warnings.push("No lifts found");
  if (!trails.length) warnings.push("No runs found");

  const layer = (features, extra = {}) => ({
    license: ODBL,
    source: "OpenStreetMap contributors",
    ...extra,
    features,
  });
  return {
    trails: layer(trails),
    lifts: layer(lifts),
    backcountry: layer(backcountry),
    lodges: {
      license: ODBL,
      source: [
        "OpenStreetMap contributors",
        ...structures.map(
          ({ id }) =>
            "ORNL USA Structures · BUILD_ID " + id.replace("lodge-ornl-", ""),
        ),
      ].join(" · "),
      lodges,
      places,
      buildings,
    },
    streams: streamsLayer({
      elements,
      streams,
      frame,
      channels: config.channels,
    }),
    roads: layer(roads),
    view: views({
      config,
      frame,
      trails,
      lifts,
      lodges,
      places,
      elevation,
      steepest,
    }),
    resortBy: member.by,
    /** Point a note at the feature that now holds its piece. */
    follow: (note) =>
      joined[note.targetType]?.has(note.targetId)
        ? {
            ...note,
            targetId: joined[note.targetType].get(note.targetId),
          }
        : note,
    warnings,
  };
}
