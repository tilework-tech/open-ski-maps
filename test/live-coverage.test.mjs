import assert from "node:assert/strict";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { coverage, registry } from "../pipeline/live/ops/coverage.mjs";
import { OPTED_OUT } from "../pipeline/live/ops/opt-out.mjs";
import { refresh } from "../pipeline/live/ops/refresh.mjs";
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

test("the explorer marks exactly the mountains with a source that nobody stopped", () => {
  const catalog = JSON.parse(readFileSync("mountains/index.json", "utf8"));
  const expected = sources.map((s) => s.slug).filter((s) => !OPTED_OUT.has(s));
  assert.deepEqual(
    catalog
      .filter((m) => m.liveOps)
      .map((m) => m.slug)
      .sort(),
    expected.sort(),
    "Run node pipeline/live/ops/coverage.mjs",
  );
});

test("each listed mountain has one verdict and a map", () => {
  const slugs = Object.values(providers).flatMap((p) => p.mountains);
  assert.deepEqual(slugs, [...new Set(slugs)]);
  for (const slug of slugs) assert.ok(existsSync(`mountains/${slug}`), slug);
});

test("no source reads the website of a provider that said no", () => {
  const site = (url) => new URL(url).hostname.replace(/^www\./, "");
  const refused = [];
  for (const p of Object.values(providers))
    if (p.status === "blocked")
      refused.push(...[p.terms, p.contact].filter(Boolean).map(site));
  for (const { slug, url, page = url } of sources)
    for (const address of [url, page].map(site))
      for (const no of refused)
        assert.ok(address !== no && !address.endsWith("." + no), slug);
});

test("a resort that opted out is not read, whatever its verdict", async () => {
  const [source] = sources;
  const out = mkdtempSync(join(tmpdir(), "opted-out-"));
  writeFileSync(join(out, source.slug + ".json"), "{}");
  const [result] = await refresh({
    sources: [source],
    providers,
    packFor: () => assert.fail("read a resort that opted out"),
    out,
    optedOut: new Set([source.slug]),
  });
  assert.match(result.error, /opted out/);
  assert.deepEqual(readdirSync(out), ["index.json"]);
  rmSync(out, { recursive: true });
});

test("the published table matches the registry", () => {
  assert.ok(
    readFileSync("docs/live-feeds.md", "utf8").includes(coverage(registry)),
    "Run node pipeline/live/ops/coverage.mjs",
  );
});
