// Every built mountain plus the invented one, ready for the renderer.
import { existsSync, readdirSync } from "node:fs";
import { createPack } from "../engine/pack.js";
import { readPack } from "../pipeline/lib/files.mjs";
import { resort } from "./fixtures/resort.mjs";

const root = new URL("../mountains/", import.meta.url).pathname;
// A configured mountain without a pack must fail, not vanish from the tests.
export const slugs = readdirSync(root).filter((s) =>
  ["/config.json", "/pack/mountain.json"].some((f) => existsSync(root + s + f)),
);
export const folder = (slug) => root + slug + "/pack";
export const load = (slug) => createPack(readPack(folder(slug)));
export const invented = createPack(resort());
/** One mountain at a time: 40 decoded packs need more than a gigabyte. */
export function* every() {
  yield invented;
  for (const slug of slugs) yield load(slug);
}
