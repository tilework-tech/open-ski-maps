import { load } from "./packs.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { convert } from "../pipeline/live/ops/refresh.mjs";
import { sources } from "../pipeline/live/ops/sources.mjs";

const now = new Date("2026-12-30T19:00Z");
const report = (slug, text, lift, timeZone) => {
  const source = sources.find((s) => s.slug === slug);
  assert.ok(source, slug);
  const pack = {
    timeZone,
    lifts: [{ name: lift, id: "1" }],
    trails: [
      { name: "Ridge", id: "2" },
      { name: "Valley", id: "3" },
    ],
  };
  return convert({ text }, source, pack, now).file;
};

test("Lookout Pass checks the date and separates chair status from grooming", () => {
  const read = (date) =>
    report(
      "lookout-pass",
      `Last updated: ${date} at 8 AM
    <div class="powderwatch-lift"><div class="lift-header"><h4>Chair 4: Success Triple</h4>
    <div class="lift-status">Closed</div></div></div>
    <table class="slopes-table"><tr class="slope-row">
    <td class="trail-name">Ridge</td><td class="status-badge">Open</td>
    <td class="groomed-badge yes">Yes</td></tr></table>`,
      "Chair 4",
      "America/Los_Angeles",
    );
  const { today } = read("December 30, 2026");
  assert.equal(today.lifts["1"].open, false);
  assert.deepEqual(today.groomedTrails, ["2"]);
  assert.deepEqual(today.unreportedTrails, ["3"]);
  assert.throws(() => read("December 25, 2026"), /days old/);
});

test("Grand Targhee reads winter downhill rows without counting Nordic or summer status", () => {
  const trail = (
    name,
    status,
    detail,
  ) => `<article class="node--type-trail season-winter">
    <div class="title">Intermediate ${name}</div><div class="detail">${detail}</div>
    <div class="status">${status}</div></article>`;
  const { today } = report(
    "grand-targhee",
    `<div class="lifts-trails">
    <article class="node--type-lift season-winter"><div class="title"><button>Summit</button></div><div class="status">Open</div></article>
    <article class="node--type-lift season-summer"><div class="title"><button>Summit</button></div><div class="status">Closed</div></article>
    <div class="accordion-content">${trail("Ridge", "Open", "Groomed (PM)")}${trail("Valley", "Closed", "Groomed (AM)")}</div>
    ${trail("Valley", "Open", "Groomed (AM)")}</div>`,
    "Summit",
    "America/Denver",
  );
  assert.equal(today.lifts["1"].open, true);
  assert.deepEqual(today.closedTrails, ["3"]);
  assert.deepEqual(today.groomedTrails, ["2", "3"]);
});

test("closing a terrain park leaves its separately reported downhill run open", () => {
  for (const [slug, name, text] of [
    [
      "grand-targhee",
      "Sweetwater",
      `<div class="lifts-trails"><div class="accordion-content">
      <div class="node--type-trail season-winter"><div class="title">Intermediate Sweetwater</div><div class="status">Open</div></div>
      <div class="node--type-trail season-winter"><div class="title">Terrain Park Sweetwater Terrain Park</div><div class="status">Closed</div></div>
    </div></div>`,
    ],
    [
      "lookout-pass",
      "Huckleberry Ridge",
      `Last updated: December 30, 2026
      <table class="slopes-table">
        <tr class="slope-row"><td class="trail-name">Huckleberry Ridge</td><td class="status-badge">Open</td></tr>
        <tr class="slope-row"><td class="trail-name">Huckleberry Jam Terrain Park</td><td class="status-badge">Closed</td></tr>
      </table>`,
    ],
  ]) {
    const { mountain, trails } = load(slug);
    const run = trails.find((t) => t.name === name);
    assert.ok(run, name);
    const pack = { lifts: [], trails: [run], timeZone: mountain.timezone };
    const { file } = convert(
      { text },
      sources.find((s) => s.slug === slug),
      pack,
      now,
    );
    assert.deepEqual(file.today.closedTrails, [], name);
    assert.deepEqual(file.today.unreportedTrails, [], name);
  }
});
