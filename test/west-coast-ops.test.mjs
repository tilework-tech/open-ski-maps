import test from "node:test";
import assert from "node:assert/strict";
import { convert } from "../pipeline/live/ops/refresh.mjs";
import { sources } from "../pipeline/live/ops/sources.mjs";
import { readStatus } from "../pipeline/live/ops/read.mjs";

const sourceFor = (slug) => {
  const source = sources.find((s) => s.slug === slug);
  assert.ok(source, slug);
  return source;
};

const now = new Date("2026-12-29T19:00Z");
const pack = {
  timeZone: "America/Los_Angeles",
  lifts: [{ name: "Chair 3", id: "1" }],
  trails: [{ name: "Ridge", id: "2" }],
};

for (const [slug, name] of [
  ["bear-mountain", "Bear Mountain"],
  ["snow-summit", "Snow Summit"],
  ["snow-valley-mountain-resort", "Snow Valley"],
])
  test(slug + " reports only its own winter daytime operations", () => {
    const area = (Name, StatusEnglish) => ({
      Name,
      Lifts: [{ Name: "Chair 3", StatusEnglish }],
      Trails: [{ Name: "Ridge", StatusEnglish }],
    });
    const report = (Name, StatusEnglish) => ({
      Name,
      SnowReport: {
        LastUpdate: "2026-12-28",
        BaseArea: {},
        SnowBaseRangeCM: "",
      },
      MountainAreas: [area(Name, StatusEnglish), area("Night Session", "open")],
    });
    const text = JSON.stringify({
      Resorts: [
        report(name + " Summer", "open"),
        report("Bear Mountain / Snow Summit / Snow Valley", "open"),
        report(name, "closed"),
      ],
    });
    const { file } = convert({ text }, sourceFor(slug), pack, now);
    assert.equal(file.reportedOn, "2026-12-28");
    assert.equal(file.today.lifts["1"].open, false);
    assert.deepEqual(file.today.closedTrails, ["2"]);
    const read = (Resorts) =>
      convert({ text: JSON.stringify({ Resorts }) }, sourceFor(slug), pack, now)
        .file;
    assert.equal(read([report(name, "open")]).today.lifts["1"].open, true);
    assert.throws(() => read([report(name + " Summer", "open")]), /No report/);
  });

test("Willamette Pass distinguishes conditional lifts and grooming from opening", () => {
  const rows = readStatus(
    `<ul>
  <li class="m-lift-status-open-as-needed"><h3>Midway</h3><div class="m-status m-status-open-as-needed">Open as Needed</div></li>
  <li class="m-lift-status-open"><h3>Peak</h3><div class="m-status m-status-open">Open</div></li>
  <li class="m-filter-target m-filter-status m-filter-value-groomed"><h4 class="m-status">Track</h4><div>Groomed</div><div class="m-status m-status-closed">Closed</div></li>
  </ul>`,
    sourceFor("willamette-pass"),
  );
  assert.deepEqual(
    rows.map((r) => [r.kind, r.name, r.open]),
    [
      ["lift", "Midway", null],
      ["lift", "Peak", true],
      ["trail", "Track", false],
    ],
  );
  assert.ok(rows[2].groomed);
});

test("Mt. Ashland separates a lift and run of the same name and skips uphill access", () => {
  const text = `<strong>Updated </strong><strong>December 29, 2026 at 7 AM</strong>
  <table><tr><td>Chair Lift</td><td>Status</td></tr>
  <tr><td>Sonnet Triple Chair (easiest)</td><td>Open</td></tr>
  <tr><td>Uphill Access</td><td>Closed</td></tr></table>
  <table><tr><td>Run</td><td>Difficulty</td><td>Status</td></tr>
  <tr><td>Sonnet</td><td>Green</td><td>Closed</td></tr></table>`;
  const source = sourceFor("mount-ashland");
  const { file, unmatched } = convert(
    { text },
    source,
    {
      ...pack,
      lifts: [{ name: "Sonnet", id: "1" }],
      trails: [{ name: "Sonnet", id: "2" }],
    },
    now,
  );
  assert.equal(file.reportedOn, "2026-12-29");
  assert.equal(file.today.lifts["1"].open, true);
  assert.deepEqual(file.today.closedTrails, ["2"]);
  assert.deepEqual(unmatched, []);
});
