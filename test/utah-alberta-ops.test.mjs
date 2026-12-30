import { load } from "./packs.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { sources } from "../pipeline/live/ops/sources.mjs";
import { matchFeatures } from "../pipeline/live/ops/match.mjs";
import { readStatus } from "../pipeline/live/ops/read.mjs";
import { convert } from "../pipeline/live/ops/refresh.mjs";

function source(slug) {
  const item = sources.find((s) => s.slug === slug);
  assert.ok(item, slug);
  return item;
}

for (const slug of ["brian-head", "nordic-valley"])
  test(slug + " distinguishes holds from closed trails", () => {
    const rows = readStatus(
      `<ul><li class="m-lift-status-on-hold"><h3>Midway</h3><span class="m-status-on-hold">On hold</span></li>
 <li class="m-filter-target m-filter-status m-filter-value-groomed"><h4>Hill</h4><span class="m-status-closed">Closed</span></li></ul>`,
      source(slug),
    );
    assert.deepEqual(
      rows.map((r) => [r.kind, r.name, r.open, r.groomed]),
      [
        ["lift", "Midway", null, undefined],
        ["trail", "Hill", false, true],
      ],
    );
  });

test("Castle Mountain ignores expected openings and reads the grooming icon independently", () => {
  const rows = readStatus(
    `<table class="cml-lifts"><tbody><tr><td></td><td>East</td><td><img alt="Expected"></td><td>Open soon</td></tr></tbody></table>
 <table class="cml-trails"><tbody><tr><td></td><td>Forest</td><td><img src="/Open.svg"></td><td><img src="/D-ND.svg"> Not Groomed</td></tr>
 <tr><td></td><td>Lake</td><td><img src="/Closed.svg"></td><td><img src="/D-D.svg"></td></tr></tbody></table>`,
    source("castle-mountain"),
  );
  assert.deepEqual(
    rows.map((r) => [r.name, r.open, r.groomed]),
    [
      ["East", null, undefined],
      ["Forest", true, false],
      ["Lake", false, true],
    ],
  );
});

test("Eagle Point reads each lift heading and each run without counting Terrain Parks as a lift", () => {
  const table = (name, status) =>
    `<table class="runs-table"><tr class="label-status-row"><td class="label">${name}</td><td class="main-status">closed</td></tr><tr></tr><tr><td>Peak</td><td>${status}</td><td>Groomed</td></tr></table>`;
  const rows = readStatus(
    table("West", "Open") + table("Terrain Parks", "Closed"),
    source("eagle-point"),
  );
  assert.deepEqual(
    rows.map((r) => [r.kind, r.name, r.open, !!r.park]),
    [
      ["lift", "West", false, false],
      ["trail", "Peak", true, false],
      ["trail", "Peak", false, true],
    ],
  );
});

test("Marmot Basin separates lift hours and trail grooming from actual status", () => {
  const group = (title, status) =>
    `<div class="lf-status-group"><h2>${title}</h2><div class="uk-grid"><div><h3 class="lf-status-heading">East</h3><p>Open 9 AM</p><div class="lf-status-container"><div class="lf-status-status">${status}</div>${title.includes("Trail") ? '<div class="lf-status-status"><div class="is-status--open"></div>Groomed</div>' : ""}</div></div></div></div>`;
  const rows = readStatus(
    group("Lift Status", "closed") + group("North Trail Status", "closed"),
    source("marmot-basin"),
  );
  assert.deepEqual(
    rows.map((r) => [r.kind, r.name, r.open]),
    [
      ["lift", "East", false],
      ["trail", "East", false],
    ],
  );
  assert.equal(rows[1].groomed, true);
});

test("Cherry Peak dates the displayed rows and skips incomplete rows without shifting names", () => {
  const dataStore = {
    recordInfosByDatasetId: { report: { itemIds: ["current", "prior"] } },
    recordsByCollectionId: {
      weather_data_output: {
        current: { _updatedDate: { $date: "2026-12-29T14:00:00.000Z" } },
        prior: { _updatedDate: { $date: "2026-12-20T14:00:00.000Z" } },
      },
    },
  };
  const table = (name, row) =>
    `<div data-testid="mesh-container-content"><div><h2>${name}</h2></div><div><h2>Status</h2></div><div><h2>Groomed</h2></div><div data-testid="mesh-container-content"><p>Broken</p><p>Open</p></div><div data-testid="mesh-container-content">${row}</div></div>`;
  const text =
    `<script type="application/json" id="wix-warmup-data">${JSON.stringify({ appsWarmupData: { dataBinding: { dataStore } } })}</script>` +
    table("LIFTS", "<p>East</p><p>Closed</p><p>Ungroomed</p>") +
    table("Easiest Trails", "<p>West</p><p>Open</p><p>Groomed</p>");
  const feed = source("cherry-peak");
  const read = (now) =>
    convert(
      { text },
      feed,
      {
        timeZone: "America/Denver",
        lifts: [{ id: "1", name: "East" }],
        trails: [{ id: "2", name: "West" }],
      },
      new Date(now),
    ).file;
  const file = read("2026-12-30T16:00Z");
  assert.equal(file.reportedOn, "2026-12-29");
  assert.equal(file.today.lifts["1"].open, false);
  assert.deepEqual(file.today.groomedTrails, ["2"]);
  assert.deepEqual(
    readStatus(text, feed).map((r) => r.name),
    ["East", "West"],
  );
  assert.throws(() => read("2027-01-02T16:00Z"), /days old/);
});

for (const [slug, display, id] of [
  ["nordic-valley", "Cub", "257799883"],
  ["cherry-peak", "Little Bit", "770898919"],
  ["castle-mountain", "Sundance (Blue) Chair", "151401805"],
  ["castle-mountain", "Tamarack (Red) Chair", "151401800"],
])
  test(slug + " matches the reported lift " + display, () => {
    const { status } = matchFeatures(
      [{ kind: "lift", name: display, open: true }],
      load(slug),
      source(slug).aliases,
    );
    assert.equal(status.get(id), true);
  });
