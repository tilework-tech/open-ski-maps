import assert from "node:assert/strict";
import { test } from "node:test";
import { robots } from "../pipeline/live/ops/robots.mjs";

const agent = "OpenSkiMapsBot";

test("the group that names the agent replaces the general one", () => {
  const text = `User-agent: *
Disallow: /

User-agent: googlebot
User-agent: openskimapsbot
Disallow: /private
Crawl-delay: 20`;
  const rules = robots(text, agent);
  assert.equal(rules.allows("/snow-report"), true);
  assert.equal(rules.allows("/private/page"), false);
  assert.equal(rules.delay, 20);
  assert.equal(robots(text, "OtherBot").allows("/snow-report"), false);
});

test("the longest matching rule wins, and a tie allows", () => {
  const rules = robots(
    `User-agent: *
Disallow: /api
Allow: /api/public
Disallow: /same
Allow: /same`,
    agent,
  );
  assert.equal(rules.allows("/api/lifts"), false);
  assert.equal(rules.allows("/api/public/lifts"), true);
  assert.equal(rules.allows("/same"), true);
});

test("wildcards, end marks, queries and comments follow the standard", () => {
  const rules = robots(
    `User-agent: * # everyone
Disallow: /*.json$
Disallow: /*?format=
Disallow: # nothing
Sitemap: https://example.com/sitemap.xml`,
    agent,
  );
  assert.equal(rules.allows("/feed.json"), false);
  assert.equal(rules.allows("/feed.json/about"), true);
  assert.equal(rules.allows("/report?format=xml"), false);
  assert.equal(rules.allows("/report"), true);
});

test("rules for the same agent in separate groups combine", () => {
  const rules = robots(
    "User-agent: *\nDisallow: /a\n\nUser-agent: bing\nDisallow: /b\n\nUser-agent: *\nDisallow: /c",
    agent,
  );
  assert.deepEqual(
    ["/a", "/b", "/c"].map((path) => rules.allows(path)),
    [false, true, false],
  );
});

test("percent-encoded and plain spellings of a path match the same rule", () => {
  const rules = robots(
    "User-agent: *\nDisallow: /météo\nDisallow: /a%2Db",
    agent,
  );
  assert.equal(rules.allows("/m%C3%A9t%C3%A9o"), false);
  assert.equal(rules.allows("/a-b"), false);
});

test("a group may name the agent with a version", () => {
  const rules = robots("User-agent: OpenSkiMapsBot/1.0\nDisallow: /", agent);
  assert.equal(rules.allows("/report"), false);
});
