import test from "node:test";
import assert from "node:assert/strict";
import { convert } from "../pipeline/live/ops/refresh.mjs";
import { sources } from "../pipeline/live/ops/sources.mjs";
import { load } from "./packs.mjs";

/** Reads a report against the real map, with the statuses under their names. */
function read(slug, text, now, extra = {}) {
  const source = sources.find((s) => s.slug === slug);
  assert.ok(source, slug);
  const { mountain, lifts, trails } = load(slug);
  const { file, unmatched } = convert(
    { text, extra },
    source,
    { timeZone: mountain.timezone, lifts, trails },
    new Date(now),
  );
  const { closedTrails, unreportedTrails, groomedTrails = [] } = file.today;
  const name = new Map(trails.map((t) => [t.id, t.name])),
    names = (ids) => [...new Set(ids.map((id) => name.get(id)))].sort();
  return {
    file,
    unmatched,
    lifts: Object.fromEntries(
      lifts.flatMap((l) =>
        file.today.lifts[l.id] ? [[l.name, file.today.lifts[l.id].open]] : [],
      ),
    ),
    open: names(
      trails
        .map((t) => t.id)
        .filter(
          (id) => !closedTrails.includes(id) && !unreportedTrails.includes(id),
        ),
    ),
    closed: names(closedTrails),
    groomed: names(groomedTrails),
  };
}

const icon = (open) =>
    `<img src="data:," data-orig-src="/uploads/${open ? "open" : "closedr"}.svg" alt="${open ? "open" : "closed runs on Baldy"}">`,
  baldyRow = ([name, open, groomed]) =>
    `<tr><td><img alt="Green runs on Baldy Mountain"></td><td>${name}</td><td>${icon(open)}</td>${groomed === undefined ? "" : `<td>${icon(groomed)}</td>`}</tr>`,
  baldyTable = (title, rows, groomed = "<td>Groomed</td>") =>
    `<h4>${title}</h4><table class="awb-table__table"><tr><td>Trail</td><td></td><td>Open</td>${groomed}</tr>${rows.map(baldyRow).join("")}</table>`,
  baldy = (
    rows,
    day = "2026-12-29",
    written = "Tuesday, December 29, 2026",
  ) => `<span class="updated">${day}T09:05:51-07:00</span>
    <h3>Grooming Report</h3><p>${written}</p>
    <table class="awb-table__table"><tr><td><h2>4cm</h2></td><td><h2>20cm</h2></td><td><h2>105cm</h2></td></tr>
    <tr><td>24 Hour</td><td>7 Days</td><td>Base</td></tr></table>
    ${baldyTable("Eagle Chair", rows)}
    ${baldyTable("Nordic &amp; Snowshoe Trails", [["Cascade", false]], "")}`,
  baldyHome = (headline, day = "2026-12-29") =>
    `<span class="updated">${day}T07:44:55-07:00</span><h2>${headline}</h2>`;
const baldyRuns = [
  ["Baldy Trail", true, true],
  ["Rock Star", true, false],
  ["Lower Shaft", true, true],
  ["Shaft (Upper)", true, false],
  ["F.W. Prospector", false, false],
  ["Cascade", true, true],
];

test("Baldy reads run icons, keeps Nordic trails out and reports snow", () => {
  const { file, open, closed, groomed, lifts } = read(
    "baldy-mountain-bc",
    baldy(baldyRuns),
    "2026-12-29T20:00Z",
  );
  assert.equal(file.reportedOn, "2026-12-29");
  assert.deepEqual(open, ["Baldy Trail", "Cascade", "Rockstar", "Shaft"]);
  assert.deepEqual(closed, ["Fenwick-Wilson's Prospect"]);
  // Only part of Shaft was groomed.
  assert.deepEqual(groomed, ["Baldy Trail", "Cascade"]);
  assert.deepEqual(lifts, {}, "a table heading says nothing about its chair");
  assert.deepEqual(file.snow, { baseDepth_cm: 105, snowfall24h_cm: 4 });
});
test("Baldy's chairs are open only when its home page says so on the day of the report", () => {
  const chairs = (headline, day) =>
    read("baldy-mountain-bc", baldy(baldyRuns), "2026-12-29T20:00Z", {
      home: baldyHome(headline, day),
    }).lifts;
  assert.deepEqual(chairs("ALL CHAIRS, ALL RUNS OPEN"), {
    "Eagle Chair": true,
    "Sugarlump Chair (Alyce)": true,
  });
  assert.deepEqual(chairs("ALL CHAIRS, ALL RUNS OPEN", "2026-12-28"), {});
  for (const headline of [
    "ALL CHAIRS OPEN FRIDAY",
    "ALL CHAIRS OPEN EXCEPT EAGLE",
    "ALL CHAIRS EXCEPT EAGLE OPEN",
    "ALL CHAIRS OPEN THURS-SUN",
    "ALL CHAIRS OPEN WEEKENDS",
    "SUGARLUMP CHAIR OPEN",
  ])
    assert.deepEqual(chairs(headline), {}, headline);
});
test("Baldy's report is as old as the day written on it, even after a later edit", () => {
  const report = (written) =>
    read(
      "baldy-mountain-bc",
      baldy(baldyRuns, "2026-12-29", written),
      "2026-12-29T20:00Z",
    ).file;
  assert.equal(report("Monday, December 28, 2026").reportedOn, "2026-12-28");
  assert.throws(() => report("Friday, December 25, 2026"), /4 days old/);
});
test("Baldy's terrain park row belongs to the mapped park", () => {
  const { file, open } = read(
    "baldy-mountain-bc",
    baldy([["Terrain Park", true, true], ...baldyRuns]),
    "2026-12-29T20:00Z",
  );
  assert.equal(file.today.openParks.length, 1);
  assert.ok(open.includes("Cascade Terrain Park"));
});

const murray = (...posts) =>
    posts
      .map(
        ([day, title, ...lines]) =>
          `<article><h1 class="entry-title">${title}</h1><time class="published" datetime="${day}">${day}</time><div class="entry-content">${lines.map((l) => `<p><strong>${l}</strong></p>`).join("")}</div></article>`,
      )
      .join("") + "<footer><p>CLOSED, still need some snow!!!</p></footer>",
  murrayDay = (lifts, runs, groomed = "Cassiar, Pinewood, Lower Stuart") => [
    "2026-03-15",
    "Sunday, March 15th 2026",
    "NEW SNOW: 0cm",
    "NEW SNOW - LAST 24 HR: 3cm",
    "LIFTS OPEN:  " + lifts,
    "RUNS OPEN:  " + runs,
    "GROOMED RUNS: " + groomed,
  ],
  march = "2026-03-15T19:00Z";

test("Murray Ridge opens both lifts and every named run when its report says so", () => {
  const { file, lifts, open, closed, groomed } = read(
    "murray-ridge",
    murray(murrayDay("Both!", "All runs open,")),
    march,
  );
  assert.equal(file.reportedOn, "2026-03-15");
  assert.deepEqual(lifts, { "Rope Tow": true, "T-Bar": true });
  assert.ok(open.includes("Newlands") && open.includes("Bunny Hill"));
  assert.ok(!open.includes("Terrain Park"), "a park needs its own report");
  assert.deepEqual(closed, []);
  assert.deepEqual(groomed, ["Cassiar", "Pinewood"]);
  assert.equal(file.snow.snowfall24h_cm, 3);
});
test("Murray Ridge closures under a heading of open runs stay closures", () => {
  const { lifts, open, closed } = read(
    "murray-ridge",
    murray(murrayDay("T BAR", "Outruns closed, Bunny Hill closed")),
    march,
  );
  assert.deepEqual(lifts, { "T-Bar": true });
  assert.deepEqual(open, [], "grooming is no opening");
  assert.deepEqual(closed, ["Bunny Hill"]);
});
test("Murray Ridge exceptions leave the other runs unreported", () => {
  const { open, closed } = read(
    "murray-ridge",
    murray(murrayDay("both", "All except the park, building is underway.")),
    march,
  );
  assert.deepEqual([open, closed], [[], []]);
});
test("Murray Ridge has no status without a report, or after a newer closure", () => {
  const report = murrayDay("both", "All runs open");
  const fails = (...posts) =>
    assert.throws(() => read("murray-ridge", murray(...posts), march));
  fails(["2026-03-15", "Update", "We do not have enough snow to open."]);
  fails(murrayDay("", ""));
  fails(["2026-03-15", "CLOSED today, high winds"], report);
  fails(["2026-03-15", "Cold Weather Closure Monday"], report);
  fails(["2026-03-15", "Sunday, March 15th 2026 CLOSED", ...report.slice(2)]);
  // The newest report counts, however it is typed.
  fails(["2026-03-15", "Sunday", "LIFTS OPEN none, wind hold"], report);
  fails(["2026-03-15", "Sunday", "LIFTS : on hold", "RUNS OPEN: "], report);
  const { lifts } = read(
    "murray-ridge",
    murray(["2026-03-15", "Slush Cup", "Join us on Saturday"], report),
    march,
  );
  assert.equal(lifts["T-Bar"], true);
});

test("Murray Ridge's lifts are open only without conditions", () => {
  const lifts = (words) =>
    read("murray-ridge", murray(murrayDay(words, "Bunny Hill closed")), march)
      .lifts;
  for (const words of ["both", "Both!"])
    assert.deepEqual(lifts(words), { "Rope Tow": true, "T-Bar": true }, words);
  for (const words of [
    "both closed",
    "Both on wind hold",
    "both, opening at noon",
    "both except the T-bar",
    "Both will open Friday",
    "T BAR on hold",
  ])
    assert.deepEqual(lifts(words), {}, words);
});

const columns = (...cells) =>
    `<section>${cells.map((c) => `<div><div class="elementor-heading-title">${c}</div></div>`).join("")}</section>`,
  timothy = (day, lower = "Opening Friday") =>
    `<h2 class="elementor-heading-title">Current Lift Status</h2>${columns("Last Updated", day)}` +
    columns("Red Chair", "Open") +
    columns("Timothy T-Bar", "Closed") +
    columns("Magic Carpet Upper", "Open") +
    columns("Magic Carpet Lower", lower) +
    columns("Tube Park", "Open") +
    `<h2 class="elementor-heading-title">Mountain Statistics</h2>` +
    columns("Big Easy", "Open") +
    `<table><tr><td>Lift</td><td>Closed</td></tr></table>`,
  timothySnow = (day) =>
    columns("Last Updated:", day) +
    columns("Mid Mtn. Snow Base:", "30 cm") +
    columns("New Snow:", "2 cm");
const december = "2026-12-29T20:00Z";

test("Mount Timothy reads its lift list and tells the two carpets apart", () => {
  const { file, lifts, open, unmatched } = read(
    "mount-timothy",
    timothy("December 28, 2026"),
    december,
    { snow: timothySnow("December 29, 2026") },
  );
  assert.equal(file.reportedOn, "2026-12-28");
  assert.deepEqual(lifts, {
    "Red Chair": true,
    "T-Bar": false,
    "Magic Carpet Upper": true,
  });
  assert.deepEqual([open, unmatched], [[], []]);
  assert.deepEqual(file.snow, { baseDepth_cm: 30, snowfall24h_cm: 2 });
});
test("Mount Timothy's plans for certain days are no opening", () => {
  for (const plan of ["Open weekends", "Open Sat/Sun", "Open - Fri to Sun"])
    assert.ok(
      !(
        "Magic Carpet Lower" in
        read("mount-timothy", timothy("December 29, 2026", plan), december)
          .lifts
      ),
      plan,
    );
});
test("Mount Timothy leaves out old lift lists and older snow", () => {
  assert.throws(
    () => read("mount-timothy", timothy("December 26, 2026"), december),
    /3 days old/,
  );
  const { file } = read(
    "mount-timothy",
    timothy("December 29, 2026"),
    december,
    { snow: timothySnow("December 20, 2026") },
  );
  assert.equal(file.snow, undefined);
});

const purdenRow = (label, value) =>
    `<tr><td><span>${label}<br/></span></td><td colspan="2">${value}</td></tr>`,
  purden = (yellow, baker, day = "December 28, &nbsp;2026") =>
    `<p>REPORTS FOR: <br>${day}</p><p>UPDATED 3:00 pm</p><table>` +
    purdenRow("PAST 24 HOURS", "<span>0 cm</span>") +
    purdenRow("PACKED BASE", "<span> estimate 30 - 65 cm</span>") +
    purdenRow("LIFT STATUS*", "") +
    purdenRow("YELLOW CHAIR", yellow) +
    purdenRow("BAKER CHAIR", baker) +
    `</table><p>The Baker Creek Chair typically runs on Saturdays</p>`,
  purdenClosed = `<span>CLOSED</span><span><br/></span><span>Scheduled to re-open Friday Jan. 1, 2027</span>`;
test("Purden's planned reopening does not hide that a chair is closed today", () => {
  const { file, lifts } = read(
    "purden-ski-village",
    purden("<span>OPEN</span><br/>10:00 am to 3:00 pm", purdenClosed),
    december,
  );
  assert.equal(file.reportedOn, "2026-12-28");
  assert.deepEqual(lifts, { "Baker Creek Lift": false, "Yellow Chair": true });
  assert.deepEqual(file.snow, {
    baseDepth_cm: 30,
    baseMax_cm: 65,
    snowfall24h_cm: 0,
  });
});
test("Purden's chairs are not open on the strength of a plan", () => {
  for (const plan of [
    "OPEN Friday",
    "OPEN<br/>Friday Jan. 1, 2027",
    "OPEN Sat &amp; Sun",
    "OPEN weekends only",
    "OPEN Fri.",
    "OPEN if weather allows",
  ])
    assert.deepEqual(
      read("purden-ski-village", purden(plan, purdenClosed), december).lifts,
      { "Baker Creek Lift": false },
      plan,
    );
});
test("Purden may shorten the month", () => {
  for (const day of ["Dec. 28, 2026", "December 28 2026"])
    assert.equal(
      read("purden-ski-village", purden("OPEN", "CLOSED", day), december).file
        .reportedOn,
      "2026-12-28",
    );
});
