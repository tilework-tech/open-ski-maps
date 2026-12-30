// Writes the coverage tables of docs/live-feeds.md, and which mountains have live
// data in the explorer's list, from providers.json and opt-out.mjs.
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { markReports } from "../../lib/catalog.mjs";

const DOC = "docs/live-feeds.md";
const START = "<!-- coverage: start -->",
  END = "<!-- coverage: end -->";

export const registry = JSON.parse(
  readFileSync(new URL("providers.json", import.meta.url), "utf8"),
);

const verdicts = {
  wired: "Allowed and wired",
  partner: "Allowed only with a key or an agreement",
  blocked: "Blocked by robots.txt, a firewall or a challenge",
  none: "No feed that a program can read",
};

/** The registry as Markdown. */
export function coverage({ checked, providers }) {
  const sections = Object.entries(verdicts).map(([status, title]) => {
    const list = Object.values(providers).filter((p) => p.status === status);
    const count = list.reduce((sum, p) => sum + p.mountains.length, 0);
    const rows = list.map(
      ({ name, mountains, basis, terms, contact }) =>
        `| ${name} | ${mountains.join(", ") || "–"} | ${basis} | ${terms ? `[Terms](${terms})` : "None found"} | ${contact ? `[Contact](${contact})` : "–"} |`,
    );
    return [
      `### ${title}`,
      "",
      `${count} mapped ${count === 1 ? "mountain" : "mountains"}.`,
      "",
      "| Provider | Mountains | Basis | Terms | Ask |",
      "| --- | --- | --- | --- | --- |",
      ...rows,
    ].join("\n");
  });
  return [START, `Checked ${checked}.`, ...sections, END].join("\n\n");
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const doc = readFileSync(DOC, "utf8"),
    [before] = doc.split(START),
    [, after] = doc.split(END);
  writeFileSync(DOC, before + coverage(registry) + after);
  markReports("mountains/index.json");
}
