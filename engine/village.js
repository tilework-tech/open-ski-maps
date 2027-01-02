// Places in town: parking, buses, ski shops, food and essentials. They are not
// in the pack. The host gets them once somebody asks, and they come from outside,
// so every part of them is checked here.
import { link } from "./pack.js";

/** What else people call each category, for the search. */
const CATEGORIES = {
  parking: ["Parking lot", "Garage"],
  transit: ["Bus and shuttle stop", "Transit"],
  ski: ["Ski shop", "Ski and board rentals"],
  dining: ["Restaurant", "Food and drink", "Après"],
  essentials: ["Groceries", "Medical", "Essentials"],
};
const FEES = { yes: "Paid parking", no: "Free parking" };

/** One place from the host as a feature of the map, or null. */
function feature(place, pack) {
  const { id, name, category, kind, lat, lon, hours, fee } = place ?? {};
  if (
    ![id, name, kind].every((text) => text && typeof text === "string") ||
    !Object.hasOwn(CATEGORIES, category) ||
    ![lat, lon].every(Number.isFinite)
  )
    return null;
  const [x, z] = pack.project([lat, lon], true);
  if (Math.max(Math.abs(x), Math.abs(z)) > pack.radius) return null;
  return {
    type: "village",
    id,
    name,
    category,
    kind,
    aliases: [kind, ...CATEGORIES[category]],
    facts: [
      Object.hasOwn(FEES, fee ?? "") && FEES[fee],
      typeof hours === "string" && "Hours: " + hours,
    ].filter(Boolean),
    url: link(place.url),
    x,
    z,
  };
}

/**
 * The places in town around a map. `load` gives { places }, or null when the host
 * has none to offer, and fails when they are out of reach. `changed` hears of
 * every step. Nothing happens before the first `ask`.
 */
export function villageLayer({ pack, load, changed }) {
  const layer = {
    places: [],
    ready: false,
    busy: false,
    /** What the visitor should know, in plain words. */
    message: "",
    ask() {
      // The first step of `read` can lead back here.
      if (!layer.ready && !layer.busy)
        asking = read().finally(() => (asking = null));
      return asking ?? Promise.resolve();
    },
  };
  let asking = null;
  function tell(change) {
    Object.assign(layer, change);
    changed();
  }
  async function read() {
    tell({ busy: true, message: "Loading village places…" });
    let message;
    try {
      const answer = await load();
      if (answer) {
        // Anything but a list fails here.
        const places = answer.places.flatMap((p) => feature(p, pack) ?? []),
          count = places.length;
        tell({
          places,
          ready: true,
          busy: false,
          message: count
            ? `${count} place${count > 1 ? "s" : ""} in town, from OpenStreetMap. Check hours before you go.`
            : "OpenStreetMap has no places in town on this map.",
        });
        return;
      }
      message = "Village places are not available yet.";
    } catch {
      message = "Village places are out of reach now. Try again later.";
    }
    tell({ busy: false, message });
  }
  return layer;
}

/** In CSS pixels, between two marks. */
const GAP = 4;
/** How much two marks may overlap once both show, so that they do not blink. */
const SLACK = 0.7;
/**
 * Which marks have room, as a list of booleans. Each box stands on (x, y) and is
 * `wide` and `tall`, and `shown` says that it shows already. The first come first,
 * after the `others`, which always show.
 */
export function giveWay(boxes, others = []) {
  const standing = [...others];
  return boxes.map((box) => {
    const part = box.shown ? SLACK : 1,
      gap = box.shown ? 0 : GAP;
    const covers = standing.some(
      (other) =>
        Math.abs(box.x - other.x) <
          ((box.wide + other.wide) / 2) * part + gap &&
        box.y - box.tall * part < other.y + gap &&
        other.y - other.tall * part < box.y + gap,
    );
    if (!covers) standing.push(box);
    return !covers;
  });
}
