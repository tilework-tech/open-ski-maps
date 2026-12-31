import test from "node:test";
import assert from "node:assert/strict";
import { convert } from "../pipeline/live/ops/refresh.mjs";
import { sources } from "../pipeline/live/ops/sources.mjs";

const NOW = new Date("2026-12-30T21:00:00Z");
const row = (name, open, { lift, park, groomed } = {}) => {
  const status = open ? "open" : "closed";
  return `<div class="gbr-trail-row gbr-trail-row--${status}${lift ? " gbr-trail-row--lift" : ""}">
    <span class="gbr-trail-icon gbr-trail-icon--${status}" aria-label="${status}"></span>
    ${lift ? "" : `<span class="gbr-diff gbr-diff--${park ? "terrain-park" : "blue"}"></span>`}
    <span class="gbr-trail-row__name">${name}</span>
    ${groomed ? '<span class="gbr-trail-row__groomed" title="Groomed">❄</span>' : ""}</div>`;
};
const section = (label, ...rows) =>
  `<div class="gbr-trail-section"><button class="gbr-trail-trigger">
    <span class="gbr-trail-trigger__label">${label}</span></button>
    <div class="gbr-trail-body"><div class="gbr-trail-body__inner">${rows.join("")}</div></div></div>`;
const page = (...sections) =>
  `<p class="gbr-snow-report__updated">Updated December 30, 2026 at 1:44 PM</p>
  <div><span class="gbr-snow-report__label">Base</span>
    <div class="gbr-snow-report__value"><span class="gbr-snow-report__number">20</span><span class="gbr-snow-report__unit">&#8220;</span></div></div>
  <div><span class="gbr-snow-report__label">24 Hour</span>
    <div class="gbr-snow-report__value"><span class="gbr-snow-report__number">2</span><span class="gbr-snow-report__unit">&#8220;</span></div></div>
  ${sections.join("")}`;

function read(text, { lifts = [], trails = [] }) {
  const source = sources.find((s) => s.slug === "granby-ranch");
  assert.ok(source, "No source for granby-ranch");
  const feature = (f) => ({ id: f.name ?? f, name: f, ...(f.name && f) });
  return convert(
    { text, extra: {} },
    source,
    {
      timeZone: "America/Denver",
      lifts: lifts.map(feature),
      trails: trails.map(feature),
    },
    NOW,
  ).file;
}

test("Granby Ranch gives the status of lifts, runs and parks with its date and snow", () => {
  const file = read(
    page(
      section(
        "Lifts",
        row("Aspen", true, { lift: true }),
        row("Elder", false, { lift: true }),
      ),
      section(
        "East Mountain",
        row("Birch", true, { groomed: true }),
        row("Cedar", false),
        row("Fir Rider", true, { park: true }),
      ),
      section("West Mountain", row("Oak Park", false)),
    ),
    {
      lifts: ["Aspen", "Elder", "Willow"],
      trails: [
        "Birch",
        "Cedar",
        "Oak Park",
        "Pine",
        { name: "Fir Rider", park: true },
      ],
    },
  );
  assert.equal(file.today.lifts.Aspen.open, true);
  assert.equal(file.today.lifts.Elder.open, false);
  assert.equal("Willow" in file.today.lifts, false);
  assert.deepEqual(file.today.closedTrails, ["Cedar", "Oak Park"]);
  assert.deepEqual(file.today.unreportedTrails, ["Pine"]);
  assert.deepEqual(file.today.groomedTrails, ["Birch"]);
  assert.deepEqual(file.today.openParks, ["Fir Rider"]);
  assert.equal(file.reportedOn, "2026-12-30");
  assert.equal(file.snow.baseDepth_cm, 50.8);
  assert.equal(file.snow.snowfall24h_cm, 5.1);
});

test("an uphill route or Nordic trail at Granby Ranch says nothing about a run", () => {
  const file = read(
    page(
      section("Lifts", row("Aspen", true, { lift: true })),
      section(
        "Uphill Trail System",
        row("Birch (Uphill)", true),
        row("Oak", true),
      ),
      section("West Mountain", row("Oak", false)),
      section("Nordic Trail System", row("Cedar", true)),
    ),
    { lifts: ["Aspen"], trails: ["Birch", "Cedar", "Oak"] },
  );
  assert.deepEqual(file.today.closedTrails, ["Oak"]);
  assert.deepEqual(file.today.unreportedTrails, ["Birch", "Cedar"]);
});

test("Granby Ranch gives no status from an old report", () => {
  const old = page(
    section("Lifts", row("Aspen", true, { lift: true })),
    section("East Mountain", row("Birch", true)),
  ).replace("December 30", "December 22");
  assert.throws(
    () => read(old, { lifts: ["Aspen"], trails: ["Birch"] }),
    /days old/,
  );
});
