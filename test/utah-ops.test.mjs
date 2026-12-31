import test from "node:test";
import assert from "node:assert/strict";
import { convert } from "../pipeline/live/ops/refresh.mjs";
import { sources } from "../pipeline/live/ops/sources.mjs";

const now = new Date("2026-12-30T19:00Z");
const read = (slug, text, { lifts, trails }) => {
  const source = sources.find((s) => s.slug === slug);
  assert.ok(source, slug + " has a source");
  return convert(
    { text, extra: {} },
    source,
    { timeZone: "America/Denver", lifts, trails },
    now,
  );
};

const alta = (day) => {
  const at = (time) => `${day} ${time}`;
  const run = (name, open, groomed, status) => ({
    name,
    open,
    groomed,
    status,
    updated_at: at("06:10:00"),
  });
  const data = {
    alerts: [{ message: 'Parking "full" </b> until 1pm; {see map}' }],
    conditions: {
      dated_at: "2026-12-30 11:00:00",
      base_depth: "57.0",
      last24: "3.0",
    },
    liftStatus: {
      lifts: [
        {
          name: "Sunnyside",
          open: true,
          updated_at: at("09:20:11"),
          runs: [
            run("Crooked Mile", true, true, "Groomed"),
            run("Blue Bell", true, false, "Open"),
          ],
        },
        {
          name: "Collins",
          open: false,
          updated_at: at("08:00:00"),
          runs: [
            // The groomers can finish a run that has not opened.
            run("Mambo", false, true, "Groomed"),
            run("Blue Bell", true, false, "Open"),
          ],
        },
      ],
    },
  };
  return `<html><body><h1>Status</h1><script>window.Alta = ${JSON.stringify(data).replaceAll("/", "\\/")}</script>
  <script>window.other = {};</script></body></html>`;
};
const altaMap = {
  lifts: [
    { name: "Sunnyside", id: "l1" },
    { name: "Collins", id: "l2" },
  ],
  trails: [
    { name: "Crooked Mile", id: "t1" },
    { name: "Blue Bell", id: "t2" },
    { name: "Mambo", id: "t3" },
  ],
};
test("Alta: a groomed run that has not opened stays closed", () => {
  const { file } = read("alta", alta("2026-12-30"), altaMap);
  assert.equal(file.reportedOn, "2026-12-30");
  assert.deepEqual(file.today.lifts, {
    l1: { open: true },
    l2: { open: false },
  });
  assert.deepEqual(file.today.closedTrails, ["t3"]);
  assert.deepEqual(file.today.unreportedTrails, []);
  assert.deepEqual(file.today.groomedTrails, ["t1", "t3"]);
  assert.equal(file.snow.baseDepth_cm, 144.8);
  assert.equal(file.snow.snowfall24h_cm, 7.6);
});
test("Alta: fresh weather does not make an old lift list count", () => {
  assert.throws(() => read("alta", alta("2026-12-20"), altaMap), /10 days old/);
});

const brighton = {
  updated: "2026-12-30T16:02:05Z",
  currentConditions: {
    resortLocations: {
      location: [{ name: "Base", baseMin: { inches: "44" } }],
    },
    resortwide: {
      areaOpen: { acres: "0" },
      totalTrailArea: { acres: "0" },
    },
  },
  facilities: {
    areas: {
      area: [
        {
          name: "Brighton",
          lifts: {
            lift: [
              { name: "Lift One", status: "Open" },
              { name: "Lift Two", status: "On Hold" },
            ],
          },
          freestyleTerrain: {
            parks: { park: [{ name: "Shared Name", status: "Closed" }] },
          },
          trails: {
            trail: [
              { name: "Shared Name", status: "Open", groomed: true },
              { name: "Other", status: "Closed", groomed: false },
            ],
          },
        },
      ],
    },
  },
};
test("Brighton: a lift on hold has no status, and a park does not speak for a run", () => {
  const { file } = read("brighton", JSON.stringify(brighton), {
    lifts: [
      { name: "Lift One", id: "l1" },
      { name: "Lift Two", id: "l2" },
    ],
    trails: [
      { name: "Shared Name", id: "run" },
      { name: "Shared Name", id: "park", park: true },
      { name: "Other", id: "t2" },
    ],
  });
  assert.deepEqual(file.today.lifts, { l1: { open: true } });
  assert.deepEqual(file.today.openParks, []);
  assert.deepEqual(file.today.closedTrails, ["park", "t2"]);
  assert.deepEqual(file.today.groomedTrails, ["run"]);
  assert.equal(file.today.openAcres, undefined);
  assert.equal(file.snow.baseDepth_cm, 111.8);
});

const run = (status, groomed = false) => {
  const report = structuredClone(brighton),
    [area] = report.facilities.areas.area;
  area.trails.trail = [{ name: "Shared Name", status, groomed }];
  area.freestyleTerrain.parks.park = [
    { name: "Shared Name", status: "Open", groomed: true },
  ];
  // The map has the run, but not the park on it.
  return read("brighton", JSON.stringify(report), {
    lifts: [{ name: "Lift One", id: "l1" }],
    trails: [{ name: "Shared Name", id: "run" }],
  }).file.today;
};
test("Brighton: a park that the map lacks does not speak for the run of its name", () => {
  assert.deepEqual(run("On Hold").unreportedTrails, ["run"]);
  assert.deepEqual(run("Closed").closedTrails, ["run"]);
  const open = run("Open");
  assert.deepEqual([open.closedTrails, open.unreportedTrails], [[], []]);
  assert.equal(open.groomedTrails, undefined);
});
test("Brighton: a report from last week is refused", () => {
  const old = { ...brighton, updated: "2026-12-23T16:02:05Z" };
  assert.throws(
    () => read("brighton", JSON.stringify(old), { lifts: [], trails: [] }),
    /7 days old/,
  );
});

const mark = (name, status) =>
  `<tr><td><span class="hdr-three">${name}</span></td><td><span data-status="x" class="status-indicator status-indicator--${status.toLowerCase()}">${status}</span></td><td><span class="hdr-three">Daily: 9:00am - 4:30pm</span></td></tr>`;
const list = (id, rows) =>
  `<div id="${id}"><table><tbody><tr class="operation-status__group"><th><span>Front Mountain</span></th></tr>${rows.join("")}</tbody></table></div>`;
const sundance = (
  updated,
) => `<div class="current-conditions"><p>Updated ${updated}</p>
  <div><span data-lookup="snow-weather.24hr_snow">2</span>"</div><div>24hr</div>
  <div><span data-lookup="snow-weather.base_snow">20</span>"</div><div>Base</div></div>
  ${list("lift-status", [mark("Chair A", "open"), mark("Chair B", "Closed")])}
  ${list("trails-winter", [mark("Stampede", "Closed"), mark("Bandit", "Open")])}
  ${list("terrain-parks", [mark("Stampede", "Open")])}
  ${list("nordic-center", [mark("Bandit", "Closed")])}`;
const sundanceMap = {
  lifts: [
    { name: "Chair A", id: "l1" },
    { name: "Chair B", id: "l2" },
  ],
  trails: [
    { name: "Stampede", id: "run" },
    { name: "Stampede", id: "park", park: true },
    { name: "Bandit", id: "t2" },
  ],
};
test("Sundance: parks and Nordic tracks do not change a run of the same name", () => {
  const { file } = read(
    "sundance",
    sundance("Dec 30 11:15am MST"),
    sundanceMap,
  );
  // The date belongs to the weather, so the lift list stays undated.
  assert.equal(file.reportedOn, undefined);
  assert.deepEqual(file.today.lifts, {
    l1: { open: true, closes: "16:30" },
    l2: { open: false },
  });
  assert.deepEqual(file.today.closedTrails, ["run"]);
  assert.deepEqual(file.today.unreportedTrails, []);
  assert.deepEqual(file.today.openParks, ["park"]);
  assert.equal(file.snow.baseDepth_cm, 50.8);
  assert.equal(file.snow.snowfall24h_cm, 5.1);
});
test("Sundance: a lift with any other word has no status", () => {
  const page = sundance("Dec 30 11:15am MST").replace(">Closed<", ">On Hold<");
  const held = page.replace(
    "status-indicator--closed",
    "status-indicator--hold",
  );
  const { file } = read("sundance", held, sundanceMap);
  assert.deepEqual(file.today.lifts, { l1: { open: true, closes: "16:30" } });
});
test("Sundance: an old page is refused", () => {
  assert.throws(
    () => read("sundance", sundance("Dec 20 11:15am MST"), sundanceMap),
    /days old/,
  );
});

const beaver = (
  date,
) => `<h2>Today's Mountain Conditions</h2><div class="report"><p>${date}</p><p>Good morning.</p></div>
  <ul class="accordion lifts">
    <li class="accordion-item"><a href="#link1" class="open">First Triple Lift <span>open</span></a>
      <ul class="list_trails">
        <li class="green Groomed">Cottontail <span>Groomed</span></li>
        <li class="black Closed">Lone Pine <span>Closed</span></li>
        <li class="black Open">Jump Hill <span>Open</span></li>
      </ul></li>
    <li class="accordion-item"><a href="#link2" class="closed">Second Lift <span>closed</span></a>
      <ul class="list_trails">
        <li class="blue Groomed">Gentle Ben <span>Groomed</span></li>
        <li class="terrain Closed">Gentle Ben Terrain Park <span>Closed</span></li>
        <li class="terrain Groomed">Rodeo Grounds <span>Groomed</span></li>
      </ul></li>
  </ul>
  <ul><li><span>24 Hours</span> <span class="stat">1&rdquo;</span></li>
  <li class="total"><span>Current Depth</span> <span class="stat">32&rdquo;</span></li></ul>`;
const beaverMap = {
  lifts: [
    { name: "First", id: "l1" },
    { name: "Second", id: "l2" },
  ],
  trails: [
    { name: "Cottontail", id: "t1" },
    { name: "Lone Pine", id: "t2" },
    { name: "Jump Hill", id: "t3" },
    { name: "Gentle Ben", id: "t4" },
    { name: "Gentle Ben Terrain Park", id: "park", park: true },
    { name: "Rodeo Grounds Terrain Park", id: "rodeo", park: true },
  ],
};
test("Beaver Mountain: the single mark of a groomed run also means open", () => {
  const { file } = read("beaver-mountain", beaver("12/30/2026"), beaverMap);
  assert.equal(file.reportedOn, "2026-12-30");
  assert.deepEqual(file.today.lifts, {
    l1: { open: true },
    l2: { open: false },
  });
  assert.deepEqual(file.today.closedTrails, ["t2", "park"]);
  assert.deepEqual(file.today.unreportedTrails, []);
  assert.deepEqual(file.today.groomedTrails, ["t1", "t4", "rodeo"]);
  assert.deepEqual(file.today.openParks, ["rodeo"]);
  assert.equal(file.snow.baseDepth_cm, 81.3);
  assert.equal(file.snow.snowfall24h_cm, 2.5);
});
test("Beaver Mountain: a lift or run with any other mark has no status", () => {
  const { file } = read(
    "beaver-mountain",
    beaver("12/30/2026")
      .replace("<span>open</span>", "<span>delayed</span>")
      .replace("<span>Closed</span>", "<span>Pending</span>"),
    beaverMap,
  );
  assert.deepEqual(file.today.lifts, { l2: { open: false } });
  assert.deepEqual(file.today.unreportedTrails, ["t2"]);
});
test("Beaver Mountain: a report from last week is refused", () => {
  assert.throws(
    () => read("beaver-mountain", beaver("12/23/2026"), beaverMap),
    /7 days old/,
  );
});
