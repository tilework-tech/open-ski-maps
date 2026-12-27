/**
 * Write the live weather of every mountain to a folder of static files:
 *
 *   node pipeline/live-weather.mjs --out dist/live/weather [--only stowe,burke]
 *
 * See docs/live-weather.md.
 */
import {
  mkdirSync,
  readdirSync,
  existsSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { conditions } from "../engine/conditions.js";
import { readJson } from "./lib/files.mjs";
import { request } from "./lib/http.mjs";

/** Mountains share forecast cells and stations, so ask for each address once. */
function once(get) {
  const replies = new Map();
  return async (url, options) => {
    if (!replies.has(url))
      replies.set(
        url,
        get(url, options).then(async (r) => [await r.text(), r.status]),
      );
    const [body, status] = await replies.get(url);
    return new Response(body, { status });
  };
}

/** One report per mountain. A failure leaves that mountain's old file alone. */
export async function writeFeed({ out, mountains, fetch, parallel = 3 }) {
  const get = once(fetch),
    waiting = [...mountains],
    written = [],
    failed = [];
  mkdirSync(out, { recursive: true });
  async function work() {
    for (let m = waiting.shift(); m; m = waiting.shift())
      try {
        const report = await conditions(m).fetchWeather({ fetch: get });
        const file = join(out, m.slug + ".json");
        // Readers never see half a file.
        writeFileSync(file + ".part", JSON.stringify(report));
        renameSync(file + ".part", file);
        written.push(m.slug);
      } catch (error) {
        failed.push({ slug: m.slug, reason: error.message });
      }
  }
  await Promise.all(Array.from({ length: parallel }, work));
  return { written, failed };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({
    options: { out: { type: "string" }, only: { type: "string" } },
  });
  if (!values.out) throw new Error("--out needs a folder");
  const root = fileURLToPath(new URL("../mountains", import.meta.url));
  const only = values.only?.split(",");
  const mountains = readdirSync(root)
    .filter((slug) => !only || only.includes(slug))
    .map((slug) => join(root, slug, "pack/mountain.json"))
    .filter(existsSync)
    .map((file) => readJson(file));
  const { written, failed } = await writeFeed({
    out: values.out,
    mountains,
    fetch: (url) => request(url),
  });
  for (const { slug, reason } of failed) console.error(slug + ": " + reason);
  console.log(`${written.length} of ${mountains.length} mountains written`);
  if (!written.length) process.exitCode = 1;
}
