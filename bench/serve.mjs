// Build the host page against an engine checkout and serve the results.
import { createServer } from "node:http";
import { gzipSync } from "node:zlib";
import fs from "node:fs";
import path from "node:path";
import { build } from "vite";

const here = path.dirname(new URL(import.meta.url).pathname);
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
};

/** `checkout` is a folder that holds `engine/`. Returns path to packed body. */
export async function bundle(checkout, { minify = true } = {}) {
  const { output } = await build({
    root: here + "/host",
    base: "./",
    configFile: false,
    logLevel: "error",
    resolve: { alias: { "@engine": path.resolve(checkout, "engine") } },
    build: { write: false, minify, assetsInlineLimit: 1e6 },
  });
  return new Map(
    output.map((f) => [f.fileName, gzipSync(f.code ?? f.source, { level: 9 })]),
  );
}

/** Serve `/<index>/` from each bundle and `/mountains/` from this checkout. */
export async function serve(bundles, mountains = here + "/../mountains") {
  const packs = new Map();
  const server = createServer((q, r) => {
    const { pathname } = new URL(q.url, "http://x");
    let body, packed;
    if (pathname.startsWith("/mountains/")) {
      const file = path.normalize(pathname.slice("/mountains/".length));
      if (!packs.has(file) && !file.startsWith("..")) {
        const full = path.join(mountains, file);
        if (fs.existsSync(full)) {
          const data = fs.readFileSync(full);
          // Grid files are compressed already.
          packs.set(file, file.endsWith(".bin") ? data : gzipSync(data));
        }
      }
      body = packs.get(file);
      packed = !file.endsWith(".bin");
    } else {
      const [, index, ...rest] = pathname.split("/");
      body = bundles[index]?.get(rest.join("/") || "index.html");
      packed = true;
    }
    if (!body) return r.writeHead(404).end();
    r.writeHead(200, {
      "content-type":
        types[path.extname(pathname) || ".html"] ?? "application/octet-stream",
      "content-length": body.length,
      "cache-control": "no-store",
      ...(packed ? { "content-encoding": "gzip" } : {}),
    });
    r.end(body);
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  return {
    base: `http://127.0.0.1:${server.address().port}/`,
    close: () => server.close(),
  };
}
/** The mountains of a comma-separated list that this checkout has. */
export const built = (slugs) =>
  slugs
    .split(",")
    .filter((s) => fs.existsSync(`${here}/../mountains/${s}/pack`));
export const launchOptions = {
  executablePath: process.env.CHROME || "/usr/bin/google-chrome",
  args: [
    "--no-sandbox",
    "--enable-unsafe-swiftshader",
    ...(process.env.GPU ? [] : ["--use-angle=swiftshader"]),
  ],
};
