// The explorer's list of mountains, mountains/index.json.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { hasReport } from "../live/ops/wired.mjs";

const regions = JSON.parse(
  readFileSync(
    new URL("../../mountains/regions.json", import.meta.url),
    "utf8",
  ),
);
const codes = Object.fromEntries(
  Object.entries(regions).map(([code, name]) => [name, code]),
);
export const findEntry = (catalog, slug) =>
  catalog.find((m) => m.slug === slug || m.aliases?.includes(slug));

/** Facts the table shows, counted from the pack so both views agree. */
export function facts({ mountain, trails, lifts, backcountry, navigation }) {
  const runs = trails.features,
    offered =
      mountain.backcountry?.available === true &&
      (!!navigation || backcountry.features.some((f) => f.kind !== "track"));
  return {
    status: "live",
    trails: runs.filter((t) => !t.area).length,
    lifts: lifts.features.filter((l) => !l.retired).length,
    glades: runs.some((t) => t.glade) || offered,
    backcountry: offered,
    night: mountain.nightSkiing.available === true || runs.some((t) => t.lit),
  };
}

const save = (file, catalog) =>
  writeFileSync(file, JSON.stringify(catalog, null, 2) + "\n");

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
      backcountry: false,
      night: false,
      source: website ?? "https://www.openstreetmap.org",
    };
    catalog.push(entry);
  }
  Object.assign(entry, facts(pack), { liveOps: hasReport(entry.slug) });
  save(file, catalog);
  return entry;
}

/** Say of every mountain whether its resort has a live report. */
export function markReports(file) {
  const catalog = JSON.parse(readFileSync(file, "utf8"));
  save(
    file,
    catalog.map((m) => ({ ...m, liveOps: hasReport(m.slug) })),
  );
}
