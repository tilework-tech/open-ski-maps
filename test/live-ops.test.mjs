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
import { politeFetcher } from "../pipeline/live/ops/polite.mjs";
import { readStatus } from "../pipeline/live/ops/read.mjs";
import { matchFeatures } from "../pipeline/live/ops/match.mjs";
import { refresh } from "../pipeline/live/ops/refresh.mjs";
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
    "Pas ouverte",
    "Ouverte bientôt",
    "Not closed",
  ])
    assert.deepEqual(
      readStatus(
        `<table id="lifts"><tr><td>Summit</td><td class="open">${words}</td></tr></table>`,
        table,
      ),
      [{ kind: "lift", name: "Summit", open: null }],
      words,
    );
});

const readAs = (slug, html) =>
  readStatus(
    html,
    sources.find((s) => s.slug === slug),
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
      { kind: "trail", name: "Bravo", open: false },
    ],
  );
});

test("a tick beside a closed run does not open it", () => {
  assert.deepEqual(
    readAs(
      "wisp",
      `<table><tr><td data-title="Run Name">Alpha</td>
       <td data-title="Status" class="closed"><img src="tick.png"></td></tr></table>`,
    ),
    [{ kind: "trail", name: "Alpha", open: false }],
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
