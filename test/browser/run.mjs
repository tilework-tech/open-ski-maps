// Runs a part of the browser tests, one test at a time:
//   node test/browser/run.mjs --shard=2/10
//   node test/browser/run.mjs --smoke
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { run } from "node:test";
import { spec } from "node:test/reporters";
import { parseArgs } from "node:util";
import { plan, smoke } from "./plan.mjs";

const folder = import.meta.dirname;
const { values } = parseArgs({
  options: { shard: { type: "string" }, smoke: { type: "boolean" } },
});
const [, shard, total] = values.shard?.match(/^(\d+)\/(\d+)$/) ?? [];
if (!values.smoke && !(+shard >= 1 && +shard <= +total))
  throw new Error("Use --smoke, or a shard such as --shard=2/10.");

const timings = JSON.parse(readFileSync(join(folder, "timings.json"))),
  files = readdirSync(folder)
    .filter((file) => file.endsWith(".test.mjs"))
    .sort();
const exactly = (names) =>
  names.map(
    (name) => new RegExp(`^${name.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")}$`),
  );

/** Runs some tests of a file. Resolves with their times, by name. */
async function check({ file, only, skip }) {
  const path = join(folder, file),
    seconds = {};
  let passed = false;
  const events = run({
    files: [path],
    concurrency: false,
    // When the other shards run every test of a file, its `after` runs before a
    // slow `before` is done. The server that this opens would keep it running.
    ...(skip
      ? { testSkipPatterns: exactly(skip), execArgv: ["--test-force-exit"] }
      : { testNamePatterns: exactly(only) }),
  });
  for (const type of ["test:pass", "test:fail"])
    events.on(type, ({ name, nesting, details }) => {
      // A file without a single matching test reports itself.
      if (nesting === 0 && name !== path)
        seconds[name] = Math.max(1, Math.round(details.duration_ms / 1000));
    });
  events.on("test:summary", ({ file, success }) => {
    if (!file) passed = success;
  });
  for await (const text of events.compose(spec)) process.stdout.write(text);
  if (!passed) process.exitCode = 1;
  return seconds;
}

const parts = values.smoke ? smoke : plan(timings, files, +total)[shard - 1];
const always = new Set(smoke.flatMap(({ only }) => only));
for (const part of parts) {
  const seconds = await check(part);
  // Any run that should include a smoke test notices when it was renamed.
  const missing = part.only.filter(
    (name) => always.has(name) && !(name in seconds),
  );
  if (missing.length) {
    console.error(`${part.file} did not run: ${missing.join(", ")}`);
    process.exitCode = 1;
  }
  const known = timings[part.file] ?? {},
    unknown = Object.entries(seconds).filter(([name]) => !(name in known));
  if (part.skip && unknown.length)
    console.log(
      `Without a time in timings.json, so all on shard 1. Add to ${part.file}:\n` +
        JSON.stringify(Object.fromEntries(unknown), null, 2),
    );
}
