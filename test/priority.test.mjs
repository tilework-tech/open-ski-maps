import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { rank } from "../tools/rank-resorts.mjs";

const area = (id, { at = [-72, 44], ...more } = {}) => ({
  properties: {
    id,
    name: "Resort " + id,
    status: "operating",
    activities: ["downhill"],
    sources: [{ type: "openstreetmap", id: "way/1" }],
    places: [{ iso3166_1Alpha2: "US", iso3166_2: "US-VT" }],
    viewportHint: { center: at },
    statistics: {
      minElevation: 300,
      maxElevation: 900,
      lifts: { byType: { chair_lift: { count: 8 } } },
      runs: {
        byActivity: {
          downhill: {
            byDifficulty: {
              easy: { count: 30, lengthInKm: 20 },
              expert: { count: 20, lengthInKm: 10 },
            },
          },
        },
      },
    },
    ...more,
  },
});
const ids = (list) => list.map((r) => r.source.split("obj=")[1]);

test("a resort with more vertical, runs and lifts ranks higher", () => {
  const small = area("small");
  small.properties.statistics = {
    minElevation: 300,
    maxElevation: 400,
    lifts: { byType: { rope_tow: { count: 1 } } },
    runs: {
      byActivity: {
        downhill: { byDifficulty: { easy: { count: 4, lengthInKm: 1 } } },
      },
    },
  };
  const ranked = rank([small, area("big")], []);
  assert.deepEqual(ids(ranked), ["big", "small"]);
  assert.deepEqual(
    ranked.map((r) => r.rank),
    [1, 2],
  );
  assert.equal(ranked[0].vertical_m, 600);
  assert.equal(ranked[0].trails, 50);
  assert.equal(ranked[0].lifts, 8);
});

test("closed, foreign, cross-country and unmapped areas stay out", () => {
  const abroad = [{ iso3166_1Alpha2: "FR", iso3166_2: "FR-73" }];
  const noLifts = area("no-lifts");
  noLifts.properties.statistics.lifts = { byType: {} };
  assert.deepEqual(
    ids(
      rank(
        [
          area("open"),
          area("gone", { status: "abandoned" }),
          area("abroad", { places: abroad }),
          area("nordic", { activities: ["nordic"] }),
          noLifts,
        ],
        [],
      ),
    ),
    ["open"],
  );
});

test("a resort without an outline of its own still counts by its runs and lifts", () => {
  const sources = [{ type: "skimap.org", id: "1" }];
  assert.deepEqual(ids(rank([area("no-outline", { sources })], [])), [
    "no-outline",
  ]);
});

test("one resort with two records is listed once, under a plain name", () => {
  const name = "Summit Mountain;Summit, Q123";
  const ranked = rank(
    [area("a", { name }), area("b", { name, at: [-72.005, 44] })],
    [],
  );
  assert.deepEqual(
    ranked.map((r) => r.name),
    ["Summit Mountain"],
  );
});

test("the list says which resorts already have a map", () => {
  const catalog = [
    { slug: "by-id", center: [0, 0], source: "https://x/?obj=one" },
    // Upstream IDs change, so a map is also known by where it is.
    {
      slug: "by-place",
      center: [-110.001, 43],
      source: "https://resort.example",
    },
  ];
  const ranked = rank(
    [
      area("one"),
      area("two", { at: [-110, 43] }),
      area("three", { at: [-111, 43] }),
    ],
    catalog,
  );
  assert.deepEqual(
    ranked.map((r) => [r.source.split("obj=")[1], r.status, r.slug]).sort(),
    [
      ["one", "live", "by-id"],
      ["three", "next", undefined],
      ["two", "live", "by-place"],
    ],
  );
});

test("the published list is current: 250 resorts, each marked as the explorer has it", () => {
  const { resorts } = JSON.parse(readFileSync("pipeline/top-250-na.json"));
  const mapped = new Set(
    JSON.parse(readFileSync("mountains/index.json")).map((m) => m.slug),
  );
  assert.equal(resorts.length, 250);
  assert.equal(new Set(resorts.map((r) => r.source)).size, 250);
  for (const { slug, status } of resorts)
    assert.equal(status === "live", mapped.has(slug), slug);
  const listed = resorts.filter((r) => r.slug).map((r) => r.slug);
  assert.equal(new Set(listed).size, listed.length);
  for (const slug of ["killington", "stowe", "mammoth-mountain"])
    assert.ok(listed.includes(slug), slug);
  for (const name of [/^Breckenridge/, /^Vail/, /^Whistler/])
    assert.equal(resorts.filter((r) => name.test(r.name)).length, 1, name);
});
