// The status reports of the resorts on the coast and in the Kootenays.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readNotes, readSnow, readStatus } from "../pipeline/live/ops/read.mjs";
import { convert } from "../pipeline/live/ops/refresh.mjs";
import { sources } from "../pipeline/live/ops/sources.mjs";

const readAs = (slug, html) =>
  readStatus(
    html,
    sources.find((s) => s.slug === slug),
  );

test("RED's report keeps holds apart, reads each shared run once and dates itself", () => {
  const run = (id, name, status, grooming, updated_at) => ({
    runId: id,
    run: { id, name, status, grooming, updated_at },
  });
  const shared = run("9", "Charlie", "OPEN", "GROOMED", "2026-12-28T16:40:00Z");
  const page = JSON.stringify({
    lifts: [
      {
        name: "Alpha Chair (2)",
        status: "CLOSED",
        // Late in the afternoon it is already the next day in UTC.
        updated_at: "2026-12-30T00:30:00Z",
        runs: [shared, run("8", "Delta (Upper)", "CLOSED", "NOT_GROOMED", "")],
      },
      {
        name: "Bravo Chair (quad)",
        status: "HOLD",
        updated_at: "2026-12-29T18:00:00Z",
        runs: [shared],
      },
    ],
    park: { name: "Terrain Park", status: "OPEN", grooming: "GROOMED" },
  });
  const red = sources.find((s) => s.slug === "red-mountain");
  assert.deepEqual(readStatus(page, red), [
    { kind: "lift", name: "Alpha Chair", open: false },
    { kind: "lift", name: "Bravo Chair", open: null, state: "hold" },
    { kind: "trail", name: "Charlie", open: true, groomed: true },
    { kind: "trail", name: "Delta (Upper)", open: false, groomed: false },
    {
      kind: "trail",
      name: "Terrain Park",
      park: true,
      open: true,
      groomed: true,
    },
  ]);
  assert.equal(red.updated(page), "2026-12-29");
  const station = JSON.stringify({
    MountainReport: { Metric24hours: 4, MetricAlpineSnowDepth: 117 },
  });
  assert.deepEqual(readSnow(page, red, { snow: station }), {
    baseDepth_cm: 117,
    snowfall24h_cm: 4,
  });
  assert.equal(readSnow(page, red, {}), null);
});

test("Mount Washington's pills give status, and its tags stay out of the names", () => {
  const row = (name, pill, tag = "") =>
    `<div class="pgri-clist__row"><span class="pgri-clist__name">
      <span class="pgri-clist__diff" aria-hidden="true"></span> ${name}
      <span class="pgri-clist__tags">${tag && `<span class="pgri-clist__tag">${tag}</span>`}</span></span>
      <span class="pgri-clist__pill pgri-clist__pill--${pill.toLowerCase()}">${pill}</span></div>`;
  const list = (kind, rows) =>
    `<div class="pgri-clist pgri-clist--${kind}">${rows.join("")}</div>`;
  const stat = (value, label) => `<h4>${value}</h4><p>${label}</p>`;
  const page =
    `<p>The snowbase at 1100 metres is 188 cm.</p>` +
    stat(295, "Mid · 1400m") +
    stat(193, "Base · 1100m") +
    stat(10, "Overnight") +
    stat(30, "24 Hours") +
    list("lifts", [row("Alpha Quad", "Open"), row("Bravo", "Closed")]) +
    list("trails", [
      row("Charlie Lower", "Open", "Snowmaking"),
      row("Delta", "Closed"),
      row("Echo", "Hold"),
      row("Foxtrot Terrain Park", "Open", "Snowmaking"),
    ]);
  assert.deepEqual(readAs("mount-washington-bc", page), [
    { kind: "lift", name: "Alpha Quad", open: true },
    { kind: "lift", name: "Bravo", open: false },
    { kind: "trail", name: "Charlie Lower", open: true },
    { kind: "trail", name: "Delta", open: false },
    { kind: "trail", name: "Echo", open: null, state: "hold" },
    { kind: "trail", name: "Foxtrot Terrain Park", park: true, open: true },
  ]);
  const washington = sources.find((s) => s.slug === "mount-washington-bc");
  assert.deepEqual(readSnow(page, washington), {
    baseDepth_cm: 193,
    baseMax_cm: 295,
    snowfall24h_cm: 30,
  });
});

test("Whitewater's grooming marks never open a run, but its closures count", () => {
  const cell = (group, run, name) =>
    `<tr><td>Easiest</td><td> ${name} </td><td>
      <span data-update-lift="${group}" data-update-run="${run}">Loading status</span></td></tr>`;
  const item = (group, run, name) =>
    `<div class="status__item"><h3 class="status__item__heading"> ${name} </h3>
      <span data-update-lift="${group}" data-update-run="${run}">loading status</span></div>`;
  const page =
    item("terrain", "alpha_chair", "Alpha Chair") +
    item("terrain", "bravo_tow", "Bravo Tow") +
    item("avalanche", "charlie", "Charlie") +
    item("avalanche", "golf", "Golf") +
    `<table>${cell("alpha_lift", "delta", "Delta")}${cell("alpha_lift", "echo_s", "Echo&#039;s")}
      ${cell("nordic_trails", "foxtrot", "Foxtrot")}</table>`;
  const status = JSON.stringify({
    update_date: "Updated on Dec 29, 2026 at 16:00",
    lifts: {
      terrain: {
        runs: { alpha_chair: { key: "open" }, bravo_tow: { key: "standby" } },
      },
      avalanche: {
        runs: { charlie: { key: "closed" }, golf: { key: "open" } },
      },
      alpha_lift: {
        runs: { delta: { key: "fresh" }, echo_s: { key: "ungroomed" } },
      },
      nordic_trails: { runs: { foxtrot: { key: "closed" } } },
    },
  });
  const whitewater = sources.find((s) => s.slug === "whitewater");
  assert.deepEqual(readStatus(page, whitewater, { status }), [
    { kind: "lift", name: "Alpha Chair", open: true },
    { kind: "lift", name: "Bravo Tow", open: null, state: "hold" },
    { kind: "trail", name: "Charlie", open: false },
    // The closure ended, but nobody said that the run is open.
    { kind: "trail", name: "Golf", open: null },
    { kind: "trail", name: "Delta", open: null, said: "fresh" },
    { kind: "trail", name: "Echo's", open: null, said: "ungroomed" },
  ]);
});
test("a missing or old status file at Whitewater gives no status", () => {
  const page = `<div class="status__item"><h3 class="status__item__heading">Alpha Chair</h3>
      <span data-update-lift="terrain" data-update-run="alpha_chair"></span></div>`,
    whitewater = sources.find((s) => s.slug === "whitewater"),
    pack = {
      lifts: [{ id: "1", name: "Alpha Chair", archetype: "quad" }],
      trails: [],
      timeZone: "America/Vancouver",
    },
    now = new Date("2026-12-29T23:00:00Z");
  const answer = (day) => ({
    status: JSON.stringify({
      update_date: `Updated on Dec ${day}, 2026 at 16:00`,
      lifts: { terrain: { runs: { alpha_chair: { key: "open" } } } },
    }),
  });
  const read = (extra) => convert({ text: page, extra }, whitewater, pack, now);
  assert.equal(read(answer(29)).file.today.lifts["1"].open, true);
  assert.throws(() => read(answer(20)), /days old/);
  assert.throws(() => read({}), /no date/i);
});

test("Kimberley's lifts, snow and words come out of the script that fills its page", () => {
  const set = (id, value) =>
    `if (parent.document.getElementById('${id}')) {parent.document.getElementById('${id}').innerHTML= "${value}";}`;
  const lift = (id, name, status, more = "") =>
    set(
      `snowReport${id}Status`,
      `${name}: <span style='color:#b22c1b;'>${status}</span> ${more}`,
    );
  const page = `<html><body><script>${[
    set("snowReportNewSnowFall24", "3 "),
    set("snowReportNewSnowFallPack", "70 "),
    set("snowReportTH_SnowreportLiftsSaveDate", "Dec 29, 2026  "),
    // The hours of a closed lift name no status.
    lift("Alpha", "ALPHA EXPRESS QUAD", "OPEN", "| <i>Closes at 9:00pm</i>"),
    lift("Bravo", "BRAVO", "CLOSED", "| <i>Opens at 9:00am</i>"),
    lift("Charlie", "CHARLIE T-BAR", "ON HOLD"),
    // A part of the mountain is no lift.
    set("snowReportFaceDeltaStatus", "DELTA RIDGE<br><span>OPEN</span><br>"),
    set(
      "SnowreportComments",
      "<p>6:00 am update.&nbsp;</p><p>We&#39;ve had 30 cm.</p>",
    ),
  ].join("\n")}</script></body></html>`;
  const kimberley = sources.find((s) => s.slug === "kimberley");
  assert.deepEqual(readStatus(page, kimberley), [
    { kind: "lift", name: "ALPHA EXPRESS QUAD", open: true },
    { kind: "lift", name: "BRAVO", open: false },
    { kind: "lift", name: "CHARLIE T-BAR", open: null, state: "hold" },
  ]);
  assert.match(kimberley.updated(page), /Dec 29, 2026/);
  assert.deepEqual(readSnow(page, kimberley), {
    baseDepth_cm: 70,
    snowfall24h_cm: 3,
  });
  assert.deepEqual(readNotes(page, kimberley), [
    "6:00 am update. We've had 30 cm.",
  ]);
});

test("Cypress leaves out its cross-country area and takes snow where it is measured", () => {
  const cm = (centimeters) => ({
    inches: String(centimeters / 2.54),
    centimeters: String(centimeters),
  });
  const place = (name, base, fresh) => ({
    name,
    baseMin: cm(base),
    baseMax: cm(base),
    snow24Hours: cm(fresh),
  });
  const area = (name, trail) => ({
    name,
    trails: { trail: [{ name: trail, status: "Open", groomed: true }] },
  });
  const feed = JSON.stringify({
    currentConditions: {
      resortLocations: {
        location: [
          place("Base", 0, 28),
          place("Mid Mountain", 193, 13),
          place("Nordic", 112, 5),
        ],
      },
    },
    facilities: {
      areas: {
        area: [area("Alpha Express", "Bravo"), area("Nordic Lower", "Charlie")],
      },
    },
  });
  const cypress = sources.find((s) => s.slug === "cypress-mountain");
  assert.deepEqual(readStatus(feed, cypress), [
    { kind: "trail", name: "Bravo", open: true, groomed: true },
  ]);
  assert.deepEqual(readSnow(feed, cypress), {
    baseDepth_cm: 193,
    snowfall24h_cm: 13,
  });
});
