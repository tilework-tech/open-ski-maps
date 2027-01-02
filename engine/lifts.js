import { LANE, approaches, housed, spread } from "./approach.js";
import { PEOPLE, connect, passengers, platforms } from "./passengers.js";
import { SWAY, corral } from "./corral.js";
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { constant, details, geometry, numberPlates } from "./astra/models.js";
import { show, paintAt } from "./instances.js";
import { distance } from "./navigation.js";
import { liftLines } from "./liftlines.js";
import { OPEN, picker } from "./lift-pick.js";
import { rampGeometry } from "./ramps.js";
import { trim } from "./lift-trim.js";
import { haulRopes } from "./lift-cables.js";
import { hardware, liftLight, crevices } from "./lift-light.js";
import { caster, disc, patches, tint } from "./shades.js";

// The map exaggerates lift dimensions and speed to read at resort scale.
// Astra models face +X. The 3 m lane offset is measured from the tower center.
const scale = 3.6;
const lane = LANE;
const blue = 0x102449;
const white = new T.Color(0xffffff);
// Between these distances, in meters, the close model of a part dissolves into
// the middle one, and that into the distant one. Large parts keep their detail
// longest.
const STATION = [
    // Finish the hardware and deck fades before the close station appears.
    [575, 850],
    [1400, 1800],
  ],
  LANDING = [
    [420, 560],
    [850, 1100],
  ],
  HARDWARE = [
    [310, 430],
    [850, 1100],
  ];
// No part of a model is farther than this from its place.
const MARGIN = 120;
// Passengers can show while their carrier or pad is within this distance.
const BESIDE = PEOPLE[1] + 80;
/** From 1 when `squared` is a distance within `near` to 0 beyond `far`. */
function closeness(squared, band) {
  const near = band[0],
    far = band[1];
  if (squared >= far * far) return 0;
  if (squared <= near * near) return 1;
  return 1 - T.MathUtils.smoothstep(Math.sqrt(squared), near, far);
}
/** How much of each tier is gone, nearest first. A value of 1 hides it.
 * The two tiers in a transition share a complementary dissolve in models.js. */
function tiers(p, viewer, bands, gone) {
  const squared = p.distanceToSquared(viewer);
  if (squared >= bands[1][1] ** 2) {
    gone[0] = gone[1] = 1;
    gone[2] = -0;
    return;
  }
  const near = closeness(squared, bands[0]),
    middle = near > 0 ? 1 : closeness(squared, bands[1]);
  gone[0] = 1 - near;
  gone[1] = near === 1 ? 1 : near > 0 ? -near : 1 - middle;
  gone[2] = middle === 1 ? 1 : -middle;
}
// The shade of a carrier shrinks away between these distances.
const SHADE = [620, 900];
/** How wide a mast is for its shadow, in meters. */
const MAST = 4.6;
/**
 * A tower for its shadow, one meter high. Masts are thinner than a texel of the
 * shadow map, which would leave dots.
 */
const mast = () =>
  mergeGeometries([
    new T.BoxGeometry(MAST, 1, MAST).translate(0, -0.5, 0),
    new T.BoxGeometry(MAST, 0.09, 2 * lane + 5).translate(0, -0.03, 0),
  ]);
/** The most patches of shade below carriers and passengers at once. */
const SHADED = 320;
const pos = new T.Vector3();

function heading(a, b) {
  return -Math.atan2(b.z - a.z, b.x - a.x);
}

/** A station that moved this close to a tower stands in its place. */
const ROOM = 42;
/** `shifts` is how far to move the stations at both ends along the line. */
function layout(lift, height, shared, shifts) {
  const carpet = lift.archetype === "carpet" || lift.surface === "rope";
  let stations = [];
  lift.path.forEach(([x, z], i) => {
    if (i && x === lift.path[i - 1][0] && z === lift.path[i - 1][1]) return;
    const top =
      i === 0 || i === lift.path.length - 1 || lift.skipTowers?.includes(i);
    stations.push(
      Object.assign(
        new T.Vector3(x, height(x, z) + (carpet ? 2 : top ? 21 : 32), z),
        { index: i },
      ),
    );
  });
  if (stations.length < 2) return { lift, stations };
  if (lift.clearance_m)
    stations[0].y = height(stations[0].x, stations[0].z) + lift.clearance_m;
  // Leave space for both bullwheels where two lifts meet in one station.
  for (const start of [true, false]) {
    if (carpet || !shared[start ? 0 : 1]) continue;
    const center = stations.at(start ? 0 : -1),
      toward = stations.at(start ? 1 : -2);
    const shift = Math.min(0.4, 29 / center.distanceTo(toward));
    center.lerp(toward, shift);
    center.y = height(center.x, center.z) + 22;
  }
  // Move apart what would stand in each other.
  for (const end of [0, 1]) {
    let left = shifts?.[end] ?? 0;
    if (carpet || !left || shared[end]) continue;
    if (end) stations.reverse();
    const [center] = stations,
      over = center.y - height(center.x, center.z);
    while (left > 0) {
      const next = stations[1],
        d = Math.hypot(next.x - center.x, next.z - center.z);
      if (d > left || stations.length === 2) {
        center.lerp(next, Math.min(0.9, left / d));
        break;
      }
      stations.splice(1, 1);
      left -= d;
      center.copy(next);
    }
    center.y = height(center.x, center.z) + over;
    for (const p of stations.slice(1, -1))
      if (Math.hypot(p.x - center.x, p.z - center.z) < ROOM) p.bare = true;
    if (end) stations.reverse();
  }
  const points = [stations[0]];
  for (let i = 1; i < stations.length; i++) {
    const a = stations[i - 1],
      b = stations[i];
    const distance = a.distanceTo(b);
    const n = Math.max(2, Math.ceil(distance / 16));
    const sag = Math.min(distance * 0.025, 5);
    for (let j = 1; j < n; j++) {
      const t = j / n,
        v = a.clone().lerp(b, t);
      const surface = height(v.x, v.z);
      v.y = carpet
        ? surface + 2
        : Math.max(v.y - 4 * t * (1 - t) * sag, surface + 21);
      points.push(v);
    }
    points.push(b);
  }
  if (!carpet) {
    for (let i = 0; i < points.length; i++) {
      const a = points[Math.max(i - 1, 0)],
        b = points[Math.min(i + 1, points.length - 1)],
        p = points[i];
      const yaw = heading(a, b),
        dx = Math.sin(yaw) * lane,
        dz = Math.cos(yaw) * lane;
      p.y = Math.max(
        p.y,
        height(p.x + dx, p.z + dz) + 20,
        height(p.x - dx, p.z - dz) + 20,
      );
    }
    // Keep both terminal approaches horizontal up to the end of each hood.
    const hoodLength = lift.archetype === "single" ? 14 : 35;
    for (const ordered of [points, [...points].reverse()]) {
      const anchor = ordered[0],
        flat = [];
      for (const p of ordered) {
        if (Math.hypot(p.x - anchor.x, p.z - anchor.z) > hoodLength) break;
        flat.push(p);
      }
      const y = Math.max(...flat.map((p) => p.y));
      for (const p of flat) p.y = y;
    }
  }
  if (!carpet) {
    stations[0] = points[0];
    stations[stations.length - 1] = points.at(-1);
  }
  return { lift, points, stations, carpet };
}

// Each leg follows its own side of the cable. Slow the carriers as they
// round the bullwheels, as on a real circulating line.
function loop(points, detachable, wide) {
  const route = [];
  for (const side of [1, -1]) {
    const line = side === 1 ? points : [...points].reverse();
    line.forEach((p, i) => {
      const yaw = heading(
        line[Math.max(i - 1, 0)],
        line[Math.min(i + 1, line.length - 1)],
      );
      const c = Math.cos(yaw),
        s = Math.sin(yaw);
      route.push({
        p: new T.Vector3(p.x + lane * s, p.y, p.z + lane * c),
        arc: false,
      });
      if (i !== line.length - 1) return;
      for (let k = 1; k <= 10; k++) {
        const angle = yaw + (Math.PI * k) / 10;
        route.push({
          p: new T.Vector3(
            p.x + lane * Math.sin(angle),
            p.y,
            p.z + lane * Math.cos(angle),
          ),
          arc: true,
        });
      }
    });
    // The first point on the next line is the last point of the turn.
    route.pop();
  }
  let length = 0;
  const segments = route.map(({ p: a, arc }, i) => {
    const { p: b, arc: next } = route[(i + 1) % route.length];
    const distance = a.distanceTo(b) * (detachable && (arc || next) ? 2 : 1);
    const start = length;
    length += distance;
    const yaw = heading(a, b);
    const cos = Math.cos(yaw),
      sin = Math.sin(yaw);
    return {
      a,
      b,
      start,
      distance,
      cos,
      sin,
      wide,
      sy: wide,
      rotation: Math.atan2(sin, cos),
      slope: Math.asin(T.MathUtils.clamp((b.y - a.y) / distance, -1, 1)),
    };
  });
  return { segments, length };
}

const seats = { eight: 8, six: 6, quad: 4, triple: 3, double: 2, single: 1 };
function carrier(lift) {
  const { archetype } = lift;
  if (archetype === "chondola") return "chair-" + lift.seats;
  if (archetype === "surface")
    return { "t-bar": "tbar", "j-bar": "jbar" }[lift.surface] ?? "platter";
  if (archetype === "gondola" && lift.openAir) return "cabriolet";
  if (archetype in seats) return "chair-" + seats[archetype];
  return archetype;
}
function roof(lift) {
  if (lift.terminal) return lift.terminal;
  if (/^(gondola|tram|chondola)$/.test(lift.archetype)) return "flat";
  return lift.archetype.startsWith("bubble") ? "dome" : "plain";
}
const fast = (lift) =>
  lift.detachable ??
  /^(bubble|gondola|tram|chondola|six|eight)/.test(lift.archetype);
// Where each carrier is along the loop after `offset` meters of travel.
function circulate(length, n) {
  const at = (offset, i) => (offset + ((i + 0.4) * length) / n) % length;
  at.cycle = length;
  return at;
}
/** Two cabins on their own cables. One climbs while the other descends. */
function shuttle(segments, points) {
  // The loop is the way up, a ten step turn, then the way down.
  const down = points + 9,
    legs = [
      [segments[0].start, segments[points - 1].start],
      [segments[down].start, segments[down + points - 1].start],
    ],
    travel = legs[0][1] - legs[0][0],
    dwell = 90;
  const at = (offset, i) => {
    const phase =
      offset < travel + dwell
        ? Math.min(1, offset / travel)
        : 1 - Math.min(1, (offset - travel - dwell) / travel);
    const eased = phase * phase * (3 - 2 * phase),
      [from, to] = legs[i];
    return from + (to - from) * eased;
  };
  at.cycle = 2 * (travel + dwell);
  return at;
}
function instanced(group, geometry, material, count, name, dynamic = false) {
  const mesh = new T.InstancedMesh(geometry, material, count);
  mesh.name = name;
  mesh.frustumCulled = false;
  if (dynamic) mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.count = 0;
  group.add(mesh);
  return mesh;
}

export function createLifts(
  scene,
  features,
  height,
  look = {},
  { snow = height, surface = snow, exits, around = {} } = {},
) {
  const group = new T.Group();
  group.name = "Lifts";
  scene.add(group);
  const meets = (lift, point) =>
    features.some(
      (other) =>
        other !== lift &&
        [other.path[0], other.path.at(-1)].some((p) => distance(p, point) < 12),
    );
  // Where two lifts share a station, `layout` leaves room for both bullwheels.
  const joined = new Map(
      features.map((f) => [
        f,
        f.path.length ? [meets(f, f.path[0]), meets(f, f.path.at(-1))] : [],
      ]),
    ),
    shifts = spread(features, (f, top) => {
      if (!joined.get(f)[+top]) return null;
      const [a, b] = top ? [f.path.at(-1), f.path.at(-2)] : f.path;
      return Math.min(29, 0.4 * distance(a, b));
    });
  const paths = features
    .filter((f) => f.path.length > 1)
    .map((f) => layout(f, height, joined.get(f), shifts.get(f)))
    .filter((f) => f.stations.length >= 2);
  // Two-way links board at both ends of the same circulating line.
  const boarding = paths.flatMap((path) => {
    if (!path.lift.transfer) return [path];
    const reverse = Object.create(path);
    reverse.points = [...path.points].reverse();
    return [path, reverse];
  });
  const fresh = new Set();
  const support = [],
    cables = [],
    looks = new Map(),
    counts = new Map(),
    moving = [];
  // Lettering only shows up close, so distant lifts share one pool per model
  // and color, and each sign gets its own pool when the camera arrives.
  function count(kind, own, n = 1) {
    const key = [kind, own.color, own.sign].join("|");
    counts.set(key, (counts.get(key) || 0) + n);
    looks.set(key, { kind, ...look, ...own });
    return key;
  }
  for (const path of paths) {
    const { points, stations, lift, carpet } = path;
    path.tint = new T.Color();
    path.cable = new T.Color();
    if (carpet) {
      for (let i = 1; i < points.length; i++)
        cables.push({ a: points[i - 1], b: points[i], path });
      continue;
    }
    const kind = carrier(lift),
      single = lift.archetype === "single",
      detachable = fast(lift),
      { color } = lift,
      sign = lift.sign ?? lift.name;
    const tram = kind === "tram",
      size = tram ? 1.8 : 1;
    const { segments, length } = loop(points, detachable, scale * size);
    for (const { a, b } of segments) cables.push({ a, b, path });
    stations.forEach((p, i) => {
      const end = i === 0 || i === stations.length - 1,
        number = p.index ?? (i ? lift.path.length - 1 : 0);
      if (p.bare || lift.skipTowers?.includes(number)) return;
      const unload = number === lift.midUnload && !end;
      const asset = unload
        ? "unload"
        : end
          ? single
            ? i === 0
              ? "vault"
              : "truss"
            : "terminal-" + roof(lift)
          : single
            ? "lattice"
            : "tower";
      const yaw =
        heading(
          stations[Math.max(i - 1, 0)],
          stations[Math.min(i + 1, stations.length - 1)],
        ) + (i === 0 ? Math.PI : 0);
      const sy = end || unload ? scale : (p.y - height(p.x, p.z) + 2) / 8;
      const own =
        asset.startsWith("terminal") || asset === "truss" || asset === "vault"
          ? { color, sign }
          : {};
      support.push({
        p,
        cos: Math.cos(yaw),
        sin: Math.sin(yaw),
        number,
        asset: count(asset, own),
        sy,
        wide: scale,
        path,
      });
    });
    const cabin = tram || lift.archetype === "gondola";
    const speed = cabin ? 21 : detachable ? 17 : 11;
    const n = tram
      ? 2
      : Math.max(4, Math.round(length / (cabin ? 86 : single ? 39 : 72)));
    // A chondola hangs a cabin after every fourth chair.
    const mixed = lift.archetype === "chondola",
      isCabin = (i) => mixed && i % 5 === 2,
      cabins = Array.from({ length: n }, (_, i) => isCabin(i)).filter(
        Boolean,
      ).length;
    const model = count(kind, { color }, n - cabins),
      cabinModel = cabins ? count("gondola", { color }, cabins) : null;
    moving.push({
      model: (i) => (isCabin(i) ? cabinModel : model),
      size,
      n,
      segments,
      speed,
      // A tram eases in and out, so midway it runs faster than its average.
      rush: tram ? 1.5 : 1,
      cabin: (i) => cabin || isCabin(i),
      path,
      offset: 0,
      at: tram ? shuttle(segments, points.length) : circulate(length, n),
    });
  }
  const served = moving.filter(
    ({ path: { lift } }) =>
      lift.archetype !== "surface" && lift.archetype !== "tram",
  );
  for (const line of served) platforms(line);
  const cleared = features.flatMap(({ path }) => [path[0], path.at(-1)]);
  // Ways off the decks. Nobody sees them from an overview, and finding them takes
  // a while, so that waits for idle time or for an eye this close.
  const NEAR = 1400;
  let ways = null;
  function close(eye, within = NEAR) {
    for (const { points } of paths)
      if (
        points[0].distanceToSquared(eye) < within ** 2 ||
        points.at(-1).distanceToSquared(eye) < within ** 2
      )
        return true;
    return false;
  }
  /** Find a way for each ramp and each line of people, and connect them. */
  function grade() {
    if (ways) return ways;
    const stations = [],
      ends = [];
    const end = ({ lift, points }, top, rest) => {
      const [a, b] = top ? [points.at(-1), points.at(-2)] : points,
        d = Math.hypot(a.x - b.x, a.z - b.z),
        [ux, uz] = [(a.x - b.x) / d, (a.z - b.z) / d];
      return { lift, top, middle: a, ux, uz, ...rest };
    };
    for (const path of paths)
      if (housed(path.lift))
        for (const top of [false, true]) stations.push(end(path, top));
    for (const { path, pads } of served)
      for (const { p, cos, sin, top, level } of pads)
        ends.push(
          end(path, top, {
            x: p.x,
            z: p.z,
            wx: sin,
            wz: cos,
            level,
            ramp: true,
            queue: !top,
          }),
        );
    // People also wait at lifts without a deck, and at the far end of a link.
    for (const path of boarding) {
      const reverse = !paths.includes(path);
      if (!reverse && served.some((line) => line.path === path)) continue;
      const own = end(path, false),
        { middle, ux, uz } = own,
        side = path.lift.queue === "left" ? -LANE : LANE;
      ends.push({
        ...own,
        top: reverse,
        x: middle.x + uz * side,
        z: middle.z - ux * side,
        wx: uz,
        wz: -ux,
        ahead: /^(surface|carpet)$/.test(path.lift.archetype) ? 10 : 46,
        queue: true,
        path,
      });
    }
    // Towers in the middle of a line can stand before another station.
    const towers = support
      .filter(
        ({ asset }) => !/^(terminal|truss|vault)/.test(looks.get(asset).kind),
      )
      .map(({ p }) => p);
    for (const end of ends) end.left = end.lift.queue === "left";
    const found = approaches(
      ends,
      { ...around, stations, towers, woods },
      snow,
    );
    served.forEach((line, i) => {
      connect(line, found.slice(2 * i, 2 * i + 2), snow);
      line.path.way = found[2 * i];
    });
    for (const way of found) if (way.path) way.path.way = way;
    ways = found.filter((way) => way.ramp);
    queue.net(ways);
    return ways;
  }
  /** Whether trees stand at a place, which `cover.js` clears beside stations. */
  function woods(x, z) {
    const { canopy, mountain, radius } = around,
      size = canopy?.length && mountain.terrain.canopy.size;
    if (!size) return false;
    const cell = (v) =>
      T.MathUtils.clamp(
        Math.floor(((v + radius) / (2 * radius)) * size),
        0,
        size - 1,
      );
    return (
      canopy[cell(z) * size + cell(x)] > 0 &&
      !cleared.some(([a, b]) => (a - x) ** 2 + (b - z) ** 2 < 43 ** 2)
    );
  }
  const queue = corral(group, boarding, surface, fresh, 2 * served.length);
  // What moves has no part in the shadow map, which would need a new one in each
  // frame. Soft patches on the snow stand in for it.
  const shade = patches(
    disc().translate(0, 0.16, 0),
    Math.min(
      SHADED,
      moving.reduce((n, line) => n + line.n, served.length && 112),
    ),
  );
  shade.name = "Carrier shade";
  group.add(shade);
  const people = served.length
    ? passengers(
        group,
        (p) => closeness(p.distanceToSquared(viewer), PEOPLE),
        (p, dx, dz, climb, size) =>
          shadow(p.x, p.y, p.z, dx, dz, 2.6 * size, 1.25 * size, climb, 0),
      )
    : null;
  const lighting = liftLight();
  const { mesh: lines, style } = haulRopes(cables, lighting);
  if (cables.length) group.add(lines);
  const status = liftLines(paths);
  if (paths.length) group.add(status.group);
  const material = hardware(lighting);
  // Towers and stations only change with the camera or a status. Carriers move.
  const fixed = [],
    carriers = [shade],
    parts = [],
    pools = new Map(),
    shared = new Map();
  const pads = served.length
    ? ["near", "mid", "far"].flatMap((tier) =>
        ["base", "top"].map((end) =>
          instanced(
            group,
            crevices(geometry("landing-" + end, tier), "landing-" + end),
            material,
            served.length,
            "terminal " + end,
          ),
        ),
      )
    : [];
  if (pads.length) {
    fixed.push(...pads);
    for (const pad of pads) pad.setColorAt(0, white);
  }
  function pool(key, meshes) {
    if (pools.has(key)) return pools.get(key);
    const { kind, color } = looks.get(key),
      made = { near: [] };
    pools.set(key, made);
    const share = (name, n, make) => {
      const all = shared.get(name) ?? Object.assign(make(), { n: 0 });
      all.n += n;
      shared.set(name, all);
      return all;
    };
    const n = counts.get(key);
    const paint = kind.startsWith("terminal") ? undefined : color;
    made.distant = share(kind + "|" + paint, n, () => ({
      kind,
      look: { color: paint },
      meshes,
    }));
    if (!constant(kind))
      made.near = details(kind, looks.get(key)).map(({ kind, look }) =>
        share("near|" + kind + "|" + JSON.stringify(look), n, () => {
          const part = { kind, look, meshes, mesh: undefined };
          parts.push(part);
          return part;
        }),
      );
    return made;
  }
  for (const item of support) item.pool = pool(item.asset, fixed);
  for (const line of moving)
    line.models = Array.from({ length: line.n }, (_, i) =>
      pool(line.model(i), carriers),
    );
  // Every count is known now, so the buffers get their final size.
  for (const made of pools.values()) {
    const { distant } = made;
    if (!distant.mesh) {
      detail(distant, "far");
      if (!constant(distant.kind)) {
        const { kind, look, n, meshes } = distant;
        distant.middle = {
          kind,
          look,
          n,
          meshes,
          mesh: undefined,
          tier: "mid",
        };
        // The opening view is too far away for these, so they wait for idle time.
        parts.unshift(distant.middle);
      }
    }
    made.bands = distant.kind.startsWith("terminal") ? STATION : HARDWARE;
    made.tiers = [made.near, [distant.middle], [distant]];
  }
  /** Build an instance pool. A sign with no lettering has no mesh. */
  function detail(part, tier = part.tier ?? "near") {
    const shape = geometry(part.kind, tier, part.look);
    if (tier === "near") trim(shape, part.kind);
    crevices(shape, part.kind);
    const suffix = tier === "near" ? " detail" : tier === "mid" ? " mid" : "";
    part.mesh =
      shape &&
      instanced(group, shape, material, part.n, part.kind + suffix, true);
    if (shape) {
      // Add the color buffer now. Adding it later compiles the shader again.
      part.mesh.setColorAt(0, white);
      part.meshes.push(part.mesh);
      fresh.add(part.mesh);
      part.joints = shape.userData.joints.map(({ name, origin, shape }) => {
        crevices(shape, name);
        const mesh = instanced(
          group,
          shape,
          material,
          part.n,
          part.kind + " " + name,
          true,
        );
        mesh.setColorAt(0, white);
        carriers.push(mesh);
        fresh.add(mesh);
        return { name, origin, mesh, opening: OPEN[name] ?? 0 };
      });
      if (tier === "near" && ["tower", "gondola", "tram"].includes(part.kind)) {
        const panel = numberPlates(part.kind);
        part.plates = instanced(
          group,
          panel.shape,
          panel.material,
          part.n,
          part.kind + " plates",
          true,
        );
        part.plates.setColorAt(0, white);
        part.meshes.push(part.plates);
        fresh.add(part.plates);
      }
    }
    return part.mesh;
  }
  const terminals = support.filter((item) =>
    item.pool.distant.kind.startsWith("terminal"),
  );
  const fastest = Math.max(
    SWAY,
    ...moving.map((line) => line.speed * line.rush),
  );
  let nearest = 0,
    dark = false,
    last,
    dirty = true;
  const viewer = new T.Vector3(Infinity, Infinity, Infinity);

  let visualNight = false;
  function paint() {
    for (const path of paths) {
      path.tint.setHex(
        path.selected
          ? 0xfff2cd
          : path.closed
            ? 0x787e8e
            : visualNight
              ? 0x96b1de
              : 0xffffff,
      );
      path.cable.setHex(
        path.selected
          ? 0xffb631
          : path.closed
            ? 0x525466
            : visualNight
              ? blue
              : 0x241c36,
      );
      style(path, path.cable, path.selected ? 5.5 : path.closed ? 1.1 : 1.55);
    }
  }
  function update({
    visible = true,
    night = false,
    closed,
    shut = closed,
    reported,
    hour = night ? 21 : 12,
    wait,
    highlight,
  } = {}) {
    group.visible = visible;
    dirty = true;
    for (const path of paths) {
      path.selected = highlight === path.lift;
      path.closed = !!closed?.(path.lift);
      path.stopped = path.closed && !path.lift.retired;
      path.minutes = wait?.(path.lift);
      path.running = !path.closed && !path.lift.retired;
      path.open = path.running && !!reported?.(path.lift);
      path.hour = night ? 21 : hour;
    }
    dark = night;
    for (const line of served) {
      line.path.empty = undefined;
      line.found = false;
    }
    paint();
    for (const path of paths) {
      status.style(path, {
        shut: shut?.(path.lift),
        chosen: path.selected,
      });
    }
  }

  // Compare at GPU precision. A turn can leave whole batches of stopped
  // carriers or towers unchanged, even when the frustum shifts.
  const matrix = new Float32Array(16);
  function instance(mesh, tint) {
    const index = mesh.count++,
      offset = index * 16,
      data = mesh.instanceMatrix.array;
    paintAt(mesh, index, tint);
    if (!mesh.userData.moved) {
      let k = 15;
      while (k >= 0 && Object.is(matrix[k], data[offset + k])) k--;
      if (k < 0) return;
      mesh.userData.moved = true;
    }
    data.set(matrix, offset);
  }

  // Write a heading, a scale and a position. `gone` is for dissolve in models.js.
  function put(mesh, p, heading, tint, tier, running = false) {
    const { cos, sin, wide, sy } = heading;
    matrix[0] = matrix[10] = cos * wide;
    matrix[2] = -sin * wide;
    matrix[8] = sin * wide;
    matrix[1] = matrix[4] = matrix[6] = matrix[9] = matrix[11] = 0;
    matrix[3] = gone[tier];
    matrix[7] = +running;
    matrix[5] = sy;
    matrix[12] = p.x;
    matrix[13] = p.y;
    matrix[14] = p.z;
    matrix[15] = 1;
    instance(mesh, tint);
  }
  const digits = new T.Color();
  const jointFrame = new T.Matrix4(),
    localFrame = new T.Matrix4(),
    scaleVector = new T.Vector3();
  function joint(
    { name, origin, mesh, opening },
    base,
    tier,
    tint,
    spin,
    running = false,
  ) {
    const { bar, door, slope } = pose;
    localFrame.identity();
    if (name === "Bullwheel") localFrame.makeRotationY(spin);
    if (name === "Grip assembly") localFrame.makeRotationZ(slope);
    if (opening) localFrame.makeRotationZ(bar * opening);
    localFrame.setPosition(origin);
    if (name.endsWith("door")) {
      localFrame.elements[12] = (name === "Left door" ? -1 : 1) * door * 0.55;
      localFrame.elements[14] = door * 0.09;
    }
    jointFrame.multiplyMatrices(base, localFrame);
    jointFrame.elements[3] = gone[tier];
    jointFrame.elements[7] = +running;
    jointFrame.toArray(matrix);
    instance(mesh, tint);
  }
  const base = new T.Matrix4(),
    bounds = new T.Sphere(new T.Vector3(), MARGIN);
  let view; // What the camera sees, if the caller says so.
  const hidden = (p, radius = MARGIN) => {
    bounds.center.copy(p);
    bounds.radius = radius;
    return !!view && !view.intersectsSphere(bounds);
  };
  for (const { pads: ends } of served)
    for (const pad of ends) {
      pad.wide = pad.sy = scale;
      pad.floor = pad.p.clone().setY(pad.level);
    }
  const gone = new Float64Array(3);
  function station({ path, pads: ends }) {
    for (const pad of ends) {
      const { top, floor } = pad;
      if (hidden(floor)) continue;
      tiers(floor, viewer, LANDING, gone);
      for (let tier = 0; tier < 3; tier++)
        if (gone[tier] !== 1)
          put(pads[+top + 2 * tier], floor, pad, path.tint, tier);
    }
  }

  // Meters to the side per meter down along the light, and where that leads.
  const ray = { x: 0, z: 0, toX: 1, toZ: 0, stretch: 1, slant: 0 };
  const frame = shade.instanceMatrix.array,
    under = new T.Vector3();
  /**
   * A patch of shade on the snow, `long` along a heading and `wide` across it.
   * `climb` and `tilt` are the slopes of the snow in both directions.
   */
  function shadow(x, y, z, dx, dz, long, wide, climb, tilt) {
    if (shade.count >= shade.instanceMatrix.count) return;
    const at = shade.count++ * 16;
    frame[at] = dx * long;
    frame[at + 1] = climb * long;
    frame[at + 2] = dz * long;
    frame[at + 4] = frame[at + 6] = 0;
    frame[at + 5] = 1;
    frame[at + 8] = -dz * wide;
    frame[at + 9] = tilt * wide;
    frame[at + 10] = dx * wide;
    frame[at + 3] = frame[at + 7] = frame[at + 11] = 0;
    frame[at + 12] = x;
    frame[at + 13] = y;
    frame[at + 14] = z;
    frame[at + 15] = 1;
  }
  /** The shade of a carrier at `pos`, where the light carries it on the snow. */
  function cast(line, segment, cabin) {
    const { cos, sin } = segment,
      { s, range } = pose;
    const { at, summit, path } = line,
      // Roofs cover the snow at both ends.
      free = T.MathUtils.smoothstep(
        Math.min(s, at.cycle - s, Math.abs(s - (summit ?? 0))),
        40,
        66,
      ),
      size = closeness(range, SHADE) * free;
    // The light carries it no farther than this from the carrier.
    if (size <= 0 || hidden(pos, 30 + 45 * ray.slant)) return;
    let x = pos.x,
      z = pos.z;
    for (let i = 0; i < 3; i++) {
      const drop = T.MathUtils.clamp(pos.y - 8 - surface(x, z), 0, 60);
      x = pos.x - ray.x * drop;
      z = pos.z - ray.z * drop;
    }
    const y = surface(x, z);
    if (hidden(under.set(x, y, z), 20)) return;
    const east = (surface(x + 3, z) - surface(x - 3, z)) / 6,
      south = (surface(x, z + 3) - surface(x, z - 3)) / 6,
      long = size * line.size * (cabin ? 4.6 : 2.3),
      wide =
        size * line.size * (cabin ? 4.4 : 1.6 + 0.95 * (path.lift.seats ?? 2));
    // A low light stretches the shade away from itself.
    const { toX, toZ, stretch } = ray,
      lean = cos * toX - sin * toZ,
      long2 = long * (1 + stretch * lean * lean),
      wide2 = wide * (1 + stretch * (1 - lean * lean));
    shadow(
      x,
      y,
      z,
      cos,
      -sin,
      long2,
      wide2,
      east * cos - south * sin,
      east * sin + south * cos,
    );
  }
  /** Where the light comes from, and the color and depth of shade in it. */
  function sun(position, look) {
    const { x, y, z } = position;
    const night = lighting.set(position, look);
    if (visualNight !== night) {
      visualNight = night;
      paint();
    }
    const flat = Math.hypot(x, z) || 1,
      slant = flat / Math.max(y, 0.2 * flat);
    ray.x = x / Math.max(y, 0.2 * flat);
    ray.z = z / Math.max(y, 0.2 * flat);
    ray.slant = slant;
    ray.toX = x / flat;
    ray.toZ = z / flat;
    ray.stretch = Math.min(1.4, 0.5 * slant);
    for (const mesh of [shade, queue.shade]) tint(mesh, look);
    dirty = true;
  }
  /** Plain models of all that stands still, to cast shadows. */
  function casters() {
    const out = new T.Group(),
      towers = [],
      models = new Map(),
      pose = ({ x, y, z }, cos, sin, wide, tall) =>
        new T.Matrix4()
          .makeRotationY(Math.atan2(sin, cos))
          .scale(new T.Vector3(wide, tall, wide))
          .setPosition(x, y, z);
    const add = (kind, matrix) =>
      models.set(kind, [...(models.get(kind) ?? []), matrix]);
    for (const { p, cos, sin, sy, asset } of support) {
      const { kind } = looks.get(asset);
      if (!/^(tower|lattice)$/.test(kind)) {
        add(kind, pose(p, cos, sin, scale, sy));
        continue;
      }
      towers.push(pose(p, cos, sin, 1, 8 * sy));
    }
    for (const { pads: ends } of served)
      for (const { floor, cos, sin, top } of ends)
        add(
          "landing-" + (top ? "top" : "base"),
          pose(floor, cos, sin, scale, scale),
        );
    if (towers.length) out.add(caster(mast(), towers, "Tower shadows"));
    for (const [kind, poses] of models)
      out.add(caster(geometry(kind, "far"), poses, kind + " shadows"));
    return out;
  }

  // Only the current carrier needs its hinges. Keep their draw order across a fade.
  const hinges = [],
    levels = [],
    pose = { s: 0, range: 0, bar: 0, door: 0, slope: 0 };
  let hingeCount = 0;
  function articulate(line, segment) {
    const { s } = pose,
      { path, summit = 0, at } = line;
    const distance = Math.min(s, at.cycle - s, Math.abs(s - summit));
    const raised =
      !path.open || s > summit
        ? 1
        : 1 - T.MathUtils.smoothstep(distance, 13, 31);
    const door =
      path.open && s <= summit
        ? T.MathUtils.smoothstep(distance, 0, 4) *
          (1 - T.MathUtils.smoothstep(distance, 15, 22))
        : 0;
    pose.slope = segment.slope;
    pose.door = door;
    pose.bar = raised;
    base
      .makeRotationY(segment.rotation)
      .scale(scaleVector.setScalar(scale * line.size))
      .setPosition(pos);
    for (let i = 0; i < hingeCount; i++)
      joint(hinges[i], base, levels[i], path.tint, 0, path.running);
  }
  function place(model, p, heading, path, number) {
    const { near } = model;
    hingeCount = 0;
    if (near.length) tiers(p, viewer, model.bands, gone);
    else gone[2] = 0;
    for (let tier = near.length ? 0 : 2; tier < 3; tier++) {
      if (gone[tier] === 1) continue;
      const parts = model.tiers[tier];
      for (let k = 0; k < parts.length; k++) {
        const part = parts[k];
        const mesh = part.mesh === undefined ? detail(part) : part.mesh;
        if (!mesh) continue;
        put(
          mesh,
          p,
          heading,
          path.tint,
          tier,
          path.running && part.meshes === carriers,
        );
        if (part.plates)
          put(
            part.plates,
            p,
            heading,
            digits.setRGB(Math.floor(number / 10) % 10, number % 10, 0),
            tier,
          );
        for (let j = 0; j < part.joints.length; j++) {
          const hinge = part.joints[j];
          hinges[hingeCount] = hinge;
          levels[hingeCount++] = tier;
        }
      }
    }
  }
  function begin(meshes) {
    for (let i = 0; i < meshes.length; i++) meshes[i].count = 0;
  }
  function finish(meshes) {
    for (let i = 0; i < meshes.length; i++) {
      const mesh = meshes[i];
      show(mesh, fresh, mesh === shade || mesh.userData.moved === true);
      mesh.userData.moved = false;
    }
  }

  // Pass the focal length in pixels to skip frames in a still view until the
  // closest carrier could have moved a quarter of a pixel. Without it, `sight`
  // may have turned. That is the frustum of the camera, to leave out the rest.
  function tick(t, camera, focal, sight) {
    const dt = last === undefined ? 0 : Math.max(0, (t - last) * 0.001);
    if (!group.visible) {
      last = t;
      return false;
    }
    const still =
      !dirty && viewer.equals(camera.position) && !(sight && !focal);
    view = sight;
    if (still) {
      // Without a carrier or a skier that moves, none is the nearest.
      if (!dt || nearest === Infinity) {
        last = t;
        return false;
      }
      const travel = fastest * dt;
      if (focal && travel * focal < 0.25 * Math.max(0, nearest - travel))
        return false;
    }
    last = t;
    dirty = false;
    viewer.copy(camera.position);
    if (!ways && close(viewer)) grade();
    // Only a lift whose line or passengers can show has to know about its runs.
    if (dark && ways)
      for (const line of served)
        if (
          line.path.open &&
          (line.pads[0].foot.distanceToSquared(viewer) < NEAR ** 2 ||
            line.pads[1].foot.distanceToSquared(viewer) < NEAR ** 2)
        )
          empty(line);
    let closest = queue.update(viewer, dt);

    people?.clear();
    begin(carriers);
    if (!still) {
      begin(fixed);
      for (let i = 0; i < support.length; i++) {
        const item = support[i];
        if (!hidden(item.p))
          place(item.pool, item.p, item, item.path, item.number);
      }
      for (const line of served) station(line);
      finish(fixed);
    }
    for (let index = 0; index < moving.length; index++) {
      const line = moving[index];
      const { path, models, speed, segments, at } = line;
      if (!path.stopped) {
        line.offset = (line.offset + speed * dt) % line.at.cycle;
        path.spin = ((path.spin ?? 0) + (dt * speed) / lane) % (Math.PI * 2);
      }
      let k = 0;
      const offset = line.offset;
      for (let i = 0; i < models.length; i++) {
        const s = at(offset, i);
        if (s < segments[k].start) k = 0;
        while (k < segments.length - 1 && segments[k + 1].start <= s) k++;
        const segment = segments[k];
        const { a, b, start, distance } = segment;
        pos.lerpVectors(a, b, (s - start) / distance);
        const range = pos.distanceToSquared(viewer);
        pose.s = s;
        if (range < closest && !path.stopped) closest = range;
        // Its shade can be in the picture without it.
        if (path.lift.archetype !== "surface" && range < SHADE[1] ** 2) {
          pose.range = range;
          cast(line, segment, line.cabin(i));
        }
        if (hidden(pos)) continue;
        place(models[i], pos, segment, path, i + 1);
        if (!line.pads && line.size === 1) continue;
        if (hingeCount) articulate(line, segment);
        if (line.pads && path.open && !path.empty && range < BESIDE ** 2)
          people.ride(line, i, s, pos, segment.cos, segment.sin);
      }
      if (!ways || !line.pads || !path.open || path.empty) continue;
      for (let end = 0; end < 2; end++) {
        const { top, foot } = line.pads[end];
        const range = foot.distanceToSquared(viewer);
        if (range > BESIDE ** 2) continue;
        closest = Math.min(closest, range);
        if (hidden(foot)) continue;
        if (top) people.leave(line);
        else people.arrive(line);
      }
    }
    for (const { pool, p, cos, sin, path } of terminals) {
      const shown = closeness(p.distanceToSquared(viewer), STATION[0]);
      if (shown <= 0 || hidden(p)) continue;
      base
        .makeRotationY(Math.atan2(sin, cos))
        .scale(scaleVector.setScalar(scale))
        .setPosition(p);
      gone[0] = 1 - shown;
      pose.bar = pose.door = pose.slope = 0;
      for (const part of pool.near)
        if (part.joints)
          for (const j of part.joints)
            joint(j, base, 0, path.tint, path.spin ?? 0);
    }
    people?.finish();
    if (people)
      for (const mesh of people.meshes)
        if (fresh.delete(mesh)) mesh.visible = true;
    finish(carriers);
    nearest = Math.sqrt(closest);
    return true;
  }
  /**
   * Build one close-up model ahead of the first close view. Returns false once
   * every model is ready.
   */
  const waiting = [
    ...queue.meshes,
    ...(people?.meshes ?? []),
    ...fixed,
    ...carriers,
  ];
  function prepare() {
    // The skiers are built already and only have to reach the GPU.
    for (const mesh of waiting.splice(0)) fresh.add(mesh);
    if (!ways) {
      grade();
      dirty = true;
      return true;
    }
    const part = parts.find((p) => p.mesh === undefined);
    if (part) {
      detail(part);
      dirty = true;
      return true;
    }
    // Find the ways down one lift at a time, before the first close view.
    const line =
      exits &&
      served.find(
        ({ path, found, pads }) => path.open && !found && pads[1].way.rise,
      );
    if (line) {
      line.found = true;
      exits(line.start);
    }
    return !!line;
  }
  /**
   * Nobody takes a chair at night without a lit run to ski down. Cabins and
   * two-way links also take people who do not ski.
   */
  const empty = ({ path, start }) =>
    (path.empty ??=
      !!exits &&
      dark &&
      !path.lift.transfer &&
      !/^(gondola|chondola)$/.test(path.lift.archetype) &&
      exits(start).ways[0].resting === true);
  for (const line of served) {
    const { pads } = line;
    line.feed = {
      near: (eye, within) =>
        within === Infinity ||
        pads[1].foot.distanceToSquared(eye) < within ** 2,
      exits: () => exits(line.start),
      each: (time, since, until, visit) =>
        people.departed(
          line,
          exits(line.start).ways,
          last === undefined ? 0 : Math.max(0, time - last) * 0.001,
          since,
          until,
          visit,
        ),
    };
  }
  /**
   * The open lifts with a top `within` some meters of the eye. `exits` finds the
   * ways down from there, and `each` visits the people on them by a time in the
   * milliseconds of `tick`, as `departed` in passengers.js explains.
   */
  function departures(eye = viewer, within = Infinity) {
    const out = [];
    if (!ways && (within === Infinity || close(eye, within + 100))) grade();
    if (ways && group.visible && exits)
      for (const line of served)
        if (
          line.pads[1].way.rise &&
          line.path.open &&
          line.feed.near(eye, within) &&
          !empty(line)
        )
          out.push(line.feed);
    return out;
  }
  /** The part of a ramp that stands out. Below, a pointer means the snow. */
  function raised(geometry) {
    const { position } = geometry.attributes,
      high = (i) =>
        position.getY(i) - snow(position.getX(i), position.getZ(i)) > 1.5,
      index = [];
    for (let i = 0; i < geometry.index.count; i += 3) {
      const corners = [0, 1, 2].map((k) => geometry.index.array[i + k]);
      if (corners.every(high)) index.push(...corners);
    }
    return geometry.setIndex(index);
  }
  const pick = picker({
    group,
    paths,
    support,
    served,
    moving,
    cables,
    decks: pads.slice(0, 2).map((mesh) => ({ mesh })),
    ramps: () =>
      grade().map((way) => ({
        path: paths.find(({ lift }) => lift === way.lift),
        geometry: raised(rampGeometry([way], snow)),
      })),
    scale,
  });
  update();
  tick(0, { position: viewer });
  last = undefined;
  return {
    group,
    paths,
    /** The ways over ramps, found now if nobody needed them yet. */
    get ways() {
      return grade();
    },
    /** Places that ramps need flat, as [x, z, radius, fade]. */
    footings: () =>
      grade().map((way) => {
        const { x, z } = way.place((way.edge + way.foot) / 2, 0, {});
        return [x, z, 30, 18];
      }),
    lines: status,
    update,
    tick,
    prepare,
    departures,
    sun,
    casters,
    pick,
  };
}
