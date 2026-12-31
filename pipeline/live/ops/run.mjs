// Refreshes live lift and trail status:
//   node pipeline/live/ops/run.mjs [--out <folder>] [--only <slug,slug>] [--names]
// --names also prints the names that did not match, and the status words that
// status.mjs does not know. See docs/live-feeds.md.
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { registry } from "./coverage.mjs";
import { refresh } from "./refresh.mjs";
import { sources } from "./sources.mjs";

const { values } = parseArgs({
  options: {
    out: { type: "string", default: ".cache/live/ops" },
    only: { type: "string" },
    names: { type: "boolean", default: false },
  },
});
const only = values.only?.split(",");
const chosen = sources.filter((s) => !only || only.includes(s.slug));
const missing = only?.filter((slug) => !chosen.some((s) => s.slug === slug));
if (missing?.length) throw new Error("No source for " + missing.join(", "));

const layer = (slug, name) =>
  JSON.parse(
    readFileSync(
      new URL(`../../../mountains/${slug}/pack/${name}.json`, import.meta.url),
      "utf8",
    ),
  );
const results = await refresh({
  sources: chosen,
  providers: registry.providers,
  packFor: (slug) => ({
    lifts: layer(slug, "lifts").features,
    trails: layer(slug, "trails").features,
    timeZone: layer(slug, "mountain").timezone,
  }),
  out: values.out,
});

const part = ({ reported, open, mapped }) =>
  `${open} open of ${reported} reported, ${mapped} mapped`;
for (const r of results) {
  if (r.error) console.log(`✗ ${r.slug}: ${r.error}`);
  else
    console.log(
      `✓ ${r.slug}: lifts ${part(r.lifts)}; trails ${part(r.trails)}; ${r.groomed ?? "no"} groomed; base ${r.snow?.baseDepth_cm ?? "?"} cm, new ${r.snow?.snowfall24h_cm ?? "?"} cm; ${r.acres ?? "?"} acres open`,
    );
  if (values.names && !r.error) {
    console.log("    not on the map: " + r.unmatched.join(", "));
    console.log("    not in the report: " + r.unreported.join(", "));
    if (r.conflicts.length)
      console.log("    contradictory: " + r.conflicts.join(", "));
    if (r.unknown.length)
      console.log(
        "    unknown status words: " +
          r.unknown.map(([words, n]) => `${words} ×${n}`).join(", "),
      );
  }
}
const good = results.filter((r) => !r.error).length;
console.log(`${good} of ${results.length} mountains refreshed`);
const having = (test) => results.filter((r) => !r.error && test(r)).length;
console.log(
  `${having((r) => r.groomed)} with groomed runs, ${having((r) => r.snow?.baseDepth_cm)} with base depth, ${having((r) => (r.snow?.snowfall24h_cm ?? null) !== null)} with snowfall, ${having((r) => r.acres !== null)} with open acres`,
);
if (!good) process.exitCode = 1;
