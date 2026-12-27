#!/usr/bin/env node
// Validate packs: every built mountain, or the folders given as arguments.
import { existsSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { readPack } from "./lib/files.mjs";
import { validatePack } from "./lib/validate.mjs";

const root = resolve(import.meta.dirname, "../mountains");
const folders =
  process.argv.length > 2
    ? process.argv.slice(2)
    : readdirSync(root)
        .map((s) => join(root, s, "pack"))
        .filter((p) => existsSync(join(p, "mountain.json")));
let failed = !folders.length;
for (const folder of folders) {
  let problems;
  try {
    problems = validatePack(readPack(folder));
  } catch (error) {
    problems = [error.message];
  }
  failed ||= problems.length > 0;
  console.log((problems.length ? "FAIL " : "ok   ") + folder);
  for (const p of problems) console.log("     - " + p);
}
process.exit(failed ? 1 : 0);
