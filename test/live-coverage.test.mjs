import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { coverage, registry } from "../pipeline/live/ops/coverage.mjs";
import { sources } from "../pipeline/live/ops/sources.mjs";

const { providers } = registry;

test("every source has an approved provider that lists its mountain, and the reverse", () => {
  const listed = (status) =>
    Object.entries(providers)
      .filter(([, p]) => p.status === status)
      .flatMap(([id, p]) => p.mountains.map((slug) => id + " " + slug))
      .sort();
  assert.deepEqual(
    sources.map((s) => s.provider + " " + s.slug).sort(),
    listed("wired"),
  );
});

test("each listed mountain has one verdict and a map", () => {
  const slugs = Object.values(providers).flatMap((p) => p.mountains);
  assert.deepEqual(slugs, [...new Set(slugs)]);
  for (const slug of slugs) assert.ok(existsSync(`mountains/${slug}`), slug);
});

test("no source reads the website of a provider that said no", () => {
  const site = (url) => new URL(url).hostname.replace(/^www\./, "");
  const refused = ["killington.com"];
  for (const p of Object.values(providers))
    if (p.status === "blocked")
      refused.push(...[p.terms, p.contact].filter(Boolean).map(site));
  for (const { slug, url, page = url } of sources)
    for (const address of [url, page].map(site))
      for (const no of refused)
        assert.ok(address !== no && !address.endsWith("." + no), slug);
});

test("the published table matches the registry", () => {
  assert.ok(
    readFileSync("docs/live-feeds.md", "utf8").includes(coverage(registry)),
    "Run node pipeline/live/ops/coverage.mjs",
  );
});
