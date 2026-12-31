import test from "node:test";
import assert from "node:assert/strict";
import { convert } from "../pipeline/live/ops/refresh.mjs";
import { sources } from "../pipeline/live/ops/sources.mjs";

function report(slug, text, date = "2026-12-30") {
  const source = sources.find((s) => s.slug === slug);
  assert.ok(source, slug);
  const pack = {
    timeZone:
      slug === "big-powderhorn-mountain"
        ? "America/Menominee"
        : "America/Detroit",
    lifts: [{ id: "1", name: "Green Lift" }],
    trails: [
      { id: "2", name: "Copper Plunge" },
      { id: "3", name: "Prospector" },
      { id: "4", name: "Alpen" },
    ],
  };
  return convert({ text, extra: {} }, source, pack, new Date(date + "T17:00Z"))
    .file;
}

test("Bohemia reports individual trails only and rejects an old bulletin", () => {
  const page = `<div class="wpb_text_column"><h3>UPDATED December 30, 2026</h3>
    <p><strong>Prospector</strong> – CLOSED</p><p>Copper Plunge - OPEN</p>
    <p>Alpen – CLOSED</p><p>Green Lift – OPEN</p></div>`;
  const { today } = report("mount-bohemia", page);
  assert.deepEqual(today.lifts, {});
  assert.deepEqual(today.closedTrails, ["4"]);
  assert.deepEqual(today.unreportedTrails, ["3"]);
  assert.throws(
    () => report("mount-bohemia", page, "2027-01-02"),
    /3 days old/,
  );
});

test("Big Powderhorn uses local report dates and leaves work in progress unreported", () => {
  const text = JSON.stringify({
    updated: "2026-12-31T05:15:00+00:00",
    lifts: [{ name: "Green Lift", status: "open" }],
    runs: [
      { name: "Alpen", status: "closed" },
      { name: "Prospector", status: "grooming" },
      { name: "Copper Plunge", status: "open" },
    ],
  });
  const { reportedOn, today } = report("big-powderhorn-mountain", text);
  assert.equal(reportedOn, "2026-12-30");
  assert.equal(today.lifts["1"].open, true);
  assert.deepEqual(today.closedTrails, ["4"]);
  assert.deepEqual(today.unreportedTrails, ["3"]);
});

test("Nub's Nob reads the status column independently of other icons", () => {
  const row = (
    name,
    status,
  ) => `<div class="glm-conditions-record"><div class="cell-0">${name}</div>
    <div class="cell-1"><i class="${status}-icon"></i></div><div class="cell-3"><i class="open-icon"></i></div></div>`;
  const { reportedOn, today } = report(
    "nubs-nob",
    `<p>Date: 12/30/26</p>
    <div class="glm-ski-conditions" data-region="ski-lift-information">${row("Green Lift", "closed")}</div>
    <div class="glm-ski-conditions" data-region="pintail-peak">${row("Prospector", "open")}${row("Alpen", "closed")}${row("Copper Plunge", "light")}</div>`,
  );
  assert.equal(reportedOn, "2026-12-30");
  assert.equal(today.lifts["1"].open, false);
  assert.deepEqual(today.closedTrails, ["4"]);
  assert.deepEqual(today.unreportedTrails, ["2"]);
});

test("Big Powderhorn joins numbered chairs to the right map lifts", async () => {
  const { load } = await import("./packs.mjs");
  const slug = "big-powderhorn-mountain";
  const { lifts, trails, mountain } = load(slug);
  const text = JSON.stringify({
    updated: "2026-12-30T17:00:00+00:00",
    lifts: [
      { name: "Lift 1", status: "open" },
      { name: "Lift 7", status: "closed" },
      { name: "Handle Tow", status: "open" },
    ],
    runs: [],
  });
  const { file } = convert(
    { text, extra: {} },
    sources.find((s) => s.slug === slug),
    { lifts, trails, timeZone: mountain.timezone },
    new Date("2026-12-30T18:00Z"),
  );
  assert.equal(file.today.lifts["181442863"].open, true);
  assert.equal(file.today.lifts["181442864"].open, false);
  assert.equal(file.today.lifts["996490010"].open, true);
});
