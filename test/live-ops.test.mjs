import assert from "node:assert/strict";
import { createServer } from "node:http";
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { reportDate } from "../pipeline/live/ops/dates.mjs";
import { politeFetcher } from "../pipeline/live/ops/polite.mjs";
import {
  readAcres,
  readNotes,
  readSnow,
  readStatus,
} from "../pipeline/live/ops/read.mjs";
import { matchFeatures } from "../pipeline/live/ops/match.mjs";
import { convert, refresh } from "../pipeline/live/ops/refresh.mjs";
import { robots } from "../pipeline/live/ops/robots.mjs";
import { load } from "./packs.mjs";
import { sources } from "../pipeline/live/ops/sources.mjs";

// A small resort website on this computer. Each test adds its own pages.
const pages = new Map(),
  hits = [];
let server, site;
before(async () => {
  server = createServer((request, response) => {
    hits.push({
      path: request.url,
      agent: request.headers["user-agent"],
      time: performance.now(),
    });
    const page = pages.get(request.url) ?? { status: 404, body: "" };
    response.writeHead(page.status ?? 200, page.headers ?? {});
    response.end(page.body ?? "");
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  site = "http://127.0.0.1:" + server.address().port;
});
after(() => server.close());
const serve = (entries) => {
  pages.clear();
  hits.length = 0;
  for (const [path, page] of Object.entries(entries))
    pages.set(path, typeof page === "string" ? { body: page } : page);
};
const visited = () => hits.map((hit) => hit.path);

// The fetcher

test("the fetcher names itself, reads robots.txt first and leaves a pause", async () => {
  serve({ "/robots.txt": "User-agent: *\nAllow: /", "/a": "A", "/b": "B" });
  const get = politeFetcher({ gap: 60 });
  assert.deepEqual(await Promise.all([get(site + "/a"), get(site + "/b")]), [
    "A",
    "B",
  ]);
  assert.deepEqual(visited(), ["/robots.txt", "/a", "/b"]);
  for (const hit of hits)
    assert.match(hit.agent, /^OpenSkiMapsBot\/.*github\.com/);
  assert.ok(hits[2].time - hits[1].time >= 55);
});

test("a disallowed page is never requested", async () => {
  serve({ "/robots.txt": "User-agent: *\nDisallow: /report", "/report": "x" });
  await assert.rejects(politeFetcher({ gap: 0 })(site + "/report"), /robots/);
  assert.deepEqual(visited(), ["/robots.txt"]);
});

test("a site that refuses or fails to serve robots.txt is left alone", async () => {
  for (const status of [401, 403, 429, 500, 503]) {
    serve({ "/robots.txt": { status }, "/report": "x" });
    await assert.rejects(politeFetcher({ gap: 0 })(site + "/report"), /robots/);
    assert.deepEqual(visited(), ["/robots.txt"]);
  }
});

test("a refusal is final, with no second attempt", async () => {
  for (const status of [403, 429]) {
    serve({ "/report": { status } });
    await assert.rejects(
      politeFetcher({ gap: 0 })(site + "/report"),
      new RegExp(status),
    );
    assert.deepEqual(visited(), ["/robots.txt", "/report"]);
  }
});

test("a redirect cannot lead to a disallowed page", async () => {
  serve({
    "/robots.txt": "User-agent: *\nDisallow: /private",
    "/report": { status: 302, headers: { location: "/private" } },
    "/moved": { status: 301, headers: { location: "/now" } },
    "/now": "here",
    "/private": "x",
  });
  const get = politeFetcher({ gap: 0 });
  await assert.rejects(get(site + "/report"), /robots/);
  assert.equal(await get(site + "/moved"), "here");
  assert.ok(!visited().includes("/private"));
});

test("a redirect to another site is not followed, and its rules are not read", async () => {
  const other = site.replace("127.0.0.1", "localhost");
  serve({
    "/report": { status: 302, headers: { location: other + "/elsewhere" } },
    "/elsewhere": "someone else",
  });
  await assert.rejects(politeFetcher({ gap: 0 })(site + "/report"), /site/);
  assert.deepEqual(visited(), ["/robots.txt", "/report"]);
});

test("a web page in place of robots.txt is not taken as permission", async () => {
  serve({ "/robots.txt": "<html>Just a moment...</html>", "/report": "x" });
  await assert.rejects(politeFetcher({ gap: 0 })(site + "/report"), /robots/);
  assert.deepEqual(visited(), ["/robots.txt"]);
});

test("a bot challenge is a refusal, even when it answers 200", async () => {
  for (const body of [
    '<html><script src="/_Incapsula_Resource?x=1"></script></html>',
    "<html><title>Just a moment...</title></html>",
  ]) {
    serve({ "/report": body });
    await assert.rejects(
      politeFetcher({ gap: 0 })(site + "/report"),
      /challenge/,
    );
    assert.deepEqual(visited(), ["/robots.txt", "/report"]);
  }
});

test("a visit ends when its time is over, whatever the site asks for", async () => {
  serve({
    "/robots.txt": "User-agent: *\nCrawl-delay: 30",
    "/a": "A",
    "/b": "B",
  });
  const get = politeFetcher({ gap: 0, budget: 500 });
  const start = performance.now();
  assert.equal(await get(site + "/a"), "A");
  await assert.rejects(get(site + "/b"), /time/);
  assert.ok(performance.now() - start < 1000);
});
test("a visit that ends between two hops says which wait was too long", async () => {
  serve({
    "/robots.txt": "User-agent: *\nCrawl-delay: 10",
    "/old": { status: 301, headers: { location: "/new" } },
    "/new": "Report",
  });
  await assert.rejects(
    politeFetcher({ gap: 0, budget: 500 })(site + "/old"),
    /time.* 10 s\b.*\/new/,
  );
});

test("an address that a resort offers to programs needs no robots.txt", async () => {
  serve({ "/robots.txt": "<html>Home page</html>", "/for-agents": "data" });
  const get = politeFetcher({ gap: 0 });
  assert.equal(await get(site + "/for-agents", { invited: true }), "data");
  assert.deepEqual(visited(), ["/for-agents"]);
  await assert.rejects(get(site + "/for-agents"), /robots/);
});

// Reading a page

const table = {
  groups: [
    { kind: "lift", rows: "#lifts tr", name: "td", status: "td:last-child" },
    { kind: "trail", rows: ".trail", name: "b", open: ".yes", closed: ".no" },
  ],
};

test("status comes from words, labels, classes and icons", () => {
  const rows = readStatus(
    `<table id="lifts">
      <tr><th>Lift</th><th>Status</th></tr>
      <tr><td>Summit Quad</td><td>Open</td></tr>
      <tr><td>Old T-Bar</td><td>FERMÉ</td></tr>
      <tr><td>Carpet</td><td><img src="/icons/status-closed.png"></td></tr>
      <tr><td>Gondola</td><td><i class="icon open"></i></td></tr>
    </table>
    <p class="trail"><b>Easy Way</b><i class="yes"></i></p>
    <p class="trail"><b>Steep &amp; Deep</b><i class="no"></i></p>`,
    table,
  );
  assert.deepEqual(rows, [
    { kind: "lift", name: "Summit Quad", open: true },
    { kind: "lift", name: "Old T-Bar", open: false },
    { kind: "lift", name: "Carpet", open: false },
    { kind: "lift", name: "Gondola", open: true },
    { kind: "trail", name: "Easy Way", open: true },
    { kind: "trail", name: "Steep & Deep", open: false },
  ]);
});

test("a name can stand in several elements, with other words around it", () => {
  assert.deepEqual(
    readStatus(
      "<ul><li><b>D</b><i>Triple</i> (night)<u>Closed</u></li><li><b>7. Easy Way</b><u>Open</u></li></ul>",
      {
        groups: [
          {
            kind: "lift",
            rows: "li",
            name: ["b", "i"],
            status: "u",
            clean: /^\d+\. /,
          },
        ],
      },
    ),
    [
      { kind: "lift", name: "D Triple", open: false },
      { kind: "lift", name: "Easy Way", open: true },
    ],
  );
});

test("a row without one clear status has none", () => {
  const rows = readStatus(
    `<table id="lifts">
      <tr><td>On Hold Lift</td><td>On hold</td></tr>
      <tr><td>Blank Lift</td><td></td></tr>
      <tr><td>Both Lift</td><td>Open until noon, then closed</td></tr>
    </table>
    <p class="trail"><b>Both Marks</b><i class="yes"></i><i class="no"></i></p>
    <p class="trail"><b>No Mark</b></p>`,
    table,
  );
  assert.deepEqual(
    rows.map((row) => row.open),
    [null, null, null, null, null],
  );
});

test("a plan or a denial is not a status", () => {
  for (const words of [
    "Not open",
    "Not yet open",
    "Open soon",
    "Open Friday",
    "Open: December 30th",
    "Will be open Dec 30",
    "Reopening, closed today",
    "Open tomorrow",
    "Pas ouverte",
    "Ouverte bientôt",
    "Not closed",
  ])
    assert.deepEqual(
      readStatus(
        `<table id="lifts"><tr><td>Summit</td><td class="open">${words}</td></tr></table>`,
        table,
      ),
      [{ kind: "lift", name: "Summit", open: null, said: words }],
      words,
    );
});

const readAs = (slug, html, extra) =>
  readStatus(
    html,
    sources.find((s) => s.slug === slug),
    extra,
  );
test("the shared report widget gives lifts and trails", () => {
  const row = (name, status) =>
    `<article class="SnowReport-feature"><h3 class="SnowReport-feature-title">${name}</h3>
     <span class="SnowReport-item-type">Triple</span>
     <span class="SnowReport-item-status"><i class="pti pti-${status}"></i><span>${status}</span></span></article>`;
  assert.deepEqual(
    readAs(
      "king-pine",
      `<section class="SnowReport-section--lifts">${row("Alpha", "open")}</section>
       <section class="SnowReport-section--trails">${row("Bravo", "closed")}</section>`,
    ),
    [
      { kind: "lift", name: "Alpha", open: true },
      { kind: "trail", name: "Bravo", open: false, groomed: false },
    ],
  );
});

test("a tick beside a closed run does not open it", () => {
  assert.deepEqual(
    readAs(
      "wisp",
      `<table><tr><td data-title="Run Name">Alpha</td>
       <td data-title="Status" class="closed"><img src="tick.png"></td>
       <td data-title="Conditions">groomed</td></tr></table>`,
    ),
    [{ kind: "trail", name: "Alpha", open: false, groomed: true }],
  );
});

test("each mountain takes its own list from a page they share", () => {
  const list = (name, open) => {
    const items = JSON.stringify([
      { Name: "Alpha", IsDay: true, IsDayOpen: open },
    ]).replaceAll('"', "&quot;");
    return `<div data-summary='{"Name":"${name}"}' data-lift-items="[]" data-trail-items="${items}"></div>`;
  };
  const page = list("Sommet Olympia", true) + list("Sommet Edelweiss", false);
  assert.equal(readAs("sommet-olympia", page)[0].open, true);
  assert.equal(readAs("sommet-edelweiss", page)[0].open, false);
});

// Snow, grooming and notes

const snowOf = (html, snow) => readSnow(html, { snow });
test("snow comes from the words beside a label, in centimetres", () => {
  const labels = { base: "Base Depth", fresh: "Past 24 Hours" };
  for (const [html, base, max, fresh] of [
    [
      "<b>Base Depth</b><i>12 - 24 in.</i><p>Past 24 Hours 3”</p>",
      30.5,
      61,
      7.6,
    ],
    ["<b>Base Depth:</b> 40 cm <b>Past 24 Hours:</b> 0 cm", 40, null, 0],
    ["<b>Base Depth</b> 24-38 <b>Past 24 Hours</b> .5", 61, 96.5, 1.3],
  ])
    assert.deepEqual(snowOf(html, labels), {
      baseDepth_cm: base,
      ...(max && { baseMax_cm: max }),
      snowfall24h_cm: fresh,
    });
});

test("a value can stand before its label, and a unit can belong to the page", () => {
  assert.deepEqual(
    snowOf("<b>30</b><i>Base</i><b>5</b><i>24h</i>", {
      base: "Base",
      fresh: "24h",
      before: true,
      unit: "cm",
    }),
    { baseDepth_cm: 30, snowfall24h_cm: 5 },
  );
});

test("a blank value does not borrow the number of the next label", () => {
  const labels = { base: "Base", fresh: "24 Hours" };
  assert.equal(
    snowOf("<b>24 Hours</b><i>in.</i><b>48 Hours</b><i>6 in.</i>", labels),
    null,
  );
  assert.equal(snowOf("<b>24 Hours</b><i></i><b>7 Days</b>", labels), null);
  assert.equal(
    snowOf("<b>Base</b> Variable <p>24 Hours N/A</p>", labels),
    null,
  );
});

test("a depth in feet or metres is not taken for inches", () => {
  const labels = { base: "Base", fresh: "24 Hours" };
  for (const depth of ["3 ft", "3 feet", "1 m", "1 mètre", "3'"])
    assert.equal(snowOf(`<p>Base ${depth}</p>`, labels), null, depth);
});

test("hostile pages and rules take no more than a moment", () => {
  const start = performance.now();
  const rows = (html) => readStatus(html, table);
  rows("<!--".repeat(250000));
  rows("<script ".repeat(125000));
  snowOf("<p>" + "1".repeat(5000) + " Base</p>", {
    base: "Base",
    before: true,
  });
  readNotes("<p>" + "[".repeat(100000) + "</p>", { notes: "p" });
  robots("User-agent: *\nDisallow: /" + "*".repeat(40) + "~", "x").allows(
    "/" + "a".repeat(2000),
  );
  assert.ok(performance.now() - start < 3000);
});

test("a base of zero is a field that nobody filled in", () => {
  assert.deepEqual(
    snowOf("<p>Base 0 in</p><p>24 Hours 0 in</p>", {
      base: "Base",
      fresh: "24 Hours",
    }),
    { baseDepth_cm: null, snowfall24h_cm: 0 },
  );
});

// Report platforms that many resorts share

test("the Vail feed gives status, grooming and snow", () => {
  const feed = {
    GroomingAreas: [
      {
        Name: "Front",
        Trails: [
          { Name: "Alpha", IsOpen: true, IsGroomed: true },
          { Name: "Bravo", IsOpen: false, IsGroomed: null },
        ],
      },
    ],
    Lifts: [0, 1, 2, 3].map((Status) => ({ Name: "Lift " + Status, Status })),
  };
  const page = `<script>FR.TerrainStatusFeed = ${JSON.stringify(feed)};
    FR.TerrainStatusFeed = FR.TerrainStatusFeed || {};</script>`;
  const stowe = sources.find((s) => s.slug === "stowe");
  assert.deepEqual(readStatus(page, stowe), [
    { kind: "lift", name: "Lift 0", open: false },
    { kind: "lift", name: "Lift 1", open: true },
    { kind: "lift", name: "Lift 2", open: null, state: "hold" },
    { kind: "lift", name: "Lift 3", open: null, state: "scheduled" },
    { kind: "trail", name: "Alpha", open: true, groomed: true },
    { kind: "trail", name: "Bravo", open: false, groomed: false },
  ]);
  const report = `<script>FR.snowReportData = {"BaseDepth":{"Inches":"12","Centimeters":"30"},
    "TwentyFourHourSnowfall":{"Inches":"1","Centimeters":"2"}};</script>`;
  assert.deepEqual(readSnow(page, stowe, { snow: report }), {
    baseDepth_cm: 30.5,
    snowfall24h_cm: 2.5,
  });
  // The second page is a bonus. Without it the status still counts.
  assert.equal(readSnow(page, stowe, {}), null);
});

for (const [slug, liftName, liftId, trailName, trailId] of [
  ["northstar", "Comstock Express", "38805256", "Washoe", "216067719"],
  ["kirkwood", "#6 Cornice Express", "10281878", "Easy Rider", "130099958"],
  ["vail", "Mountaintop Express #4", "95407543", "China Spur", "191585287"],
  [
    "beaver-creek",
    "Centennial Express: Chair 6",
    "37378014",
    "Saddleridge Skiway",
    "286434968",
  ],
  ["keystone", "Bergman Express", "868873488", "Jackwacker", "685991897"],
]) {
  test(slug + " applies the report to the right lift and run", () => {
    const source = sources.find((s) => s.slug === slug);
    const report = {
      Lifts: [{ Name: liftName, Status: 1 }],
      GroomingAreas: [{ Trails: [{ Name: trailName, IsOpen: false }] }],
    };
    const page = `<script>FR.TerrainStatusFeed = ${JSON.stringify(report)};</script>`;
    const { status } = matchFeatures(
      readStatus(page, source),
      load(slug),
      source.aliases,
    );
    assert.equal(status.get(liftId), true);
    assert.equal(status.get(trailId), false);
  });
}

test("only waits that the resort reports for a running lift are kept", async () => {
  const lifts = [
    ["Summit Quad", 1, 16],
    ["Old T-Bar", 3, 0],
    ["Carpet", 1, null],
    ["New Gondola", 1, 0],
    ["Skyline Double", 0, 12],
  ].map(([Name, Status, WaitTimeInMinutes]) => ({
    Name,
    Status,
    WaitTimeInMinutes,
  }));
  serve({
    "/report": `<script>FR.TerrainStatusFeed = ${JSON.stringify({ Lifts: lifts, GroomingAreas: [] })};</script>`,
  });
  const { read } = sources.find((s) => s.slug === "stowe");
  const map = pack(
    lifts.map(({ Name }, i) => [String(i + 1), Name]),
    [],
  );
  const { file } = await run([source({ groups: undefined, read })], {
    packFor: () => map,
  });
  assert.deepEqual(file("example.json").today.lifts, {
    1: { open: true, wait_min: 16 },
    3: { open: true },
    4: { open: true, wait_min: 0 },
    5: { open: false },
  });
});

test("resorts that share a Vail page each take their own area", () => {
  const area = (Name) => ({
    Name,
    Trails: [{ Name: Name + " Run", IsOpen: true, IsGroomed: false }],
  });
  const feed = {
    GroomingAreas: [area("Jack Frost"), area("Big Boulder")],
    Lifts: [{ Name: "A", Status: 1, Mountain: "Big Boulder" }],
  };
  const page = `<script>FR.TerrainStatusFeed = ${JSON.stringify(feed)};</script>`;
  assert.deepEqual(
    readAs("jack-frost", page).map((row) => row.name),
    ["Jack Frost Run"],
  );
  assert.deepEqual(
    readAs("big-boulder-ski-resort-area", page).map((row) => row.name),
    ["A", "Big Boulder Run"],
  );
});

test("the Boyne feed gives status, grooming, snow and notes", () => {
  const inches = (inches) => ({ inches, centimeters: "" });
  const feed = JSON.stringify({
    updated: "2026-12-27T12:00:00Z",
    currentConditions: {
      resortLocations: {
        location: [
          {
            baseMin: inches("12"),
            baseMax: inches("24"),
            snow24Hours: inches("2"),
          },
        ],
      },
    },
    comments: {
      comment: [
        { name: "Events", text: "<p>do not use</p>" },
        { name: "Comment", text: "<p>Fresh <b>corduroy</b> today.</p>" },
      ],
    },
    facilities: {
      areas: {
        area: [
          {
            lifts: { lift: [{ name: "Summit", status: "Scheduled" }] },
            trails: {
              trail: [{ name: "Alpha", status: "Open", groomed: true }],
            },
          },
          { lifts: null, trails: null },
        ],
      },
    },
  });
  const loon = sources.find((s) => s.slug === "loon");
  assert.deepEqual(readStatus(feed, loon), [
    { kind: "lift", name: "Summit", open: null, state: "scheduled" },
    { kind: "trail", name: "Alpha", open: true, groomed: true },
  ]);
  assert.deepEqual(readSnow(feed, loon), {
    baseDepth_cm: 30.5,
    baseMax_cm: 61,
    snowfall24h_cm: 5.1,
  });
  assert.deepEqual(readNotes(feed, loon), ["Fresh corduroy today."]);
});

test("open acres come from the words of a page or the numbers of a feed", () => {
  const acres = (slug, text) =>
    readAcres(
      text,
      sources.find((s) => s.slug === slug),
    );
  const measure = (name, value) =>
    `<dl class="SnowReport-measure"><dt>${name}</dt><dd>${value}</dd></dl>`;
  assert.deepEqual(
    acres(
      "king-pine",
      measure("Open Trails", "9 / 17") +
        measure("Open Acres", "<span>9.00</span>"),
    ),
    { openAcres: 9 },
  );
  assert.deepEqual(
    acres("waterville-valley", measure("Acreage Open", "1,042.6 Acres")),
    { openAcres: 1043 },
  );
  assert.deepEqual(
    acres("windham-mountain", "<p>Open Acres</p> <p>82 ac</p>"),
    { openAcres: 82 },
  );
  assert.deepEqual(
    acres(
      "bretton-woods",
      "<div>Total Acreage</div><div>86.6/466.3</div><div>Total Miles</div><div>5/40</div>",
    ),
    { openAcres: 87, totalAcres: 466 },
  );
  const boyne = (areaOpen, totalTrailArea) =>
    JSON.stringify({
      currentConditions: { resortwide: { areaOpen, totalTrailArea } },
    });
  assert.deepEqual(acres("sugarloaf", boyne({ acres: 229 }, { acres: 1360 })), {
    openAcres: 229,
    totalAcres: 1360,
  });
  assert.equal(acres("sugarloaf", boyne(null, null)), null);
  assert.deepEqual(
    acres(
      "mammoth-mountain",
      JSON.stringify({
        SnowReport: { OpenTerrainAcres: "3348", TotalTerrainAcres: "3500" },
      }),
    ),
    { openAcres: 3348, totalAcres: 3500 },
  );
});
test("acres that a report leaves empty or gets wrong are left out", () => {
  const read = (words) => readAcres(`<p>${words}</p>`, { acres: "Open Acres" });
  assert.deepEqual(read("Open Acres: 120 of 300"), {
    openAcres: 120,
    totalAcres: 300,
  });
  for (const words of [
    "Open Acres",
    "Open Acres: n/a",
    "Acres: 40",
    "Open Acres: 45%",
    "Open Acres</p><p>24 Hour Snowfall</p><p>3",
  ])
    assert.equal(read(words), null, words);
  assert.deepEqual(read("Open Acres: 300/120"), { openAcres: 300 });
  assert.equal(readAcres("<p>Open Acres 40</p>", {}), null);
  // "Total Acreage" holds the open part only in front of the total.
  const bretton = sources.find((s) => s.slug === "bretton-woods");
  assert.equal(readAcres("<p>Total Acreage 466.3</p>", bretton), null);
});

test("the tables that Mt. Bachelor offers to programs are read as they are", () => {
  const trails = `| Name | Sector | Status | Difficulty | Groom Status | Features | Notes |
|---|---|---|---|---|---|---|
| Alpha | EAST | open | easiest | groomed_am | N/A | N/A |
| Bravo (upper) | EAST | expected | easiest | not_groomed | N/A | N/A |`;
  const lifts = `| Name | Sector | Status | Type |
|---|---|---|---|
| Summit | SUMMIT | closed | quad |`;
  const snow = `Base Depth: 40

**Mt. Bachelor's Snow Totals:**
24 Hour Total: 2 inches`;
  const bachelor = sources.find((s) => s.slug === "mt-bachelor");
  assert.deepEqual(readStatus(trails, bachelor, { lifts }), [
    { kind: "trail", name: "Alpha", open: true, groomed: true },
    {
      kind: "trail",
      name: "Bravo (upper)",
      open: null,
      state: "scheduled",
      groomed: false,
    },
    { kind: "lift", name: "Summit", open: false },
  ]);
  assert.deepEqual(readSnow(trails, bachelor, { snow }), {
    baseDepth_cm: 101.6,
    snowfall24h_cm: 5.1,
  });
});

test("the Killington dashboard gives status and grooming", () => {
  const trail = (name, status, more = "") =>
    `<div class="trail-row" data-type="alpine_trail" data-trail-status="${status}" data-filter-values="trail-status::${status}${more}"><span class="trail-name">${name}</span></div>`;
  assert.deepEqual(
    readAs(
      "killington",
      `<div class="lift-row" data-lift-status="expected"><div class="lift-name">Summit</div></div>` +
        trail("Alpha", "open", "|trail-feature::groomed") +
        trail("Bravo", "closed"),
    ),
    [
      { kind: "lift", name: "Summit", open: null, state: "scheduled" },
      { kind: "trail", name: "Alpha", open: true, groomed: true },
      { kind: "trail", name: "Bravo", open: false, groomed: false },
    ],
  );
});

/** What the map gets from a page of a real source, on a small invented mountain. */
const onMap = (slug, text, now, { extra = {}, ...names } = {}) => {
  const features = (list = []) => list.map((name) => ({ id: name, name }));
  return convert(
    { text, extra },
    sources.find((s) => s.slug === slug),
    {
      lifts: features(names.lifts),
      trails: features(names.trails),
      timeZone: names.timeZone ?? "America/New_York",
    },
    new Date(now),
  ).file;
};

test("the date of Killington's snow report says nothing about the age of its lifts and trails", () => {
  const page = (date) => `
    <div class="heading">Snow Report</div>
    <div class="condition-report-date">Updated ${date} 8:21 AM</div>
    <a><div>24 Hour</div><div>3"</div></a>
    <div class="lift-row" data-lift-status="expected"><div class="lift-name">Summit</div></div>
    <div class="lift-row" data-lift-status="closed"><div class="lift-name">Valley</div></div>
    <div class="trail-row" data-type="alpine_trail" data-trail-status="open"><span class="trail-name">Alpha</span></div>`;
  const read = (slug, date) =>
    onMap(slug, page(date), "2027-01-02T05:06:00Z", {
      lifts: ["Summit", "Valley"],
      trails: ["Alpha"],
    });
  for (const slug of ["killington", "pico"]) {
    const old = read(slug, "December 30, 2026");
    assert.deepEqual(old.today.lifts, { Valley: { open: false } });
    assert.deepEqual(old.today.states, { Summit: "scheduled" });
    assert.equal(old.reportedOn, undefined);
    // Snow of three days ago is not the snow of the last 24 hours.
    assert.equal(old.snow, undefined);
    assert.equal(read(slug, "January 2, 2027").snow.snowfall24h_cm, 7.6);
  }
});

test("Saskadena Six may write its hours in small letters", () => {
  const page = `<p>Friday, January 1st, 8:40am</p>
    <div class="node--type-lift-trail"><span class="title">Alpha</span><span class="status">Open</span></div>`;
  const file = onMap("saskadena-six", page, "2027-01-01T17:00:00Z", {
    trails: ["Alpha"],
  });
  assert.equal(file.reportedOn, "2027-01-01");
});

test("grooming rows under unknown names do not hide the lifts of Kicking Horse", () => {
  const field = (key, html) =>
    `parent.document.getElementById('${key}').innerHTML= "${html} ";`;
  const text =
    field("snowReportTH_SnowreportLiftsSaveDate", "JANUARY 1, 2027 | 9:32am") +
    field("GroomReportSaveDate", "Last Grooming Update: 2027-01-01 08:47") +
    field("snowReportPioneerStatus", "PIONEER: <span>CLOSED</span>") +
    field(
      "groom-element",
      "<table class='groomTable'>" +
        ["Gold Rush", "Grouse", "Mummery"]
          .map(
            (name) =>
              `<tr><td class='run-name'>${name}</td><td><i class='glyphicon-ok'></i></td></tr>`,
          )
          .join("") +
        "</table>",
    );
  const read = (lifts) =>
    onMap("kicking-horse", text, "2027-01-02T05:00:00Z", {
      lifts,
      trails: ["Blaster", "Porcupine", "Wapiti"],
      timeZone: "America/Edmonton",
    });
  assert.deepEqual(read(["Pioneer"]).today.lifts, { Pioneer: { open: false } });
  // A groomed run that shares the name of a lift does not count against the lift.
  const twin = text.replace("PIONEER", "GROUSE");
  assert.deepEqual(
    onMap("kicking-horse", twin, "2027-01-02T05:00:00Z", {
      lifts: ["Grouse"],
      trails: ["Blaster", "Porcupine", "Wapiti"],
    }).today.lifts,
    { Grouse: { open: false } },
  );
  // A page whose lifts have other names may have changed.
  assert.throws(() => read(["Summit", "Valley"]), /names match/);
});

test("a groomed icon in the shared widget is not the status of the run", () => {
  const icon = (name, label) =>
    `<span class="SnowReport-item-status"><i class="pti pti-${name}"></i><span>${label}</span></span>`;
  const run = (name, icons) =>
    `<article class="SnowReport-feature"><h3 class="SnowReport-feature-title">${name}</h3>${icons}</article>`;
  assert.deepEqual(
    readAs(
      "king-pine",
      `<section class="SnowReport-section--trails">
        ${run("Alpha", icon("groomed", "Groomed") + icon("open", "Open"))}
        ${run("Bravo", icon("closed", "Closed"))}</section>`,
    ),
    [
      { kind: "trail", name: "Alpha", open: true, groomed: true },
      { kind: "trail", name: "Bravo", open: false, groomed: false },
    ],
  );
});

test("Deer Valley distinguishes partial openings and both grooming shifts", () => {
  const feed = JSON.stringify({
    MountainAreas: [
      {
        Lifts: [{ Name: "Summit", StatusEnglish: "hold" }],
        Trails: ["First Shift", "Second Shift", "No"].map((Grooming, i) => ({
          Name: "Run " + i,
          Grooming,
          StatusEnglish: i ? "open" : "lower_open",
        })),
      },
    ],
  });
  assert.deepEqual(readAs("deer-valley", feed), [
    { kind: "lift", name: "Summit", open: null, state: "hold" },
    {
      kind: "trail",
      name: "Run 0",
      open: null,
      state: "partial",
      groomed: true,
    },
    { kind: "trail", name: "Run 1", open: true, groomed: true },
    { kind: "trail", name: "Run 2", open: true, groomed: false },
  ]);
});

test("Powder Mountain separates lift status from terrain headings and grooming", () => {
  const row = (id, name) =>
    `<button class="status_lift__a" aria-controls="${id}"><b class="status_liftName__a">${name}</b><span class="status_tag__x">Closed</span></button>`;
  assert.deepEqual(
    readAs(
      "powder-mountain",
      row("terrain-1", "Glades") +
        row("lift-2", "Base") +
        '<div class="status_trail__x"><span class="status_trailName__q">Ridge</span><span class="status_tag__x">Open</span>Evening Groomed</div>',
    ),
    [
      { kind: "lift", name: "Base", open: false },
      { kind: "trail", name: "Ridge", open: true, groomed: true },
    ],
  );
});

test("Sun Valley reads Bald Mountain separately from Dollar Mountain", () => {
  const lifts = (area, name) =>
    `<section data-tab="lifts-${area}"><table class="mc-lifts__table"><tbody><tr><td>${name}</td><td>9–4</td><td><i class="mc__icon-open"></i></td></tr></tbody></table></section>`;
  const runs =
    '<section data-tab="trails-bald"><table class="mc-trails__table"><tbody><tr><td>Ridge</td><td><i class="mc__icon-closed"></i></td><td><i class="mc__icon-groomed"></i></td></tr></tbody></table></section>';
  const html = lifts("bald", "West") + lifts("dollar", "East") + runs;
  const west = { kind: "lift", name: "West", open: true },
    ridge = { kind: "trail", name: "Ridge", open: false, groomed: true };
  assert.deepEqual(
    readAs(
      "sun-valley",
      html +
        runs.replace("trails-bald", "trails-dollar").replace("Ridge", "Meadow"),
    ),
    [west, ridge],
  );
  assert.deepEqual(readAs("snowbasin", html), [
    west,
    { ...west, name: "East" },
    ridge,
  ]);
});

test("Sun Valley snow measurements belong to Bald Mountain", () => {
  const source = sources.find((s) => s.slug === "sun-valley");
  const report = (area, depth) =>
    `<div data-tab="weather-${area}"><b>Base</b> ${depth}” <b>24 hours</b> 1”</div>`;
  const dollar = report("dollar", 10);
  assert.equal(readSnow(dollar, source), null);
  assert.deepEqual(readSnow(dollar + report("bald", 30), source), {
    baseDepth_cm: 76.2,
    snowfall24h_cm: 2.5,
  });
});

test("Mammoth's feed gives status, grooming, a range of snow and a note", () => {
  const feed = JSON.stringify({
    MountainAreas: [
      {
        Lifts: [{ Name: "Summit", StatusEnglish: "expected" }],
        Trails: [
          { Name: "Alpha", StatusEnglish: "open", Grooming: "Yes" },
          { Name: "Bravo", StatusEnglish: "closed", Grooming: "No" },
        ],
      },
    ],
    SnowReport: {
      SnowBaseRangeCM: "117 - 157",
      BaseArea: { Last24HoursCm: "0" },
      Report: "<p>Clear skies.</p>",
    },
  });
  const mammoth = sources.find((s) => s.slug === "mammoth-mountain");
  assert.deepEqual(readStatus(feed, mammoth), [
    { kind: "lift", name: "Summit", open: null, state: "scheduled" },
    { kind: "trail", name: "Alpha", open: true, groomed: true },
    { kind: "trail", name: "Bravo", open: false, groomed: false },
  ]);
  assert.deepEqual(readSnow(feed, mammoth), {
    baseDepth_cm: 117,
    baseMax_cm: 157,
    snowfall24h_cm: 0,
  });
  assert.deepEqual(readNotes(feed, mammoth), ["Clear skies."]);
});

test("Jackson Hole's file gives status and grooming, and snow only where it is measured", () => {
  const inches = (value) => ({ value, unit: "INCH" });
  const file = (midMountain) =>
    JSON.stringify({
      lifts: { a: { name: "Tram", openingStatus: "Closed" } },
      trails: {
        b: { name: "Alpha", openingStatus: "Open", groomingStatus: "Groomed" },
        c: { name: "Bravo", openingStatus: "Unknown" },
      },
      snow: { midMountain },
    });
  const jackson = sources.find((s) => s.slug === "jackson-hole");
  const full = file({ totalSnowDepth: inches("39"), newSnowLast24H: {} });
  assert.deepEqual(readStatus(full, jackson), [
    { kind: "lift", name: "Tram", open: false },
    { kind: "trail", name: "Alpha", open: true, groomed: true },
    {
      kind: "trail",
      name: "Bravo",
      open: null,
      said: "Unknown",
      groomed: false,
    },
  ]);
  assert.deepEqual(readSnow(full, jackson), {
    baseDepth_cm: 99.1,
    snowfall24h_cm: null,
  });
  assert.equal(readSnow(file({}), jackson), null);
});

test("Sunshine Village's rows give status, grooming and hours, with no hours or grades in names", () => {
  const row = (type, title, marks) =>
    `<div class="node node--type-${type}"><div class="h4 title">${title}</div>${marks}</div>`;
  const icon = (kind, word) =>
    `<div class="f-icon icon-${kind}"><span class="visually-hidden"> ${word} </span></div>`;
  const page = [
    row(
      "lift",
      'Alpha Express Quad <div class="hours"> 9:30am-4:30pm </div>',
      icon("status", "Open"),
    ),
    row("lift", "Bravo", icon("status", "Standby")),
    row(
      "trail",
      icon("level", "Easiest") + " Charlie",
      icon("condition", "Groomed") + icon("status", "Open"),
    ),
    row(
      "trail",
      icon("level", "Experts Only") + " Delta",
      icon("status", "Closed"),
    ),
    row("trail", "Echo Terrain Park", icon("status", "Open")),
  ].join("");
  assert.deepEqual(readAs("banff-sunshine", page), [
    {
      kind: "lift",
      name: "Alpha Express Quad",
      open: true,
      hours: "9:30am-4:30pm",
    },
    { kind: "lift", name: "Bravo", open: null, state: "hold" },
    { kind: "trail", name: "Charlie", open: true, groomed: true },
    { kind: "trail", name: "Delta", open: false, groomed: false },
    {
      kind: "trail",
      name: "Echo Terrain Park",
      open: true,
      groomed: false,
      park: true,
    },
  ]);
  const report = `<p>Ride down to the base.</p>
    <h3>Upper Mountain</h3><b>Base</b><i>129</i><i>cm</i><i>4</i><i>ft</i>
    <h3>Mid Mountain</h3><b>Settled Base</b><i>95</i><i>cm</i><i>3</i><i>ft</i>`;
  const sunshine = sources.find((s) => s.slug === "banff-sunshine");
  assert.deepEqual(readSnow(page, sunshine, { snow: report }), {
    baseDepth_cm: 95,
    baseMax_cm: 129,
    snowfall24h_cm: null,
  });
});

test("a groomed tick at Sun Peaks is an open run", () => {
  const hours = "9:30am to 4:00pm";
  const row = (type, name, icon) =>
    `<article class="node node-type-${type}"><div class="row-cell name">
      <span class="field--name-title">${name}</span><span class="notes">${hours}</span></div>
      <div class="row-cell status"><span class="${icon}"></span></div></article>`;
  const page =
    `<ul class="trails-key"><li>Open <span class="icon-open"></span></li></ul>` +
    row("lift", "Alpha Chairlift", "icon-open") +
    row("lift", "Bravo Platter", "icon-close") +
    row("trail", "Charlie", "icon-tick groomed-with-fresh") +
    row("trail", "Delta", "icon-open") +
    row("trail", "Echo", "icon-close") +
    row("trail", "Foxtrot", "");
  assert.deepEqual(readAs("sun-peaks", page), [
    { kind: "lift", name: "Alpha Chairlift", open: true, hours },
    { kind: "lift", name: "Bravo Platter", open: false, hours },
    { kind: "trail", name: "Charlie", open: true, groomed: true },
    { kind: "trail", name: "Delta", open: true, groomed: false },
    { kind: "trail", name: "Echo", open: false, groomed: false },
    { kind: "trail", name: "Foxtrot", open: null, groomed: false },
  ]);
  const report = `<h4>24 Hr Snow</h4><i>12</i><i>cm</i>
    <b>Mid Mountain</b><i>90</i><i>cm</i><b>Alpine</b><i>94</i><i>cm</i>`;
  const peaks = sources.find((s) => s.slug === "sun-peaks");
  assert.deepEqual(readSnow(page, peaks, { snow: report }), {
    baseDepth_cm: 90,
    baseMax_cm: 94,
    snowfall24h_cm: 12,
  });
});

test("a hidden mark does not count, and a lift can have its status in its name", () => {
  const item = (name, shown) =>
    `<div class="trail_cms_item">${["open", "closed", "groomed"]
      .map(
        (mark) =>
          `<img class="trail_icon ${mark}${shown.includes(mark) ? "" : " w-condition-invisible"}">`,
      )
      .join("")}<div class="trail-name">${name}</div></div>`;
  assert.deepEqual(
    readAs(
      "kissing-bridge",
      item("Alpha - Closes at 5:00pm", ["open", "groomed"]) +
        item("Bravo", ["closed"]) +
        item("Summit Quad - OPEN", []),
    ),
    [
      { kind: "trail", name: "Alpha", open: true, groomed: true },
      { kind: "trail", name: "Bravo", open: false, groomed: false },
      { kind: "lift", name: "Summit Quad", open: true },
    ],
  );
});

test("rows outside of their table are read all the same", () => {
  const mark = (name, answer) =>
    `<td class="${name} pistes"><img alt="${answer}"></td>`;
  assert.deepEqual(
    readAs(
      "station-du-mont-gleason",
      `<div><tr><td class="titre">4A</td>${mark("ouverture", "Oui")}${mark("travaillee", "Oui")}</tr></div>
       <tr><td class="titre">5</td>${mark("ouverture", "Non")}${mark("travaillee", "Non")}</tr>`,
    ),
    [
      { kind: "trail", name: "4A", open: true, groomed: true },
      { kind: "trail", name: "5", open: false, groomed: false },
    ],
  );
});

test("the popups of a map tell lifts from runs", () => {
  const popup = (name, status, more) =>
    `<template data-info="i"><h3>${name}</h3><strong>${status}</strong>${more}</template>`;
  assert.deepEqual(
    readAs(
      "nashoba-valley",
      popup("Chief", "Closed", "<div>Difficulty: Advanced</div>") +
        popup("Chief", "Open", "<div>Triple</div>"),
    ),
    [
      { kind: "trail", name: "Chief", open: false },
      { kind: "lift", name: "Chief", open: true },
    ],
  );
});

// Matching names

const pack = (lifts, trails) => ({
  lifts: lifts.map(([id, name, more]) => ({ id, name, ...more })),
  trails: trails.map(([id, name]) => ({ id, name })),
});
const lift = (name, open = true) => ({ kind: "lift", name, open });
const trail = (name, open = false) => ({ kind: "trail", name, open });

test("names match across case, accents, articles, punctuation and generic words", () => {
  const { status, unmatched } = matchFeatures(
    [
      lift("SUMMIT EXPRESS QUAD"),
      lift("Télésiège Étoile", false),
      trail("the Devil's Drop"),
      trail("Trois Ruisseaux", true),
      trail("Rock & Roll"),
    ],
    pack(
      [
        ["1", "Summit Express"],
        ["2", "L’Étoile"],
      ],
      [
        ["10", "Devils Drop"],
        ["11", "Les Trois-Ruisseaux"],
        ["12", "Rock and Roll"],
      ],
    ),
  );
  assert.deepEqual(
    [...status],
    [
      ["1", true],
      ["2", false],
      ["10", false],
      ["11", true],
      ["12", false],
    ],
  );
  assert.deepEqual(unmatched, []);
});

test("a name that is only close to a feature does not match it", () => {
  const { status, unmatched } = matchFeatures(
    [trail("Hustler"), trail("Traverse Ouest"), trail("5th Avenue")],
    pack(
      [],
      [
        ["1", "Rustler"],
        ["2", "Traverse Est"],
        ["3", "6th Avenue"],
      ],
    ),
  );
  assert.equal(status.size, 0);
  assert.equal(unmatched.length, 3);
});

test("upper, lower and numbered features never stand in for each other", () => {
  const { status, unmatched } = matchFeatures(
    [
      trail("Upper Ridge Runner"),
      trail("Ridge Runner 2"),
      trail("Ridge Runner Glades"),
      lift("Chair 2"),
    ],
    pack(
      [
        ["1", "Chair 1"],
        ["2", "Chair 3"],
      ],
      [
        ["10", "Lower Ridge Runner"],
        ["11", "Ridge Runner"],
        ["12", "Ridge Runner 3"],
      ],
    ),
  );
  assert.equal(status.size, 0);
  assert.equal(unmatched.length, 4);
});

test("a lift and a trail with one name keep their own status", () => {
  const { status } = matchFeatures(
    [lift("Panorama", true), trail("Panorama", false)],
    pack([["1", "Panorama"]], [["2", "Panorama"]]),
  );
  assert.deepEqual(
    [...status],
    [
      ["1", true],
      ["2", false],
    ],
  );
});

test("a lift only matches a lift of its own type", () => {
  const quad = { archetype: "quad" },
    carpet = { archetype: "carpet" };
  const { status, unmatched } = matchFeatures(
    [
      lift("Summit Triple"),
      lift("Beginner Magic Carpet"),
      lift("Eagle T-Bar"),
      lift("Meadow High-Speed Quad"),
    ],
    pack(
      [
        ["1", "Summit", quad],
        ["2", "Beginner", carpet],
        ["3", "Eagle Express", quad],
        ["4", "Meadow Express", quad],
      ],
      [],
    ),
  );
  assert.deepEqual([...status.keys()], ["2", "4"]);
  assert.deepEqual(unmatched, ["Summit Triple", "Eagle T-Bar"]);
});

test("words match whether they are joined, split or plural", () => {
  const { unmatched } = matchFeatures(
    [
      lift("Triple Chair Lift"),
      trail("Punch Bowl"),
      trail("Black Fly Glades"),
      trail("Erb s Chute"),
    ],
    pack(
      [["1", "Triple Chairlift", { archetype: "triple" }]],
      [
        ["10", "Punchbowl"],
        ["11", "Black Fly Glade"],
        ["12", "Erb's Chute"],
      ],
    ),
  );
  assert.deepEqual(unmatched, []);
});

test("a section is the same wherever its word stands, and short or long", () => {
  const { status, unmatched } = matchFeatures(
    [
      trail("Giant - Lower", true),
      trail("Giant (upper)"),
      trail("Cruiser, Middle"),
      trail("Tote Road Ext"),
    ],
    pack(
      [],
      [
        ["1", "Lower Giant"],
        ["2", "U. Giant"],
        ["3", "Mid Cruiser"],
        ["4", "Tote Road Extension"],
      ],
    ),
  );
  assert.deepEqual(unmatched, []);
  assert.deepEqual([...status.values()], [true, false, false, false]);
});

test("a run that the map keeps whole takes a status that all its sections share", () => {
  const sections = (...open) =>
    matchFeatures(
      ["Upper", "Middle", "Lower"].flatMap((part, i) =>
        open[i] === undefined ? [] : [trail(`Superstar - ${part}`, open[i])],
      ),
      pack([], [["1", "Superstar"]]),
    ).status.get("1");
  assert.equal(sections(true, true, true), true);
  assert.equal(sections(false, false), false);
  // Half of it is open, unknown, or not in the report.
  assert.equal(sections(true, false, true), undefined);
  assert.equal(sections(true, null, true), undefined);
  assert.equal(sections(true), undefined);
});

test("the number of a lift or a run may be left out, but never swapped", () => {
  const { status, unmatched } = matchFeatures(
    [
      lift("White Cap Quad #9"),
      lift("Nitro Express", false),
      lift("Summit Quad #2"),
      trail("Coucou"),
    ],
    pack(
      [
        ["1", "White Cap Quad"],
        ["2", "Nitro Express #2"],
        ["3", "Summit Quad #1"],
      ],
      [["10", "9A Coucou"]],
    ),
  );
  assert.deepEqual([...status.keys()].sort(), ["1", "10", "2"]);
  assert.deepEqual(unmatched, ["Summit Quad #2"]);
});

test("a run never speaks for a lift that has a row of its own", () => {
  const any = (name, open) => ({ kind: "any", name, open });
  const status = (carpet) =>
    matchFeatures(
      [any("Wooly Bear Carpet", carpet), any("Wooly Bear", true)],
      pack([["1", "Wooly Bear Carpet"]], []),
    ).status.get("1");
  assert.equal(status(null), undefined);
  assert.equal(status(false), false);
});

test("two lifts that the map shows as one need the same status", () => {
  const both = (first, second) =>
    matchFeatures(
      [lift("Launch Lift #1", first), lift("Launch Lift #2", second)],
      pack([["1", "Launch"]], []),
    ).status.get("1");
  assert.equal(both(true, true), true);
  assert.equal(both(true, null), undefined);
  assert.equal(both(true, false), undefined);
});

test("a number in front of a run in the report is a part of its name", () => {
  const { status } = matchFeatures(
    [trail("10 Pin", true)],
    pack([], [["1", "Pin"]]),
  );
  assert.equal(status.size, 0);
});

test("a run that the map splits takes nothing from the sections that match elsewhere", () => {
  const { status } = matchFeatures(
    [
      trail("Northern - Upper", true),
      trail("Northern - Middle", true),
      trail("Northern - Lower", false),
    ],
    pack(
      [],
      [
        ["1", "Northern"],
        ["2", "Lower Northern"],
      ],
    ),
  );
  assert.deepEqual([...status], [["2", false]]);
});

test("a row without a status does not hide one that has it", () => {
  const { status, conflicts } = matchFeatures(
    [{ kind: "lift", name: "Summit", open: null }, lift("Summit", false)],
    pack([["1", "Summit"]], []),
  );
  assert.deepEqual([...status], [["1", false]]);
  assert.deepEqual(conflicts, []);
});

test("a row that may be a lift or a trail needs one clear answer", () => {
  const any = (name) => ({ kind: "any", name, open: true });
  const { status, unmatched } = matchFeatures(
    [any("Panorama Quad"), any("Summit"), any("Eagle"), any("Bear Run")],
    pack(
      [
        ["1", "Panorama Quad"],
        ["2", "Eagle"],
        ["3", "Summit Express"],
      ],
      [
        ["10", "Panorama"],
        ["11", "Eagle"],
        ["13", "Summit"],
        ["12", "Bear Run"],
      ],
    ),
  );
  assert.deepEqual([...status.keys()].sort(), ["1", "12"]);
  assert.deepEqual(unmatched, ["Summit", "Eagle"]);
});

test("every mapped section of one trail shares its status", () => {
  const { status } = matchFeatures(
    [trail("Skyline", false)],
    pack(
      [],
      [
        ["1", "Skyline"],
        ["2", "Skyline"],
      ],
    ),
  );
  assert.deepEqual([...status.keys()], ["1", "2"]);
});

test("rows that disagree leave a feature without status", () => {
  const { status, conflicts } = matchFeatures(
    [trail("Skyline", true), trail("Skyline", false)],
    pack([], [["1", "Skyline"]]),
  );
  assert.equal(status.size, 0);
  assert.deepEqual(conflicts, ["Skyline"]);
});

test("an alias connects names that share nothing, and null drops a row", () => {
  const { status, unmatched } = matchFeatures(
    [lift("The Big One"), lift("Tubing Tow")],
    pack([["1", "Summit Express"]], []),
    { "The Big One": "Summit Express", "Tubing Tow": null },
  );
  assert.deepEqual([...status], [["1", true]]);
  assert.deepEqual(unmatched, []);
});

test("an alias whose feature left the map leaves its row unmatched", () => {
  const { status, unmatched } = matchFeatures(
    [lift("The Big One")],
    pack([["1", "Summit"]], []),
    { "The Big One": "Gone" },
  );
  assert.equal(status.size, 0);
  assert.deepEqual(unmatched, ["The Big One"]);
});

// The whole run

const folders = [];
const folder = () => {
  folders.push(mkdtempSync(join(tmpdir(), "live-ops-")));
  return folders.at(-1);
};
after(() => folders.forEach((path) => rmSync(path, { recursive: true })));

const now = new Date("2026-12-27T17:00:00Z");
const report = (rows, date = "December 27") =>
  `<em>Updated ${date}</em><table id="lifts">${rows
    .map(([name, status]) => `<tr><td>${name}</td><td>${status}</td></tr>`)
    .join("")}</table>`;
const rows = [
  ["Summit Quad", "Open"],
  ["Old T-Bar", "Closed"],
  ["Carpet", "Open"],
];
const source = (extra = {}) => ({
  slug: "example",
  provider: "example",
  name: "Example Mountain",
  url: site + "/report",
  groups: [table.groups[0]],
  ...extra,
});
const mapped = pack(
  [
    ["1", "Summit Quad"],
    ["2", "Old T-Bar"],
    ["3", "Carpet"],
    ["4", "New Gondola"],
    ["5", "Ghost Lift", { retired: { note: "Removed" } }],
  ],
  [
    ["10", "Skyline"],
    ["11", undefined],
  ],
);
const run = (sources, extra = {}) => {
  const out = folder();
  return refresh({
    sources,
    providers: {
      example: { status: "wired", mountains: ["example", "second"] },
    },
    packFor: () => mapped,
    out,
    now,
    gap: 0,
    ...extra,
  }).then((results) => ({
    out: extra.out ?? out,
    results,
    file: (name) =>
      JSON.parse(readFileSync(join(extra.out ?? out, name), "utf8")),
  }));
};

test("a run writes what the source says and lists what it does not", async () => {
  serve({ "/report": report(rows) });
  const { file, results } = await run([source()]);
  assert.deepEqual(file("example.json"), {
    illustrative: false,
    fetchedAt: "2026-12-27T17:00:00.000Z",
    source: "Example Mountain",
    sourceUrl: site + "/report",
    today: {
      lifts: { 1: { open: true }, 2: { open: false }, 3: { open: true } },
      closedTrails: [],
      unreportedTrails: ["10", "11"],
    },
  });
  assert.deepEqual(file("index.json"), {
    mountains: { example: "2026-12-27T17:00:00.000Z" },
  });
  assert.deepEqual(results[0].unreported, ["New Gondola", "Skyline"]);
});

test("a run keeps grooming, snow and notes when the source has them", async () => {
  serve({
    "/report": `${report(rows)}<p class="t"><b>Skyline</b><i class="yes"></i><u>groomed</u></p>
      <p>Base 10 in</p><div class="note">Fresh   snow!</div><div class="note"> </div>`,
  });
  const { file } = await run([
    source({
      groups: [
        table.groups[0],
        {
          kind: "trail",
          rows: ".t",
          name: "b",
          open: ".yes",
          closed: ".no",
          groomed: "u",
        },
      ],
      snow: { base: "Base", fresh: "24 Hours" },
      notes: ".note",
    }),
  ]);
  const { today, snow } = file("example.json");
  assert.deepEqual(today.groomedTrails, ["10"]);
  assert.deepEqual(today.resortNotes, ["Fresh snow!"]);
  assert.deepEqual(snow, { baseDepth_cm: 25.4, snowfall24h_cm: null });
});

test("a trail whose status is missing from the data is not reported as open", async () => {
  serve({ "/report": report(rows) });
  const read = () => [
    lift("Summit Quad"),
    { kind: "trail", name: "Skyline", open: undefined },
  ];
  const { file } = await run([source({ read })]);
  assert.ok(file("example.json").today.unreportedTrails.includes("10"));
});

test("a run keeps the open acres, but no zero beside an open run", async () => {
  const today = async (status, acres) => {
    serve({
      "/report":
        report([...rows, ["Skyline", status]]) + `<p>Open Acres ${acres}</p>`,
    });
    const groups = [{ ...table.groups[0], kind: "any" }];
    const { file } = await run([source({ groups, acres: "Open Acres" })]);
    const { openAcres, totalAcres } = file("example.json").today;
    return [openAcres, totalAcres];
  };
  assert.deepEqual(await today("Open", "42 / 90"), [42, 90]);
  assert.deepEqual(await today("Closed", "0 / 90"), [0, 90]);
  assert.deepEqual(await today("Open", "0 / 90"), [undefined, undefined]);
});

test("a note that is only the address of a picture is left out", () => {
  const notes = (text) => [text];
  assert.deepEqual(readNotes("https://example.com/a/b-1.png", { notes }), []);
  assert.deepEqual(
    readNotes("Alpha is open. See https://example.com/a for more.", { notes }),
    ["Alpha is open. See https://example.com/a for more."],
  );
});
test("long notes are quoted in part, and end at a sentence", () => {
  const words = "Snow fell all night. ".repeat(40);
  const [note, ...more] = readNotes(`<p>${words}</p>`, { notes: "p" });
  assert.equal(more.length, 0);
  assert.ok(note.length <= 300);
  assert.match(note, /night\. …$/);
});

test("a second page is read when there is one, and its failure costs nothing else", async () => {
  const also = { snow: site + "/snow" };
  const snow = { page: "snow", base: "Base", fresh: "24 Hours" };
  serve({ "/report": report(rows), "/snow": "<p>Base 10 in</p>" });
  const good = await run([source({ also, snow })]);
  assert.equal(good.file("example.json").snow.baseDepth_cm, 25.4);
  serve({ "/report": report(rows) });
  const bad = await run([source({ also, snow })]);
  assert.equal(bad.results[0].error, undefined);
  assert.equal(bad.file("example.json").snow, undefined);
});

test("a source without approval is never contacted", async () => {
  serve({ "/report": report(rows) });
  for (const providers of [{}, { example: { status: "blocked" } }]) {
    const { results, out } = await run([source()], { providers });
    assert.match(results[0].error, /not approved/);
    assert.deepEqual(readdirSync(out), ["index.json"]);
  }
  assert.deepEqual(visited(), []);
});

test("an old report is not passed off as today's", async () => {
  serve({ "/report": report(rows, "March 29") });
  const { results, out } = await run([
    source({ updated: /Updated (.{0,50})/ }),
  ]);
  assert.match(results[0].error, /old/);
  assert.deepEqual(readdirSync(out), ["index.json"]);
});

test("a report counts for two days, at any hour in the east", async () => {
  const at = async (time, date) => {
    serve({ "/report": report(rows, date) });
    const { results } = await run([source({ updated: /Updated (.{0,50})/ })], {
      now: new Date(time),
    });
    return !results[0].error;
  };
  // Noon and 8 p.m. on 27 December, Eastern time.
  for (const time of ["2026-12-27T17:00:00Z", "2026-12-28T01:00:00Z"]) {
    assert.equal(await at(time, "December 25"), true, time);
    assert.equal(await at(time, "December 24"), false, time);
  }
});

test("today is the date at the resort", () => {
  // Midnight has passed in New York, and not yet in Los Angeles.
  const late = new Date("2026-12-28T06:00:00Z");
  assert.equal(reportDate("December 26", late).age, 2);
  assert.equal(
    reportDate("December 26", late, { timeZone: "America/Los_Angeles" }).age,
    1,
  );
});

test("report dates are understood in English and French", async () => {
  for (const date of [
    "Sunday, December 27th, 2026 at 5:54 PM",
    "Dec 26 at 1:59 pm",
    "26 décembre 2026",
    "12/26/2026",
    "2026-12-26",
    "26-12-2026",
  ]) {
    serve({ "/report": report(rows, date) });
    const { results } = await run([source({ updated: /Updated (.{0,50})/ })]);
    assert.equal(results[0].error, undefined, date);
  }
  const updated = /Updated (.{0,50})/;
  for (const date of ["soon", "26/12/2026", "January 9, 2027"]) {
    serve({ "/report": report(rows, date) });
    const { results } = await run([source({ updated })]);
    assert.match(results[0].error, /date/, date);
  }
  serve({ "/report": report(rows, "26/12/2026 (12/1 opening)") });
  const { results } = await run([source({ updated, dayFirst: true })]);
  assert.equal(results[0].error, undefined);
});

test("the report date goes into the file, across languages and New Year", async () => {
  const on = async (day, date) => {
    serve({ "/report": report(rows, date) });
    const { results, file } = await run(
      [source({ updated: /Updated (.{0,50})/ })],
      { now: new Date(day + "T17:00:00Z") },
    );
    return results[0].error ?? file("example.json").reportedOn;
  };
  assert.equal(await on("2026-12-29", "mardi 29 décembre 2026"), "2026-12-29");
  assert.equal(await on("2026-12-31", "January 1"), "2027-01-01");
  assert.equal(await on("2027-01-01", "December 31"), "2026-12-31");
  assert.match(await on("2027-03-03", "mardi 2 février 2027"), /old/);
  // This day was a Saturday last year.
  assert.match(await on("2026-12-27", "Saturday, December 27"), /date/);
});

test("a report can give its day as today or yesterday, at the resort", () => {
  const read = (text, now) =>
    reportDate(text, new Date(now), { timeZone: "America/Denver" });
  // Late in the evening it is already the next day in universal time.
  const late = "2027-01-02T05:10:00Z";
  assert.deepEqual(read("3:21 pm today", late), { date: "2027-01-01", age: 0 });
  assert.deepEqual(read("3:21 pm yesterday.", late), {
    date: "2026-12-31",
    age: 1,
  });
  assert.equal(read("No update today, the road is shut", late), null);
});

test("a damaged file, or one whose provider was dropped, leaves the index", async () => {
  const out = folder();
  writeFileSync(join(out, "second.json"), "");
  writeFileSync(join(out, "dropped.json"), JSON.stringify({ fetchedAt: "" }));
  serve({ "/report": report(rows) });
  const { file } = await run([source()], { out });
  assert.deepEqual(Object.keys(file("index.json").mountains), ["example"]);
  assert.ok(!readdirSync(out).includes("dropped.json"));
});

test("a redesigned page stops one mountain, keeps its last file and spares the rest", async () => {
  const out = folder();
  const last = { fetchedAt: "2026-12-27T15:00:00.000Z" };
  writeFileSync(join(out, "example.json"), JSON.stringify(last));
  serve({ "/new": "<p>We moved</p>", "/report": report(rows) });
  const { results, file } = await run(
    [source({ url: site + "/new" }), source({ slug: "second" })],
    { out },
  );
  assert.match(results[0].error, /No status/);
  assert.equal(results[1].error, undefined);
  assert.deepEqual(file("example.json"), last);
  assert.deepEqual(Object.keys(file("index.json").mountains), [
    "example",
    "second",
  ]);
});

test("a page that mostly names other features is not trusted", async () => {
  serve({
    "/report": report([
      ["Summit Quad", "Open"],
      ["Alpha", "Open"],
      ["Bravo", "Open"],
      ["Charlie", "Open"],
    ]),
  });
  const { results } = await run([source()]);
  assert.match(results[0].error, /match/);
});

test("a page that covers the whole map may list more than the map has", async () => {
  const extra = ["Alpha", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot"];
  serve({ "/report": report([...rows, ...extra.map((n) => [n, "Open"])]) });
  const { results } = await run([source()]);
  assert.equal(results[0].error, undefined);
  assert.deepEqual(results[0].unmatched, extra);
});

test("mountains that share a page fetch it once", async () => {
  serve({ "/report": report(rows) });
  await run([source(), source({ slug: "second" })]);
  assert.deepEqual(visited(), ["/robots.txt", "/report"]);
});

test("Telluride reads individual lifts, trail icons and grooming independently", () => {
  const source = sources.find((s) => s.slug === "telluride");
  assert.ok(source);
  const page = `<table id="tsr-report-app-lift-table"><tbody>
    <tr><td>Closed</td><td>Peak</td></tr></tbody></table>
    <div class="tsr-report-app-trail-list-trail"><span class="tsr-report-app-icon-open"></span><span>Meadow</span><i class="tsr-report-app-icon-groomed"></i></div>
    <div class="tsr-report-app-trail-list-trail"><span class="tsr-report-app-icon-open"></span><span>Loop</span></div>
    <div class="tsr-report-app-trail-list-trail"><span></span><span>Bowl</span></div>
    <div class="tsr-report-app-trail-list-trail"><span class="tsr-report-app-icon-closed"></span><span>Ridge</span></div>`;
  assert.deepEqual(readStatus(page, source), [
    { kind: "lift", name: "Peak", open: false },
    { kind: "trail", name: "Meadow", open: true, groomed: true },
    { kind: "trail", name: "Loop", open: true, groomed: false },
    { kind: "trail", name: "Bowl", open: null, groomed: false },
    { kind: "trail", name: "Ridge", open: false, groomed: false },
  ]);
});

test("the shared snow report uses only the selected resort’s date, lifts and trails", () => {
  const resort = (Name, LastUpdate, StatusEnglish) => ({
    Name,
    LastUpdate: "2026-12-29",
    SnowReport: {
      LastUpdate,
      BaseArea: { Last24HoursCm: "0" },
      SnowBaseRangeCM: "40 - 60",
    },
    MountainAreas: [
      {
        Lifts: [{ Name: "Pony Express", StatusEnglish }],
        Trails: [{ Name: "Meadow", StatusEnglish, Grooming: "No" }],
      },
    ],
  });
  const pack = {
    lifts: [{ name: "Pony Express", id: "1" }],
    trails: [{ name: "Meadow", id: "2" }],
    timeZone: "America/Denver",
  };
  const reports = [
    resort("Steamboat Summer", "2026-07-01", "open"),
    resort("Winter Park", "2026-12-28", "open"),
    resort("Steamboat", "2026-12-29", "closed"),
  ];
  const read = (slug, Resorts) => {
    const source = sources.find((s) => s.slug === slug);
    assert.ok(source);
    return convert(
      { text: JSON.stringify({ Resorts }) },
      source,
      pack,
      new Date("2026-12-29T19:00Z"),
    ).file;
  };
  const steamboat = read("steamboat", reports);
  assert.equal(steamboat.reportedOn, "2026-12-29");
  assert.equal(steamboat.today.lifts["1"].open, false);
  assert.deepEqual(steamboat.today.closedTrails, ["2"]);
  const winterPark = read("winter-park", reports);
  assert.equal(winterPark.reportedOn, "2026-12-28");
  assert.equal(winterPark.today.lifts["1"].open, true);
  assert.deepEqual(winterPark.today.closedTrails, []);
  assert.throws(() => read("steamboat", reports.slice(0, 2)), /Steamboat/);
  assert.throws(
    () => read("steamboat", [resort("Steamboat", "2026-12-17", "open")]),
    /12 days old/,
  );
});

test("Mount Rose reads lift text and lazy trail icons without treating grooming as opening", () => {
  const trail = (name, icon) =>
    `<div class="fx-table-groom"><div class="fx-table-cell"><img data-src="/icons/${icon}.svg"></div>
    <div class="fx-table-cell">${name}</div></div>`;
  assert.deepEqual(
    readAs(
      "mount-rose",
      `<div class="rose-data"><div class="column-lift-name"><span class="rose-name">Summit</span></div>
    <div class="column-status">On Hold</div></div>
    ${trail("Pines", "open")}${trail("Ridge", "closed")}${trail("Grove", "groomed-v2")}
    <div class="terrain-parks"><div class="rose-accordion"><div class="rose-name">Test Park</div>
    <div class="column"><span>Open</span></div></div></div>`,
    ),
    [
      { kind: "lift", name: "Summit", open: null, state: "hold" },
      { kind: "trail", name: "Pines", open: true, groomed: false },
      { kind: "trail", name: "Ridge", open: false, groomed: false },
      {
        kind: "trail",
        name: "Grove",
        open: null,
        said: "groomed-v2",
        groomed: true,
      },
      { kind: "trail", name: "Test Park", open: true, park: true },
    ],
  );
});

test("Mt. Spokane separates lift hours from status and reads the grooming column", () => {
  assert.deepEqual(
    readAs(
      "mt-spokane",
      `<table class="table">
      <tr><td>Summit, Chair 1</td><td>9am to 4pm</td></tr>
      <tr><td>Double, Chair 2</td><td>Closed</td></tr>
      <tr><td>Ridge</td><td>Open EXPERTS ONLY</td><td>Yes/ AM</td></tr>
      <tr><td>Ridge</td><td>Open</td><td>No</td></tr>
      <tr><td>Glade</td><td>Closed</td><td>No</td></tr>
      <tr><td>Half Hitch</td><td>Open</td><td>Yes / PM</td></tr>
    </table>`,
    ),
    [
      { kind: "lift", name: "Summit", open: null, said: "9am to 4pm" },
      { kind: "lift", name: "Double", open: false },
      {
        kind: "trail",
        name: "Ridge",
        open: null,
        said: "Open EXPERTS ONLY",
        groomed: true,
      },
      { kind: "trail", name: "Ridge", open: null, groomed: false },
      { kind: "trail", name: "Glade", open: false, groomed: false },
      {
        kind: "trail",
        name: "Half Hitch",
        open: true,
        groomed: true,
        park: true,
      },
    ],
  );
});
test("Meadows keeps alpine trails when the lift report fails and omits gates", () => {
  const report = JSON.stringify({
    data: [
      {
        trails: [
          {
            name: "Loop",
            trailType: "DOWNHILL_SKIING",
            openingStatus: "CLOSED",
            groomingStatus: "GROOMED",
          },
          { name: "Exit", trailType: "GATE", openingStatus: "OPEN" },
        ],
      },
    ],
  });
  const alpine = readAs("mt-hood-meadows", report);
  assert.deepEqual(alpine, [
    { kind: "trail", name: "Loop", open: false, groomed: true },
  ]);
  const lifts = JSON.stringify({
    data: [{ lifts: [{ name: "Chair", openingStatus: "FORECAST" }] }],
  });
  assert.deepEqual(
    readAs("mt-hood-meadows", report, { lifts }).filter(
      (r) => r.kind === "lift",
    ),
    [{ kind: "lift", name: "Chair", open: null, state: "scheduled" }],
  );
});

test("Timberline separates grooming from explicit status and skips the snowcat", () => {
  const rows = readAs(
    "timberline-lodge",
    `
    <table><thead><tr><th>Lifts</th></tr></thead><tbody>
    <tr><td>Palmer</td><td>Closed</td></tr>
    <tr><td>Palmer Snowcat</td><td>Open</td></tr></tbody></table>
    <table><thead><tr><th>Trail</th></tr></thead><tbody>
    <tr><td>Blue</td><td></td><td>AM</td><td></td></tr>
    <tr><td>Spraypaint Terrain Park</td><td>Terrain park</td><td>Ungroomed</td><td>Closed</td></tr>
    <tr><td>Red</td><td></td><td></td><td>Closed</td></tr></tbody></table>`,
  );
  assert.deepEqual(
    rows.map((r) => [r.name, r.open]),
    [
      ["Palmer", false],
      ["Blue", null],
      ["Spraypaint", false],
      ["Red", false],
    ],
  );
  assert.equal(rows[1].groomed, true);
  assert.equal(
    matchFeatures(rows, load("timberline-lodge")).status.get("1378401138"),
    false,
  );
});

test("Sugar Bowl distinguishes wind closures from holds and ungroomed runs", () => {
  const rows = readAs(
    "sugar-bowl",
    `
    <div class="lift_status_top"><div class="fw_semi_bold">A</div><span data-update-id="lift_01_status_text">Closed - Wind</span></div>
    <div class="run_info_row"><div class="run_name">C</div><div class="run_status"><span>Open</span><div class="run_conditions">Groomed</div></div></div>
    <div class="run_info_row"><div class="run_name">B</div><div class="run_status"><span>Hold</span><div class="run_conditions">Ungroomed</div></div></div>`,
  );
  assert.deepEqual(
    rows.map((r) => [r.name, r.open]),
    [
      ["A", false],
      ["C", true],
      ["B", null],
    ],
  );
  assert.equal(rows[2].groomed, false);
});

test("Sierra reads separate grooming and opening badges and excludes tubing", () => {
  const rows = readAs(
    "sierra-at-tahoe",
    `<ul>
    <li class="sierra_lift"><h4>Peak</h4><p class="sierra-status-badge">open</p></li>
    <li class="sierra_lift"><h4>Blizzard Mountain Tubing</h4><p class="sierra-status-badge">Open</p></li>
    <li class="sierra_trail"><h4>Birch</h4><p class="sierra-status-badge">Closed</p><p class="sierra-status-badge">Yes</p></li></ul>`,
  );
  assert.deepEqual(rows, [
    { kind: "lift", name: "Peak", open: true },
    { kind: "trail", name: "Birch", open: false, groomed: true },
  ]);
});

test("Sugar Bowl matches both East Face runs by lift and identifies terrain parks", () => {
  const row = (lift, status) => `<div class="lift_status_dropdown">
    <div class="lift_status_top"><div class="fw_semi_bold">${lift}</div></div>
    <div class="run_info_row"><div class="run_name">East Face</div><div class="run_status"><span>${status}</span></div></div></div>`;
  const report =
    row("Mt. Disney Express", "open") +
    row("Mt. Lincoln Express", "closed") +
    `<div class="run_info_row"><div class="run_difficulty_icon" data-difficulty="5"></div>
      <div class="run_name">Golden Eagle</div><div class="run_status"><span>Closed</span></div></div>`;
  const { status } = matchFeatures(
    readAs("sugar-bowl", report),
    load("sugar-bowl"),
  );
  assert.equal(status.get("879926774"), true);
  assert.equal(status.get("1473727299"), false);
  assert.equal(status.get("879082588"), false);
});

test("a Boyne resort leaves out the areas that its map does not cover", () => {
  const area = (name, status) => ({
    name,
    lifts: { lift: [{ name: name + " Chair", status }] },
    trails: { trail: [{ name: "Creek Run", status, groomed: false }] },
  });
  const place = (name, base) => ({ name, base: { inches: base } }),
    comment = (name, text) => ({ name, text });
  const feed = JSON.stringify({
    currentConditions: {
      resortwide: { areaOpen: { acres: 900 }, totalTrailArea: { acres: 999 } },
      resortLocations: {
        location: [
          { ...place("Alpental", "80"), snow24Hours: { inches: "6" } },
          { ...place("Alpental Top", "99"), snow24Hours: { inches: "9" } },
          { ...place("Summit West", "50"), snow24Hours: { inches: "1" } },
        ],
      },
    },
    comments: {
      comment: [
        comment("Alpental Comment", "The upper lift closes early."),
        comment("Comment", "Fresh corduroy today."),
      ],
    },
    facilities: {
      areas: {
        area: [
          area("Alpental", "Closed"),
          area("Summit East", "Open"),
          area("Nordic", "Closed"),
          area("Uphill Travel", "Closed"),
        ],
      },
    },
  });
  assert.deepEqual(readAs("summit-at-snoqualmie", feed), [
    { kind: "lift", name: "Summit East Chair", open: true },
    { kind: "trail", name: "Creek Run", open: true, groomed: false },
  ]);
  const summit = sources.find((s) => s.slug === "summit-at-snoqualmie");
  assert.equal(readAcres(feed, summit), null);
  assert.deepEqual(readSnow(feed, summit), {
    baseDepth_cm: 127,
    snowfall24h_cm: 2.5,
  });
  assert.deepEqual(readNotes(feed, summit), ["Fresh corduroy today."]);
  const alpental = sources.find((s) => s.slug === "alpental");
  assert.ok(alpental);
  assert.deepEqual(readAs("alpental", feed), [
    { kind: "lift", name: "Alpental Chair", open: false },
    { kind: "trail", name: "Creek Run", open: false, groomed: false },
  ]);
  assert.equal(readAcres(feed, alpental), null);
  assert.deepEqual(readSnow(feed, alpental), {
    baseDepth_cm: 203.2,
    snowfall24h_cm: 15.2,
  });
  assert.deepEqual(readNotes(feed, alpental), []);
});

test("Alpental never falls back to Summit when absent from the shared report", () => {
  const feed = JSON.stringify({
    currentConditions: {
      resortLocations: {
        location: [{ name: "Summit West", base: { inches: "50" } }],
      },
    },
    facilities: {
      areas: {
        area: [
          {
            name: "Summit West",
            lifts: { lift: [{ name: "Carpet", status: "Open" }] },
          },
        ],
      },
    },
  });
  const alpental = sources.find((s) => s.slug === "alpental");
  assert.ok(alpental);
  assert.deepEqual(readAs("alpental", feed), []);
  assert.equal(readSnow(feed, alpental), null);
});

test("Alpental distinguishes the Saint Bernard chair and run and both Internationale sections", () => {
  const source = sources.find((s) => s.slug === "alpental");
  assert.ok(source);
  const { status } = matchFeatures(
    [
      { kind: "lift", name: "St. Bernard Chair", open: true },
      { kind: "trail", name: "St. Bernard", open: false },
      { kind: "trail", name: "Upper International", open: false },
      { kind: "trail", name: "Lower International", open: true },
    ],
    load("alpental"),
    source.aliases,
  );
  assert.equal(status.get("31246070"), true);
  assert.equal(status.get("126248368"), false);
  assert.equal(status.get("127125252"), false);
  assert.equal(status.get("464211557"), true);
  assert.equal(status.get("1326369681"), true);
});

const missionRidge = (updated) => `
  <p>Last updated: 3:36:33, 2026-12-29</p>
  <div id="chair_status"><h2>Lift &amp; Trail Status</h2></div>
  <!--// <h2 id="chair_status">Lift & Trail Status</h2> //-->
  <p>Last updated: ${updated}</p>
  <table class="conditions"><tr><td class="title">Base Depth</td>
    <td class="summit">36"</td><td class="mid">32"</td><td class="base">20"</td></tr>
    <tr><td class="title">24 hr snow</td><td class="summit">2"</td><td class="mid">1"</td>
    <td class="base">1"</td></tr></table>
  <table class="status"><tr><th class="Lift">Lift</th><th class="summit">Status</th></tr>
    <tr><td class="title">Chair 1</td><td class="summit">Open</td></tr>
    <tr><td class="title">Chair 3</td><td class="summit">Closed</td></tr>
    <tr><td class="title">Chair 4</td><td class="summit">On Hold</td></tr></table>
  <table class="status trail"><tr><th class="trail">Trail Name</th><th class="status">Status</th></tr>
    <tr><td class="trail">Alpha</td><td class="status">O</td></tr>
    <tr><td class="trail">Bravo</td><td class="status">X</td></tr>
    <tr><td class="trail">Charlie</td><td class="status">AM</td></tr>
    <tr><td class="trail">Delta</td><td class="status">PM</td></tr>
    <tr><td class="trail">Echo</td><td class="status"></td></tr></table>
  <table class="status trail"><tr><th class="trail">Terrain Parks</th><th class="status">Status</th></tr>
    <tr><td class="trail">Foxtrot Park</td><td class="status">O</td></tr></table>`;

test("Mission Ridge's letters give open, closed and groomed runs, and parks apart", () => {
  assert.deepEqual(
    readAs("mission-ridge", missionRidge("12:25:50, 2026-12-29")),
    [
      { kind: "lift", name: "Chair 1", open: true },
      { kind: "lift", name: "Chair 3", open: false },
      { kind: "lift", name: "Chair 4", open: null, state: "hold" },
      { kind: "trail", name: "Alpha", open: true, groomed: false },
      { kind: "trail", name: "Bravo", open: false, groomed: false },
      { kind: "trail", name: "Charlie", open: true, groomed: true },
      { kind: "trail", name: "Delta", open: true, groomed: true },
      { kind: "trail", name: "Echo", open: null, groomed: false },
      {
        kind: "trail",
        name: "Foxtrot Park",
        park: true,
        open: true,
        groomed: false,
      },
    ],
  );
  const mission = sources.find((s) => s.slug === "mission-ridge");
  assert.deepEqual(readSnow(missionRidge("2026-12-29"), mission), {
    baseDepth_cm: 50.8,
    baseMax_cm: 91.4,
    snowfall24h_cm: 5.1,
  });
});

test("a fresh forecast does not make an old Mission Ridge status look current", () => {
  const source = sources.find((s) => s.slug === "mission-ridge"),
    pack = {
      lifts: [{ name: "Chair 1", id: "1" }],
      trails: [{ name: "Alpha", id: "2" }],
      timeZone: "America/Los_Angeles",
    },
    read = (updated) =>
      convert(
        { text: missionRidge(updated), extra: {} },
        source,
        pack,
        new Date("2026-12-29T20:00Z"),
      ).file;
  assert.equal(read("12:25:50, 2026-12-28").reportedOn, "2026-12-28");
  assert.throws(() => read("12:25:50, 2026-12-20"), /9 days old/);
});

test("49° North opens only the chairs that its report names, on the same day", () => {
  const source = sources.find((s) => s.slug === "49-degrees-north"),
    pack = {
      lifts: [
        { name: "Northern Spirit Express #1", id: "1", archetype: "quad" },
        { name: "Silver Lode #4", id: "4", archetype: "double" },
        { name: "Angel Peak #6", id: "6", archetype: "double" },
      ],
      trails: [
        { name: "Alpha", id: "a" },
        { name: "Bravo", id: "b" },
        { name: "Charlie", id: "c" },
        { name: "Delta", id: "d" },
      ],
      timeZone: "America/Los_Angeles",
    };
  const text = `<p>Last updated: 12/22/26 at 9:58am</p>
    <p>Last updated: 12/29/26 at 10:00am</p>
    <ul><li>Closed</li></ul>
    <section class="mountain-stats"><h3>WEST BASIN</h3>
      <h4>Alpha - <span>Groomed</span></h4><h4>Bravo - <span>Closed</span></h4>
      <h4>Charlie - <span>Open</span></h4><h4>Delta - <span></span></h4></section>`;
  const conditions = (
    date,
    chairs = "Northern Spirit Express High Speed Quad, and Silverlode Double ",
  ) => `<p>Last updated: ${date} at 9:58am</p>
    <div class="box"><h4>24 Hours</h4><h3>2"</h3></div>
    <div class="box"><h4>Snow Depth</h4><h3>31"</h3></div>
    <div class="box"><h4>Chairs Operating</h4>
      <h3>${chairs}</h3></div>`;
  const read = (extra) =>
    convert({ text, extra }, source, pack, new Date("2026-12-29T20:00Z")).file;
  const today = read({ conditions: conditions("12/29/26") });
  assert.equal(today.reportedOn, "2026-12-29");
  assert.deepEqual(today.today.lifts, { 1: { open: true }, 4: { open: true } });
  assert.deepEqual(today.today.closedTrails, ["b"]);
  assert.deepEqual(today.today.unreportedTrails, ["d"]);
  assert.deepEqual(today.today.groomedTrails, ["a"]);
  assert.deepEqual(today.snow, { baseDepth_cm: 78.7, snowfall24h_cm: 5.1 });
  // A sentence is not a list of open chairs.
  for (const chairs of [
    "All chairs except Silverlode Double, and Angel Peak Double",
    "Northern Spirit Express. Closed today: Silverlode Double, Angel Peak Double",
  ])
    assert.deepEqual(
      read({ conditions: conditions("12/29/26", chairs) }).today.lifts,
      {},
    );
  // Yesterday's chairs and snow say nothing about today.
  for (const extra of [{}, { conditions: conditions("12/28/26") }]) {
    const { today, snow } = read(extra);
    assert.deepEqual(today.lifts, {});
    assert.deepEqual(today.closedTrails, ["b"]);
    assert.equal(snow, undefined);
  }
});

test("White Pass joins its lift table to the parks and snow of a dated report", () => {
  const source = sources.find((s) => s.slug === "white-pass"),
    pack = {
      lifts: [
        { name: "Alpha Express", id: "1" },
        { name: "Bravo Triple", id: "2" },
        { name: "Charlie", id: "3" },
      ],
      trails: [
        { name: "Delta Park", id: "d", park: true },
        { name: "Echo Park", id: "e", park: true },
        { name: "Foxtrot", id: "f" },
      ],
      timeZone: "America/Los_Angeles",
    };
  const row = (...cells) =>
    `<tr>${cells.map((c) => `<td><p>${c}</p></td>`).join("")}</tr>`;
  const lifts = `<div class="content"><table>
    <tr><th>Lifts</th><th>Status</th><th>Length</th></tr>
    ${row("Alpha Express", "<em>OPEN</em>", "5,250’")}
    ${row("Bravo Triple", "CLOSED", "2,500’")}
    ${row("Charlie", "Opening soon", "2,500’")}</table></div>`;
  const report = (
    day,
    noted,
  ) => `<p class="timestamp">Updated Tuesday 12/29, 3:00 pm</p>
    <div class="conditions-notes"><div class="prose">
    <h5>${noted} | Snow Report</h5><p>Two inches overnight.</p>
    <ul><li><p><strong>Delta Park</strong> is OPEN - 19 features</p></li>
      <li><p><strong>Echo Park</strong> is OPEN Friday</p></li>
      <li><p><strong>Golf Park</strong> is under construction - Opening date TBA</p></li></ul></div></div>
    <div id="snow-report"><p class="timestamp">Updated ${day}, 5:07 am <span>by the resort</span></p>
      <h5>New Snow 12 Hours</h5><p>1-2″</p><h5>New Snow 24 Hours</h5><p>2″</p>
      <h5>Base Depth</h5><p>86″</p></div>`;
  const read = (day, noted = "Tuesday, December 29, 2026") =>
    convert(
      { text: report(day, noted), extra: { lifts } },
      source,
      pack,
      new Date("2026-12-29T20:00Z"),
    ).file;
  const file = read("Tuesday 12/29");
  assert.equal(file.reportedOn, "2026-12-29");
  assert.deepEqual(file.today.lifts, { 1: { open: true }, 2: { open: false } });
  assert.deepEqual(file.today.openParks, ["d"]);
  assert.deepEqual(file.today.parkCounts, { d: { total: 19 } });
  assert.deepEqual(file.today.unreportedTrails, ["e", "f"]);
  assert.deepEqual(file.today.resortNotes, ["Two inches overnight."]);
  assert.deepEqual(file.snow, { baseDepth_cm: 218.4, snowfall24h_cm: 5.1 });
  // The notes have a date of their own.
  const { today } = read("Tuesday 12/29", "Saturday, December 19, 2026");
  assert.deepEqual(today.openParks, []);
  assert.equal(today.resortNotes, undefined);
  // The lift table has no date, so an old report must not carry it.
  assert.throws(() => read("Sunday 12/20"), /9 days old/);
});

for (const [slug, reported, id] of [
  ["stevens-pass", "Seventh Heaven", "6363087"],
  ["49-degrees-north", "Silverlode Double", "54673424"],
  ["white-pass", "4 The Birds (Chair 4)*", "257791128"],
  ["mission-ridge", "Chair 2", "5847765"],
])
  test(`${slug} finds the lift that its report calls ${reported}`, () => {
    const { aliases } = sources.find((s) => s.slug === slug);
    const { status } = matchFeatures(
      [{ kind: "lift", name: reported, open: true }],
      load(slug),
      aliases,
    );
    assert.deepEqual([...status], [[id, true]]);
  });

test("a report stamped in universal time takes the date at the resort", () => {
  const read = (stamp, timeZone, now) =>
    reportDate(stamp, new Date(now), { timeZone });
  const evening = "2026-12-30T00:40:00Z";
  assert.deepEqual(read(evening, "America/Los_Angeles", "2026-12-30T00:52Z"), {
    date: "2026-12-29",
    age: 0,
  });
  const source = sources.find((s) => s.slug === "summit-at-snoqualmie");
  const area = {
    name: "Summit West",
    lifts: { lift: [{ name: "Alpha", status: "Open" }] },
  };
  const { file } = convert(
    {
      text: JSON.stringify({
        updated: evening,
        currentConditions: { resortLocations: { location: [{}] } },
        facilities: { areas: { area: [area] } },
      }),
      extra: {},
    },
    source,
    {
      lifts: [{ name: "Alpha", id: "1" }],
      trails: [],
      timeZone: "America/Los_Angeles",
    },
    new Date("2026-12-30T00:52Z"),
  );
  assert.equal(file.reportedOn, "2026-12-29");
});

test("every other name that a source gives is a feature of its map", () => {
  for (const { slug, aliases = {} } of sources) {
    if (
      ![
        "grouse-mountain",
        "mt-seymour",
        "manning-park",
        "hoodoo",
        "eaglecrest",
        "lutsen-mountains",
        "afton-alps",
        "welch-village",
        "granite-peak",
        "terry-peak",
        "alta",
        "brighton",
        "sundance",
        "beaver-mountain",
        "aspen-snowmass",
        "aspen-mountain",
        "aspen-highlands",
        "buttermilk",
        "copper-mountain",
        "crested-butte",
        "taos-ski-valley",
        "angel-fire",
        "ski-santa-fe",
        "ski-apache",
        "arizona-snowbowl",
        "sunrise-park",
      ].includes(slug)
    )
      continue;
    const { lifts, trails } = load(slug);
    for (const name of Object.values(aliases).filter(Boolean))
      assert.ok(
        [...lifts, ...trails].some((f) => f.name === name),
        `${slug}: ${name}`,
      );
  }
});

/** What a map would show for a report, by the names of its lifts and runs. */
function shown(slug, html, { lifts = [], trails = [], timeZone }) {
  const source = sources.find((s) => s.slug === slug);
  assert.ok(source, slug);
  const named = (f) => (typeof f === "string" ? { name: f } : f);
  const pack = {
    lifts: lifts.map(named).map((f) => ({ ...f, id: f.name })),
    trails: trails.map(named).map((f) => ({ ...f, id: f.name })),
    timeZone,
  };
  const { file } = convert(
    { text: html, extra: {} },
    source,
    pack,
    new Date("2026-12-30T18:00Z"),
  );
  const { today } = file;
  const answer = (f) =>
    today.unreportedTrails.includes(f.id)
      ? null
      : !today.closedTrails.includes(f.id);
  return {
    date: file.reportedOn,
    lifts: Object.fromEntries(
      pack.lifts.map((f) => [f.name, today.lifts[f.id]?.open ?? null]),
    ),
    trails: Object.fromEntries(pack.trails.map((f) => [f.name, answer(f)])),
    parks: today.openParks,
    groomed: today.groomedTrails,
    snow: file.snow,
  };
}

test("Grouse Mountain opens neither a lift on standby nor a partly open run, and keeps parks apart", () => {
  const row = (name, status, extra = "", note = "") =>
    `<li><span><span class='runs-blue'></span>
    ${name}${extra}</span><span><div class='note'>${note}</div></span>
    <span class='${status.toLowerCase()}'><span class='legend__night'></span>
    ${status}</span></li>`;
  const tab = (id, rows) =>
    `<div class='tab' id='${id}'><ul class='data-table'>${rows.join("")}</ul></div>`;
  const report = shown(
    "grouse-mountain",
    `<ul><li><span>24hrs</span><span>6cm</span><span>2in</span></li>
    <li><span>Depth Peak</span><span>130cm</span><span>51in</span></li>
    <li><span>Depth Plateau</span><span>120cm</span><span>47in</span></li></ul>
    ${tab("lifts", [
      row("Olympic Express High-Speed Quad Chair", "Open"),
      row("Peak Quad Chair", "Standby"),
      row("Short Cut Handle Tow", "Closed"),
    ])}
    ${tab("runs", [
      row("Paradise", "Open"),
      row("Blazes", "Open"),
      row("Upper Blazes", "Closed"),
      row("Side Cut", "Open"),
      row("Lower Side Cut", "Open"),
      row("Paper Trail", "Open", "", "To Midstation"),
    ])}
    ${tab("parks", [
      row(
        "Paradise Jib Park",
        "Closed",
        "<div class='details'>Flat Box - M</div>",
      ),
      row("Side Cut Park", "Closed"),
    ])}
    ${tab("munday", [row("Light Walk", "Open")])}`,
    {
      lifts: ["Olympic Express", "Peak Chair", "Short Cut Handle Tow"],
      trails: [
        "Paradise",
        "Blazes",
        "Side Cut",
        "Paper Trail",
        { name: "Jib Park", park: true },
        "Light Walk",
      ],
    },
  );
  assert.deepEqual(report, {
    date: undefined,
    lifts: {
      "Olympic Express": true,
      "Peak Chair": null,
      "Short Cut Handle Tow": false,
    },
    trails: {
      Paradise: true,
      Blazes: null,
      "Side Cut": true,
      "Paper Trail": null,
      "Jib Park": false,
      "Light Walk": null,
    },
    parks: [],
    groomed: undefined,
    snow: { baseDepth_cm: 120, baseMax_cm: 130, snowfall24h_cm: 6 },
  });
});

test("Mt Seymour reads the day column and takes hours for no status", () => {
  const run = (name, day, night) =>
    `<article class="node--type-trail"><div class="cell title">
    <div class="icon level" title="Beginner"><span>Level: Beginner</span></div>
    ${name}</div>${[
      ["Day", day],
      ["Night", night],
    ]
      .map(
        ([part, status]) =>
          `<div class="cell status">${status && `<div title="${status}"><span>Status ${part}: ${status}</span></div>`}</div>`,
      )
      .join("")}</article>`;
  const lift = (name, hours, runs = []) =>
    `<tr class="accordion-heading"><th>${name}<button>Run Status</button></th>
    <td>${hours}</td></tr><tr><td colspan="2">${runs.join("")}</td></tr>`;
  const table = (caption, rows) =>
    `<table><caption>${caption}</caption><tbody>${rows.join("")}</tbody></table>`;
  const page = (stamp) => `<p>Last Updated: ${stamp} @ 03:52pm</p>
    <ul><li>1 <span>cm</span> 24hr Snowfall</li><li>5 <span>cm</span> 48hr Snowfall</li>
    <li>155 <span>cm</span> At The Summit</li><li>126 <span>cm</span> At The Base</li></ul>
    ${table("Lifts", [
      lift("Lodge Chair", "8:30 AM - 9:30 PM", [
        run("Rookies", "Open", "Closed"),
        run("Lower Trapper John", "Open", "Open"),
        run("Upper Trapper John", "Closed", "Closed"),
        run("Cabin Trail", "", "Open"),
      ]),
      lift("Brockton Chair", "Closed", [run("Exit 22", "Closed", "Open")]),
    ])}
    ${table("Terrain Parks", [
      `<tr><th>Northlands</th><td>10:00 AM - 8:30 PM</td></tr>`,
      `<tr><th>Mushroom</th><td><div>Closed</div></td></tr>`,
    ])}
    ${table("Snowshoe", [lift("Trails", "9:00 AM", [run("Trail A", "Open", "Open")])])}`;
  const pack = {
    lifts: ["Lodge Chair", "Brockton Chair"],
    trails: [
      "Rookies",
      "Trapper John's",
      "Cabin Trail",
      "Exit 22",
      { name: "Northlands", park: true },
      { name: "Mushroom", park: true },
      "Trail A",
    ],
    timeZone: "America/Vancouver",
  };
  assert.deepEqual(shown("mt-seymour", page("Tue Dec  29"), pack), {
    date: "2026-12-29",
    lifts: { "Lodge Chair": null, "Brockton Chair": false },
    trails: {
      Rookies: true,
      "Trapper John's": null,
      "Cabin Trail": null,
      "Exit 22": false,
      Northlands: null,
      Mushroom: false,
      "Trail A": null,
    },
    parks: [],
    groomed: undefined,
    snow: { baseDepth_cm: 126, baseMax_cm: 155, snowfall24h_cm: 1 },
  });
  assert.throws(
    () => shown("mt-seymour", page("Sun Dec 20"), pack),
    /10 days old/,
  );
});

test("Manning Park reads its embedded report without taking today's date for the report's", () => {
  const item = (name, status, groomed) =>
    `<li ${groomed === undefined ? "" : `class="run-item" data-groomed="${groomed}"`} data-status="${status.toLowerCase()}">
    <span class="mtn-list__name">${name}</span><span>9:30 AM – 4:00 PM</span>
    <span class="mtn-pill" data-status="${status.toLowerCase()}">${status}</span></li>`;
  const depth = (place, base, metric) =>
    `<div><h3>${place}</h3><dl><dt>24 hours</dt><dd><span>1"</span><span>2cm</span></dd>
    <dt>Base</dt><dd><span>${base}"</span><span>${metric}cm</span></dd></dl></div>`;
  assert.deepEqual(
    shown(
      "manning-park",
      `<p>Wednesday, December 30, 2026</p>
      <section id="snow">${depth("Base Area", 37, 93)}${depth("Top of Bear Chair", 62, 157)}</section>
      <section id="lifts"><ul>${item("Blue Chair", "Closed")}${item("Bear Chair", "Hold")}
      ${item("Polar Coaster", "Open")}</ul></section>
      <section id="runs"><ul>${item("Loop", "Open", true)}${item("Tower Six", "Closed", false)}
      ${item("Out Apple Bowl", "Open", false)}</ul></section>`,
      {
        lifts: ["Blue Chair", "Bear Chair"],
        trails: [
          "The Loop",
          "Tower 6",
          "Outer Apple Bowl",
          "Poland Lake Trail",
        ],
      },
    ),
    {
      date: undefined,
      lifts: { "Blue Chair": false, "Bear Chair": null },
      trails: {
        "The Loop": true,
        "Tower 6": false,
        "Outer Apple Bowl": true,
        "Poland Lake Trail": null,
      },
      parks: undefined,
      groomed: ["The Loop"],
      snow: { baseDepth_cm: 93, baseMax_cm: 157, snowfall24h_cm: 2 },
    },
  );
});

test("Hoodoo counts only closures from the lift hours and needs all sections of a run", () => {
  const run = (name, status, mark) =>
    `<tr><td>${name}</td><td><img src="/download-1.png">EASIER</td><td>${status}</td>
    <td><img src="/${mark}-e1537.png"></td><td>*may be closed by patrol</td></tr>`;
  const page = (day) => `<p>Base:</p><p>40</p>
    <h2>Grooming Information for ${day}</h2>
    <table><tr><th>Trail</th><th>Difficulty/Color</th><th>Status</th><th>Groomed</th><th>Night Ski</th></tr>
    ${run("OVER EASY, LOWER (Below top of Manzanita)", "OPEN", "black-check")}
    ${run("OVER EASY, UPPER (Hoodoo Summit to RED ROAD)", "OPEN", "black-check")}
    ${run("IMPOSSIBLE DREAM, UPPER (Hoodoo Summit to OVER EASY)", "OPEN", "red-x")}
    ${run("IMPOSSIBLE DREAM, LOWER (below OVER EASY)", "CLOSED", "red-x")}
    ${run("CRATER", "OPEN", "red-x")}</table>
    <table><tr><th>DATE</th><th>DAY</th><th>SCHEDULE</th></tr><tr><td>1/4</td><td>MONDAY</td><td>CLOSED</td></tr></table>
    <table><tr><th>LIFT</th><th>HOURS</th></tr><tr><td>ED</td><td>9 AM to 9 PM</td></tr>
    <tr><td>HODAG</td><td>CLOSED</td></tr></table>`;
  const pack = {
    lifts: ["Ed Chair", "Hodag Chair"],
    trails: ["Over Easy", "Impossible Dream", "Crater"],
    timeZone: "America/Los_Angeles",
  };
  assert.deepEqual(
    shown("hoodoo", page("Wednesday, December 30, 2026"), pack),
    {
      date: "2026-12-30",
      lifts: { "Ed Chair": null, "Hodag Chair": false },
      trails: { "Over Easy": true, "Impossible Dream": null, Crater: true },
      parks: undefined,
      groomed: ["Over Easy"],
      snow: { baseDepth_cm: 101.6, snowfall24h_cm: null },
    },
  );
  // The resort closes on some weekdays, and then yesterday's page can stay.
  assert.throws(
    () => shown("hoodoo", page("Tuesday, December 29, 2026"), pack),
    /1 days old/,
  );
});

test("Eaglecrest reads chairs, runs and gates, and needs all parts of Hillary's", () => {
  const table = (head, rows, second = "STATUS") =>
    `<table><thead><tr><th>${head}</th><th>${second}</th></tr></thead><tbody>${rows
      .map(([name, status]) => `<tr><td>${name}</td><td>${status}</td></tr>`)
      .join("")}</tbody></table>`;
  const page = (stamp) => `<p>Last updated: ${stamp} 12:25 PM</p>
    <table><tr><td></td><td>BASE</td><td>SUMMIT</td></tr>
    <tr><td>Snowpack</td><td>10</td><td>75</td></tr></table>
    ${table("Trail", [["Lower Hilary's", "Closed"]], "Updated- 12/26")}
    ${table("CHAIRLIFT", [
      ["Porcupine", "Open"],
      ["Ptarmigan", "Closed"],
      ["Hours of Operation", "Opening Day TBD"],
    ])}
    ${table("Trail", [
      ["Cheechako", "Open"],
      ["Upper Hilary's", "Closed"],
      ["Middle Hilary's", "Open"],
      ["Lower Hilary's", "Open"],
    ])}
    ${table("TERRAIN", [
      ["West Bowl", "Closed"],
      ["Beacon Park", "Open"],
    ])}`;
  const pack = {
    lifts: ["Porcupine Chair", "Ptarmigan Chair"],
    trails: ["Cheechacko", "Hillary's", "Lower Hillary's", "West Bowl"],
    timeZone: "America/Anchorage",
  };
  assert.deepEqual(shown("eaglecrest", page("Dec 29, 2026"), pack), {
    // The date belongs to the weather, so it only shows that the page is alive.
    date: undefined,
    lifts: { "Porcupine Chair": true, "Ptarmigan Chair": false },
    trails: {
      Cheechacko: true,
      "Hillary's": null,
      "Lower Hillary's": true,
      "West Bowl": false,
    },
    parks: undefined,
    groomed: undefined,
    snow: { baseDepth_cm: 25.4, baseMax_cm: 190.5, snowfall24h_cm: null },
  });
  assert.throws(
    () => shown("eaglecrest", page("Apr 5, 2026"), pack),
    /days old/,
  );
});
test("a page that names files to load ahead is read without loading them", async () => {
  const failures = [],
    note = (error) => failures.push(error);
  process.on("unhandledRejection", note);
  const rows = readStatus(
    `<link rel="preload" as="fetch" href="/data/1.json"><script>const tag = "<link " + end;</script>
    <ul><li><b>Summit</b> <i>Open</i></li></ul><script>later();</script>`,
    { groups: [{ kind: "lift", rows: "li", name: "b", status: "i" }] },
  );
  await new Promise((done) => setTimeout(done, 20));
  process.off("unhandledRejection", note);
  assert.deepEqual(rows, [{ kind: "lift", name: "Summit", open: true }]);
  assert.deepEqual(failures, []);
});
