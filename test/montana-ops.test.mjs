import assert from "node:assert/strict";
import test from "node:test";
import { convert } from "../pipeline/live/ops/refresh.mjs";
import { sources } from "../pipeline/live/ops/sources.mjs";

function report(slug, text) {
  const source = sources.find((s) => s.slug === slug);
  assert.ok(source, slug);
  return convert(
    { text },
    source,
    {
      timeZone: "America/Denver",
      lifts: [
        { id: "a", name: "North" },
        { id: "b", name: "South" },
      ],
      trails: [
        { id: "c", name: "Pine" },
        { id: "d", name: "Fir" },
      ],
    },
    new Date("2026-12-30T19:00Z"),
  ).file;
}

test("Snowbowl separates hours from closures and recent grooming from today's", () => {
  const page = (day) => `<h4 class="updated">Updated: December ${day}, 2026</h4>
    <table><tbody>
    <tr><td>North</td><td>9 to 4</td></tr>
    <tr><td>South</td><td><span>Closed</span></td></tr>
    <tr><td>Pine</td><td>Open</td><td>Groomed</td><td>-</td></tr>
    <tr><td>Fir</td><td>Closed</td><td>Groomed recently</td><td>-</td></tr>
    </tbody></table>`;
  const file = report("montana-snowbowl", page(30));
  assert.deepEqual(file.today.lifts, { b: { open: false } });
  assert.deepEqual(file.today.closedTrails, ["d"]);
  assert.deepEqual(file.today.groomedTrails, ["c"]);
  assert.throws(() => report("montana-snowbowl", page(27)), /days old/);
});

test("Red Lodge reads chair and run icons independently of schedules and uphill routes", () => {
  const file = report(
    "red-lodge-mountain",
    `
    <div id="sr-page-title"><div class="left">Daily Report for: Wed, December 30, 2026</div></div>
    <div class="chair-header"><h2>North</h2>
    <div class="chair-schedule">OPEN</div><div class="chair-status"><img alt="closed"></div></div>
    <div class="run"><div class="run-name">Pine</div>
    <div class="run-status"><img alt="open"></div><div class="run-groomed"><img alt="groomed_am"></div></div>
    <div class="run"><div class="run-name">Fir</div><div class="run-status"><img alt="closed-contest"></div></div>
    <div class="park"><div class="run-name">Pine</div><div class="run-status"><img alt="closed"></div></div>`,
  );
  assert.equal(file.reportedOn, "2026-12-30");
  assert.deepEqual(file.today.closedTrails, ["d"]);
  assert.deepEqual(file.today.lifts, { a: { open: false } });
  assert.deepEqual(file.today.groomedTrails, ["c"]);
  assert.deepEqual(file.today.unreportedTrails, []);
});

test("Blacktail reports lift status without turning grooming into trail openings", () => {
  const page = (success) =>
    JSON.stringify({
      success,
      conditions: { reportDate: "2026-12-30", baseDepth: "24", snow24: "0" },
      lifts: [
        { name: "North", status: "Open" },
        { name: "South", status: "Hold" },
      ],
      grooming: [
        { name: "Pine", groomed: true },
        { name: "Fir", groomed: false },
      ],
    });
  const file = report("blacktail-mountain", page(true));
  assert.deepEqual(file.today.lifts, { a: { open: true } });
  assert.deepEqual(file.today.unreportedTrails, ["c", "d"]);
  assert.deepEqual(file.today.groomedTrails, ["c"]);
  assert.deepEqual(file.snow, { baseDepth_cm: 61, snowfall24h_cm: 0 });
  assert.throws(() => report("blacktail-mountain", page(false)), /No report/);
});
