import assert from "node:assert/strict";
import { test } from "node:test";
import { operations } from "../engine/operations.js";
import { convert } from "../pipeline/live/ops/refresh.mjs";
import { sources } from "../pipeline/live/ops/sources.mjs";

const now = new Date("2026-12-29T17:00:00Z");
const park = (name, id = "p") => ({ name, id, type: "trail", park: true });
const live = (slug, text, trails) =>
  convert(
    { text, extra: {} },
    sources.find((s) => s.slug === slug),
    { lifts: [], trails },
    now,
  ).file;

const powder = (date) =>
  JSON.stringify({
    LastUpdate: "2026-12-29",
    SnowReport: {
      LastUpdate: date,
      SnowBaseRangeCM: "100 - 120",
      BaseArea: {},
      TotalParkFeatures: 80,
      OpenHalfpipes: 2,
    },
    MountainAreas: [
      {
        Lifts: [],
        Trails: [
          {
            Name: "Main Park",
            TrailIcon: "Park",
            TerrainParkFeatures: 12,
            StatusEnglish: "open",
          },
          {
            Name: "Main Pipe",
            TrailIcon: "Halfpipe",
            StatusEnglish: "closed",
            TerrainParkFeatures: 0,
          },
        ],
      },
    ],
  });

test("Mountain Powder uses the park's own count and the separate pipe report", () => {
  const main = park("Main Park"),
    pipe = park("Main Park Half Pipe", "h");
  const report = live("mammoth-mountain", powder("2026-12-29"), [main, pipe]);
  assert.deepEqual(report.today.closedTrails, ["h"]);
  assert.deepEqual(report.today.openParks, ["p"]);
  assert.deepEqual(report.today.parkCounts, { p: { total: 12 } });
  const ops = operations();
  assert.ok(ops.use(report, now));
  assert.deepEqual(ops.parkCounts(main), { total: 12 });
  assert.equal(ops.parkCounts(pipe), null);
  assert.throws(
    () => live("mammoth-mountain", powder("2026-01-08"), [main, pipe]),
    /days old/,
  );
});

test("Boyne reports open jumps and jibs per park, preserving zero and leaving blanks unknown", () => {
  const report = live(
    "loon",
    JSON.stringify({
      updated: "2026-12-29",
      currentConditions: { resortLocations: { location: [{}] } },
      facilities: {
        areas: {
          area: [
            {
              freestyleTerrain: {
                parks: {
                  park: [
                    {
                      name: "North",
                      status: "Open",
                      jibsOpen: "0",
                      jumpsOpen: "4",
                    },
                    {
                      name: "South",
                      status: "Closed",
                      jibsOpen: "",
                      jumpsOpen: "2-4",
                    },
                  ],
                },
              },
            },
          ],
        },
      },
    }),
    [park("North"), park("South", "s")],
  );
  assert.deepEqual(report.today.closedTrails, ["s"]);
  assert.deepEqual(report.today.parkCounts, { p: { jibs: 0, jumps: 4 } });
});

test("Killington's park report takes precedence over a same-name alpine trail", () => {
  const row = (type, name, status) =>
    `<div class="trail-row" data-type="${type}" data-trail-status="${status}" data-features="s,m,l"><span class="trail-name">${name}</span></div>`;
  const report = live(
    "killington",
    "Updated December 29, 2026" +
      row("alpine_trail", "Timberline", "open") +
      row("terrain_park_trail", "Timberline Park", "closed") +
      row("terrain_park_trail", "The Stash", "open"),
    [
      park("Timberline"),
      { name: "Timberline", id: "run" },
      park("The Stash", "s"),
    ],
  );
  assert.deepEqual(report.today.closedTrails, ["p"]);
  assert.deepEqual(report.today.unreportedTrails, []);
  assert.equal(report.today.parkCounts, undefined);
});

test("Vail Resorts does not open a park based on the underlying alpine run", () => {
  const feed = {
    Lifts: [],
    GroomingAreas: [
      {
        Trails: [
          { Name: "Freeway", Difficulty: 2, IsOpen: true },
          { Name: "Freeway Terrain Park", Difficulty: 5, IsOpen: false },
          { Name: "Eldorado Terrain Park", Difficulty: 2, IsOpen: true },
        ],
      },
    ],
  };
  const report = live(
    "breckenridge",
    "FR.TerrainStatusFeed = " + JSON.stringify(feed),
    [
      park("Freeway Terrain Park & Pipe"),
      park("Eldorado Terrain Park", "e"),
      { name: "Freeway", id: "run" },
    ],
  );
  assert.deepEqual(report.today.closedTrails, ["p"]);
  assert.deepEqual(report.today.unreportedTrails, ["e"]);
});

test("the map ignores invalid counts and uses the selected day's report", () => {
  const ops = operations(),
    north = park("North");
  const day = {
    lifts: {},
    closedTrails: [],
    unreportedTrails: [],
    openParks: ["p"],
  };
  const current = {
    fetchedAt: now.toISOString(),
    today: {
      ...day,
      parkCounts: {
        p: {
          total: 4,
          rails: 0,
          halfpipes: "1",
          jibs: -1,
          jumps: 2.5,
          other: 8,
        },
      },
    },
    previousDay: {
      date: "2026-12-28",
      snapshots: [
        {
          ...day,
          at: "2026-12-28T17:00:00Z",
          parkCounts: { p: { superpipes: 1 } },
        },
      ],
    },
  };
  assert.ok(
    ops.use(current, now, (t) => new Date(t).toISOString().slice(0, 10)),
  );
  assert.deepEqual(ops.parkCounts(north), { total: 4, rails: 0 });
  assert.deepEqual(ops.parkCounts(north, true), { superpipes: 1 });
  assert.equal(ops.parkCounts({ ...north, park: false }), null);
  ops.use(null);
  assert.equal(ops.parkCounts(north), null);
});

test("a legacy report cannot implicitly open parks that were added after it was cached", () => {
  const ops = operations(),
    north = park("North");
  const today = { lifts: {}, closedTrails: [], unreportedTrails: [] };
  const use = (extra) =>
    ops.use(
      { fetchedAt: now.toISOString(), today: { ...today, ...extra } },
      now,
    );
  use({});
  assert.equal(ops.reported(north), false);
  assert.equal(ops.closed(north), true);
  use({ openParks: ["p"] });
  assert.equal(ops.reported(north), true);
  assert.equal(ops.closed(north), false);
  use({ openParks: ["p"], unreportedTrails: ["p"] });
  assert.equal(ops.reported(north), false);
  use({ closedTrails: ["p"] });
  assert.equal(ops.reported(north), true);
  assert.equal(ops.closed(north), true);
});
