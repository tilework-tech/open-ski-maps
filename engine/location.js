// Where the visitor stands on the map. The position comes from the browser, and
// it never leaves the page: nothing here stores it or sends it anywhere.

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
    /** Meters to the nearest edge of the map, or 0 inside. */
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
    found = false;
  const report = (message = "", arrived = false) =>
    onChange({ on: watch !== null, at, arrived, message });
  function stop() {
    if (watch === null) return;
    geolocation.clearWatch(watch);
    watch = at = null;
    found = false;
  }
  function locate({ coords }) {
    if (watch === null) return;
    const { x, z, inside, outside, miles } = standing(pack, coords),
      { accuracy, heading } = coords;
    if (inside) {
      const arrived = !found;
      found = true;
      at = {
        x,
        z,
        accuracy: Number.isFinite(accuracy) ? Math.max(0, accuracy) : 0,
        heading: Number.isFinite(heading) ? heading : null,
      };
      return report("", arrived);
    }
    at = null;
    // The first guess can be miles off, so wait for one that settles it.
    if (!found && accuracy >= outside) return report(SEARCHING);
    // Someone at home does not need a watch that runs down the battery. A skier
    // who only strays over the edge comes back.
    if (!found) stop();
    const away =
      miles < 10 ? miles.toFixed(1) : Math.round(miles).toLocaleString("en-US");
    report(`Outside this mountain's map — ${away} mi away`);
  }
  function fail({ code }) {
    if (watch === null) return;
    const refused = code === 1;
    // A gap in the signal keeps the last place.
    if (found && !refused) return;
    stop();
    report(refused ? BLOCKED : LOST);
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
      report(SEARCHING);
    },
    stop,
  };
}
