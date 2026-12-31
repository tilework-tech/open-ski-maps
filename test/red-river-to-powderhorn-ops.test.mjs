import test from "node:test";
import assert from "node:assert/strict";
import { convert } from "../pipeline/live/ops/refresh.mjs";
import { sources } from "../pipeline/live/ops/sources.mjs";

const report = (slug, text) => {
  const source = sources.find((s) => s.slug === slug);
  assert.ok(source, slug);
  return convert(
    { text },
    source,
    {
      timeZone: "America/Denver",
      lifts: [
        { name: "Peak", id: "1" },
        { name: "Chair 4", id: "4" },
      ],
      trails: [
        { name: "Ridge", id: "2" },
        { name: "Creek", id: "3" },
      ],
    },
    new Date("2026-12-30T17:00Z"),
  ).file;
};

for (const slug of ["pajarito-mountain", "sipapu"])
  test(
    slug + " keeps conditional lifts and conflicting trail sections unreported",
    () => {
      const { today } = report(
        slug,
        `<ul>
    <li class="m-lift-status-open"><h3>Chair 4</h3><div class="m-status-open">Open</div></li>
    <li class="m-lift-status-open-as-needed"><h3>Peak</h3><div class="m-status-open-as-needed">Open as Needed</div></li>
    <li class="m-filter-target m-filter-status"><h4>Ridge</h4><div class="m-status-closed">Closed</div></li>
    <li class="m-filter-target m-filter-status"><h4>Ridge</h4><div class="m-status-open">Open</div></li>
    <li class="m-filter-target m-filter-status"><h4>Creek</h4><div class="m-status-closed">Closed</div></li>
  </ul>`,
      );
      assert.deepEqual(today.lifts, { 4: { open: true } });
      assert.deepEqual(today.unreportedTrails, ["2"]);
      assert.deepEqual(today.closedTrails, ["3"]);
    },
  );

test("Red River reads opening separately from the grooming icon", () => {
  const { today, reportedOn } = report(
    "red-river",
    `Updated 7:10 AM, December 30, 2026
    <section class="SnowReport-section--trails"><article class="SnowReport-feature">
    <h3 class="SnowReport-feature-title">Ridge</h3>
    <span class="SnowReport-item-status"><i class="pti-groomed"></i></span>
    <span class="SnowReport-item-status"><i class="pti-closed"></i></span></article></section>`,
  );
  assert.equal(reportedOn, "2026-12-30");
  assert.deepEqual(today.closedTrails, ["2"]);
  assert.deepEqual(today.groomedTrails, ["2"]);
});

test("Sandia ignores held lifts and rejects yesterday's report", () => {
  const rows = `<table class="sf-view-lifts"><tr data-status="open"><th>Chair 4</th></tr><tr data-status="hold"><th>Peak</th><td>On hold</td></tr></table>
    <table class="sf-view-trails"><tr data-status="open"><th>Ridge</th><td>Green · Groomed</td></tr></table>`;
  const { today } = report(
    "sandia-peak",
    "Observed Dec 30, 5:05 am MST" + rows,
  );
  assert.deepEqual(today.lifts, { 4: { open: true } });
  assert.deepEqual(today.groomedTrails, ["2"]);
  assert.deepEqual(today.unreportedTrails, ["3"]);
  assert.deepEqual(today.closedTrails, []);
  assert.throws(
    () => report("sandia-peak", "Observed Dec 29, 5:05 am MST" + rows),
    /days old/,
  );
});

test("Sunlight separates undefined grooming from closed runs", () => {
  const { today } = report(
    "sunlight-mountain",
    `<ul class="elementor-shortcode">
  <li><span class="condens_lgt">Peak</span><span class="condens_bld">OPEN</span></li>
  <li><div class="trl_nm">Ridge <span>(UNDEF)</span></div><div class="trl_opn">CLOSED</div></li>
  <li><div class="trl_nm">Creek <span>(MORNING_GROOMED)</span></div><div class="trl_opn">OPEN</div></li></ul>`,
  );
  assert.equal(today.lifts["1"].open, true);
  assert.deepEqual(today.closedTrails, ["2"]);
  assert.deepEqual(today.groomedTrails, ["3"]);
  assert.deepEqual(today.unreportedTrails, []);
});

test("Powderhorn reads winter run symbols and the dated report", () => {
  const { today, reportedOn } = report(
    "powderhorn",
    `Updated 4:35p Weather
    <div class="pgri-clist--lifts"><div class="pgri-clist__row"><span class="pgri-clist__name">Peak</span><span class="pgri-clist__pill--open">Open</span></div></div>
    Updated Dec 30, 2026 at 5:30 am
    <div class="pgri-groom__run"><span class="pgri-groom__name">◆◆ Ridge</span><span class="pgri-groom__status--closed">Closed</span></div>`,
  );
  assert.equal(reportedOn, "2026-12-30");
  assert.equal(today.lifts["1"].open, true);
  assert.deepEqual(today.closedTrails, ["2"]);
});

test("Powderhorn keeps a closed run separate from its open park", () => {
  const text = `Updated Dec 30, 2026
 <div class="pgri-groom__run"><span class="pgri-groom__name">Lower Peacemaker</span><span class="pgri-groom__status--closed">Closed</span></div>
 <div class="pgri-groom__run"><span class="pgri-groom__name">Lower Peace Park</span><span class="pgri-groom__status--open">Open</span></div>`;
  const { file } = convert(
    { text },
    sources.find((s) => s.slug === "powderhorn"),
    {
      timeZone: "America/Denver",
      lifts: [],
      trails: [{ id: "p", name: "Lower Peacemaker" }],
    },
    new Date("2026-12-30T17:00Z"),
  );
  assert.deepEqual(file.today.closedTrails, ["p"]);
});
