// Where the visitor stands on the map. The position comes from the browser, and
// it never leaves the page: nothing here stores it or sends it anywhere.

/** A place less exact than this, in meters, does not tell where to look. */
const VAGUE = 2000;
/** How long a search may take, in ms. */
const PATIENCE = 45000;
const MILE = 1609.344,
  EARTH = 6371000;
const SEARCHING = "Finding your location…",
  BLOCKED =
    "Location is blocked for this site. Allow it in your browser to see where you are.",
  LOST = "Your device could not find your location. Try again outside.";

/** Meters between two places on the globe. */
function between([lat, lon], [lat2, lon2]) {
  const r = Math.PI / 180,
    half = (a) => Math.sin((a * r) / 2) ** 2;
  return (
    2 *
    EARTH *
    Math.asin(
      Math.sqrt(
        half(lat2 - lat) +
          Math.cos(lat * r) * Math.cos(lat2 * r) * half(lon2 - lon),
      ),
    )
  );
}

/**
 * A place in map meters, whether the map reaches it, and how far away the
 * mountain is.
 */
export function standing({ mountain, radius }, { latitude, longitude }) {
  const { origin, metersPerDegree } = mountain.projection,
    x = (longitude - origin[1]) * metersPerDegree[1],
    z = (origin[0] - latitude) * metersPerDegree[0];
  return {
    x,
    z,
    inside: Math.max(Math.abs(x), Math.abs(z)) <= radius,
    /** Meters to the nearest side of the map, or 0 inside. */
    outside: Math.hypot(
      Math.max(0, Math.abs(x) - radius),
      Math.max(0, Math.abs(z) - radius),
    ),
    miles: between(origin, [latitude, longitude]) / MILE,
  };
}

/**
 * Follows the visitor from one `toggle` to the next. `onChange` gets
 * { on, at, arrived, message }: `at` is { x, z, accuracy, heading } or null, and
 * `arrived` is true once, for the first place on the map.
 */
export function tracker({ pack, geolocation, onChange }) {
  let watch = null,
    at = null,
    found = false,
    limit;
  const report = (message = "", arrived = false) =>
    onChange({ on: watch !== null, at, arrived, message });
  function stop() {
    clearTimeout(limit);
    if (watch === null) return;
    geolocation.clearWatch(watch);
    watch = at = null;
    found = false;
  }
  function locate({ coords }) {
    if (watch === null) return;
    const { x, z, inside, outside, miles } = standing(pack, coords),
      { accuracy, heading } = coords;
    // The first guess can be miles off, so wait for one that settles it.
    if (!found && accuracy > (inside ? VAGUE : outside))
      return report(SEARCHING);
    if (inside) {
      const arrived = !found;
      found = true;
      clearTimeout(limit);
      at = {
        x,
        z,
        accuracy: Number.isFinite(accuracy) ? Math.max(0, accuracy) : 0,
        heading: Number.isFinite(heading) ? heading : null,
      };
      return report("", arrived);
    }
    at = null;
    // Someone at home does not need a watch that costs power. A skier who only
    // strays beyond the map comes back.
    if (!found) stop();
    const away =
      miles < 10 ? miles.toFixed(1) : Math.round(miles).toLocaleString("en-US");
    report(`Outside this mountain's map — ${away} mi away`);
  }
  function giveUp(message) {
    stop();
    report(message);
  }
  function fail({ code }) {
    if (watch === null) return;
    const refused = code === 1;
    // A gap in the signal keeps the last place.
    if (found && !refused) return;
    giveUp(refused ? BLOCKED : LOST);
  }
  return {
    toggle() {
      if (watch !== null) {
        stop();
        return report();
      }
      watch = geolocation.watchPosition(locate, fail, {
        enableHighAccuracy: true,
        maximumAge: 5000,
        timeout: 30000,
      });
      limit = setTimeout(giveUp, PATIENCE, LOST);
      report(SEARCHING);
    },
    stop,
  };
}

/** Points of the circle around a visitor, and of the arc they look along. */
const RING = 48,
  ARC = 6,
  SIGHT = (28 * Math.PI) / 180;

/**
 * Draws the visitor over the map: a dot, a circle for how unsure the device is,
 * and a cone for where they look, if it says so. `show` takes the place from the
 * tracker, and `draw` puts it on the screen for the camera of this moment.
 */
export function visitor(svg, { height, radius }) {
  const [reach, sight, dot] = [".reach", ".sight", ".me"].map((part) =>
    svg.querySelector(part),
  );
  let at = null,
    circle = [];
  const ground = (x, z) => {
    const inside = (v) => Math.max(-radius, Math.min(radius, v));
    return { x, z, y: height(inside(x), inside(z)), offset: 3 };
  };
  const around = (angle, distance) =>
    ground(
      at.x + Math.sin(angle) * distance,
      at.z - Math.cos(angle) * distance,
    );
  /** Fills a shape. Points behind the camera have no place, so it skips them. */
  function outline(shape, points, project) {
    const spots = points.map(project).filter(([, , behind]) => !behind),
      seen = spots.length > 2;
    shape.toggleAttribute("hidden", !seen);
    if (seen)
      shape.setAttribute(
        "points",
        spots.map(([x, y]) => x.toFixed(1) + "," + y.toFixed(1)).join(" "),
      );
  }
  return {
    show(next) {
      at = next;
      svg.toggleAttribute("hidden", !at);
      if (!at) return;
      circle = Array.from({ length: at.accuracy ? RING : 0 }, (_, i) =>
        around((i / RING) * 2 * Math.PI, at.accuracy),
      );
    },
    draw(project, range = 2000) {
      if (!at) return;
      const [x, y, behind] = project(ground(at.x, at.z));
      dot.toggleAttribute("hidden", behind);
      dot.setAttribute(
        "transform",
        `translate(${x.toFixed(1)} ${y.toFixed(1)})`,
      );
      outline(reach, circle, project);
      const heading = (at.heading * Math.PI) / 180,
        cone =
          at.heading === null
            ? []
            : [
                ground(at.x, at.z),
                ...Array.from({ length: ARC + 1 }, (_, i) =>
                  around(heading + SIGHT * ((2 * i) / ARC - 1), range * 0.06),
                ),
              ];
      outline(sight, cone, project);
    },
  };
}
