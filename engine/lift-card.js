// The words on the card of a lift. Its size is that of one chair or cabin, so it
// must never read like a count of the people on it.
const surfaces = {
  platter: "Platter",
  "t-bar": "T-bar",
  "j-bar": "J-bar",
  rope: "Rope tow",
};
const carriers = {
  tram: "Aerial tram",
  gondola: "Gondola",
  chondola: "Chondola",
};

/** What a lift is, with the people that one chair or cabin holds when that is known. */
export function liftType({
  archetype,
  surface = "platter",
  openAir,
  seats,
  seatsEstimated,
}) {
  if (archetype === "surface") return surfaces[surface];
  if (archetype === "carpet") return "Magic carpet";
  const name = archetype.startsWith("bubble")
    ? "Bubble chair"
    : openAir && archetype === "gondola"
      ? "Open-air gondola"
      : (carriers[archetype] ?? "Chairlift");
  if (seatsEstimated) return name;
  const size = seats + "-person";
  // Its cabins hold another number than its chairs, and the pack has only the chairs.
  if (archetype === "chondola") return `${name} · ${size} chairs`;
  return size + " " + name.toLowerCase();
}

/** A time such as 16:00 as people in North America read it. */
function clock(time) {
  const [hours, minutes] = time.split(":");
  return `${hours % 12 || 12}:${minutes} ${hours < 12 ? "AM" : "PM"}`;
}

/** The status of an open lift, with its reported wait in minutes and closing time. */
export const running = ({ wait, closes }) =>
  [
    "Open",
    wait != null && (wait ? wait + " min wait" : "No wait"),
    closes && "Closes " + clock(closes),
  ]
    .filter(Boolean)
    .join(" · ");
