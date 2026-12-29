// The explorer's list of mountains, mountains/index.json.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const codes = {
  Vermont: "VT",
  "New Hampshire": "NH",
  Maine: "ME",
  "New York": "NY",
  Massachusetts: "MA",
  Connecticut: "CT",
  "Rhode Island": "RI",
  "New Jersey": "NJ",
  Pennsylvania: "PA",
  Ohio: "OH",
  Maryland: "MD",
  "West Virginia": "WV",
  Virginia: "VA",
  "North Carolina": "NC",
  Tennessee: "TN",
  California: "CA",
  Washington: "WA",
  Oregon: "OR",
  Colorado: "CO",
  Utah: "UT",
  Wyoming: "WY",
  Québec: "QC",
  Ontario: "ON",
  "New Brunswick": "NB",
  "Nova Scotia": "NS",
  "Prince Edward Island": "PE",
  "Newfoundland and Labrador": "NL",
};
export const findEntry = (catalog, slug) =>
  catalog.find((m) => m.slug === slug || m.aliases?.includes(slug));

/** Facts the table shows, counted from the pack so both views agree. */
export function facts({ mountain, trails, lifts, backcountry }) {
  const runs = trails.features;
  return {
    status: "live",
    trails: runs.filter((t) => !t.area).length,
    lifts: lifts.features.filter((l) => !l.retired).length,
    glades:
      runs.some((t) => t.glade) ||
      backcountry.features.some((f) => ["tour", "cut"].includes(f.kind)),
    night: mountain.nightSkiing.available === true || runs.some((t) => t.lit),
  };
}

/** Mark a built mountain live, and list it if it is new. Returns its entry. */
export function register(file, slug, pack) {
  if (!existsSync(file)) return;
  const catalog = JSON.parse(readFileSync(file, "utf8"));
  let entry = findEntry(catalog, slug);
  if (!entry) {
    const { name, state, center, elevation, website } = pack.mountain,
      // A resort on a state line belongs to the first state it names.
      code = codes[state.split(" / ")[0]];
    if (!code)
      throw new Error(
        `The explorer has no region for ${state}. Add ${slug} to mountains/index.json`,
      );
    entry = {
      slug,
      name,
      state: code,
      region: code,
      center: [center[1], center[0]].map((v) => +v.toFixed(5)),
      status: "live",
      vertical: Math.round((elevation.summit_m - elevation.base_m) * 3.28084),
      trails: 0,
      lifts: 0,
      glades: false,
      night: false,
      source: website ?? "https://www.openstreetmap.org",
    };
    catalog.push(entry);
  }
  Object.assign(entry, facts(pack));
  writeFileSync(file, JSON.stringify(catalog, null, 2) + "\n");
  return entry;
}
