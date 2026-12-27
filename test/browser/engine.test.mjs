// The real renderer in Chrome, through the same calls a website makes.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { PNG } from "pngjs";
import { createServer } from "vite";
import { compile } from "../../pipeline/lib/validate.mjs";
import { load, slugs } from "../packs.mjs";
import { createPack } from "../../engine/pack.js";
import { resort } from "../fixtures/resort.mjs";

const root = new URL("../..", import.meta.url).pathname,
  proof = process.env.PROOF;
if (proof) mkdirSync(proof, { recursive: true });
let browser, server, base;
before(async () => {
  server = await createServer({
    root,
    configFile: false,
    logLevel: "error",
    server: { port: 0, host: "127.0.0.1", hmr: false, watch: null },
    optimizeDeps: { entries: ["test/browser/page.html"] },
  });
  await server.listen();
  base = server.resolvedUrls.local[0];
  browser = await chromium.launch({
    executablePath: process.env.CHROME || "/usr/bin/google-chrome",
    args: [
      "--no-sandbox",
      "--enable-unsafe-swiftshader",
      "--use-angle=swiftshader",
    ],
  });
});
after(async () => {
  await browser?.close();
  await server?.close();
});

const sizes = {
  desktop: { width: 1400, height: 900 },
  // The map sits inside a page, away from its corner.
  embedded: { width: 1400, height: 960, box: [140, 70, 1180, 820] },
  phone: { width: 390, height: 844, touch: true },
  relief: { width: 1100, height: 800, options: { renderer: "2d" } },
};
// ONLY=stowe,burke checks some mountains. Every one takes about an hour.
const chosen = process.env.ONLY?.split(",") ?? slugs;
const mountains = {
  "invented resort": { open: () => createPack(resort()), source: null },
  ...Object.fromEntries(
    chosen.map((s) => [
      s,
      { open: () => load(s), source: "/mountains/" + s + "/pack/" },
    ]),
  ),
};

async function openPage(t, { width, height, touch, box }) {
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: !!touch,
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(60000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.stack));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  t.after(() => page.close());
  await page.goto(base + "test/browser/page.html");
  await page.waitForFunction(() => window.mountSkiMap);
  if (box)
    await page.evaluate(([left, top, w, h]) => {
      document.querySelector("#host").style.cssText =
        `inset:auto;left:${left}px;top:${top}px;width:${w}px;height:${h}px`;
    }, box);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const trace = () =>
    page.locator("#trace").evaluate((c) => {
      const { width, height } = c,
        d = c.getContext("2d").getImageData(0, 0, width, height).data,
        count = {};
      for (let i = 0; i < d.length; i += 4) {
        if (!d[i + 3]) continue;
        const key = [d[i], d[i + 1], d[i + 2], d[i + 3]].join();
        count[key] = (count[key] ?? 0) + 1;
      }
      return count;
    });
  return {
    page,
    errors,
    click,
    trace,
    $: (s) => page.locator(s),
    mount: (source, options = {}) =>
      page.evaluate(
        async ([source, options]) => {
          window.map = mountSkiMap(
            document.querySelector("#host"),
            source ?? resort(),
            options,
          );
          await map.ready;
        },
        [source, options],
      ),
    frames: () =>
      page.evaluate(
        () =>
          new Promise((r) =>
            requestAnimationFrame(() => requestAnimationFrame(() => r())),
          ),
      ),
    async shot(name) {
      const data = await page.screenshot(
        proof ? { path: proof + "/" + name.replaceAll(" ", "-") + ".png" } : {},
      );
      return PNG.sync.read(data);
    },
    async toggle(name) {
      await click("Layers");
      await page.getByRole("switch", { name, exact: true }).click();
      await click("Layers");
    },
    async find(text) {
      await click("Find");
      await page.getByRole("searchbox").fill(text);
      await page.locator("#results button").first().click();
    },
  };
}
const changed = (a, b) => {
  let n = 0;
  for (let i = 0; i < a.data.length; i += 4)
    if (Math.abs(a.data[i] - b.data[i]) > 10) n++;
  return n;
};
const ink = {
  easy: "0,162,85,255",
  intermediate: "0,101,230,255",
  advanced: "34,40,53,255",
  expert: "8,12,22,255",
};
const amber = "255,173,97,255";

for (const [name, { open: decode, source }] of Object.entries(mountains))
  for (const [size, setup] of Object.entries(sizes))
    test(`${name} works on ${size}`, async (t) => {
      const pack = decode();
      const ui = await openPage(t, setup);
      const { page, $, click, trace, frames } = ui;
      await ui.mount(source, setup.options);
      const flat = size === "relief";
      assert.equal(await $("#load").count(), 0);
      assert.equal(await page.getByText("2D relief").isVisible(), flat);
      if (setup.box) {
        const [left, top, w, h] = setup.box,
          b = await $("#map").boundingBox();
        assert.deepEqual([b.x, b.y, b.width, b.height], [left, top, w, h]);
      }

      // Grade colors, in two kinds of light
      await click("Clear");
      const overhead = pack.mountain.cameras.findIndex((c) => c.eye[0] === 0);
      await page.evaluate((i) => map.camera(i), Math.max(0, overhead));
      // A learner run of a few meters is smaller than a pixel in the overview.
      const open = pack.trails.filter(
        (x) => !pack.ops.closed(x, false) && x.length_m > 300,
      );
      for (const time of ["Night", "Midday"]) {
        await click(time);
        await frames();
        const seen = await trace();
        for (const [grade, color] of Object.entries(ink))
          if (open.some((x) => x.difficulty === grade))
            assert.ok(seen[color] > 3, `${grade} in ${time}`);
      }

      // Closed runs are an option, and look faded
      const total = (c) => Object.values(c).reduce((a, b) => a + b, 0);
      const before = total(await trace());
      assert.ok(await $("#fade").isHidden());
      await ui.toggle("All trail lines (incl. closed)");
      await frames();
      assert.ok(total(await trace()) > before);
      assert.ok(await $("#fade").isVisible());
      await ui.toggle("All trail lines (incl. closed)");

      // Backcountry, from the map and from Layers
      const hud = page.getByRole("button", {
        name: "Backcountry",
        exact: true,
      });
      assert.equal((await trace())[amber] ?? 0, 0);
      const routes = pack.offmap.filter((f) => f.kind !== "track");
      if (!routes.length) assert.ok(await hud.isHidden());
      else {
        await hud.click();
        await frames();
        // Some hills only have routes beyond the edge of the overview.
        const { target, width_m } =
          pack.mountain.cameras[Math.max(0, overhead)];
        const near = ([x, z]) =>
          Math.hypot(x - target[0], z - target[1]) < width_m / 4;
        if (routes.some((f) => f.path?.some(near)))
          assert.ok((await trace())[amber] > 10);
        await click("Layers");
        const control = page.getByRole("switch", {
          name: "Backcountry routes",
        });
        assert.ok(await control.isChecked());
        await control.click();
        assert.equal(await hud.getAttribute("aria-pressed"), "false");
        await click("Layers");
      }

      // Time and weather are separate
      await click("Night");
      await click("Snow");
      const report = $("#conditions");
      assert.match(await report.innerText(), /Night[\s\S]*Snow/);
      assert.ok(await $("#snow").isVisible());
      await ui.toggle("Weather");
      assert.match(await report.innerText(), /Night[\s\S]*Weather off/);
      assert.ok(await $("#snow").isHidden());
      const lit = pack.trails.filter((x) => x.lit).length;
      assert.equal(
        /night skiing/i.test(await report.innerText()),
        lit > 0 || pack.mountain.nightSkiing.available === true,
      );
      await ui.shot(`${name} ${size} night`);
      await click("Clear");
      await click("Midday");

      // Lift cards, hotkeys and motion
      await page.evaluate(() => map.camera(0));
      // A hill that closed for good has no lift with a wait, or one that moves.
      const running = pack.lifts.find((l) => pack.ops.wait(l, false) > 0),
        lift = running ?? pack.lifts[0];
      // Find can list a station with the lift's name first.
      await page.evaluate((id) => map.select(id), lift.id);
      const card = $("#feature");
      assert.ok((await card.innerText()).includes(lift.name));
      assert.match(
        await card.innerText(),
        running ? /Illustrative wait/ : /Closed/,
      );
      if (setup.touch) await click("Bottom");
      else await page.keyboard.press("b");
      assert.equal(
        await page
          .getByRole("button", { name: "Bottom", exact: true })
          .getAttribute("aria-pressed"),
        "true",
      );
      if (!flat && running) {
        const a = await ui.shot(`${name} ${size} lift`);
        let moved = 0;
        for (let i = 0; i < 10 && moved <= 20; i++) {
          await page.waitForTimeout(250);
          moved = changed(a, await ui.shot(`${name} ${size} lift`));
        }
        assert.ok(moved > 20, "lifts move");
        await click("Pause lifts");
        // A slow renderer may still be drawing its last moving frame.
        let last = await ui.shot("paused"),
          still = false;
        for (let i = 0; i < 6 && !still; i++) {
          await page.waitForTimeout(250);
          const next = await ui.shot("paused");
          still = changed(last, next) === 0;
          last = next;
        }
        assert.ok(still, "lifts stop");
      }
      await click("Dismiss");

      // Typing never drives the map
      await click("Find");
      await page.getByRole("searchbox").pressSequentially("wasdtbf");
      assert.equal(await page.getByRole("searchbox").inputValue(), "wasdtbf");
      await page.keyboard.press("Escape");

      // Lodges
      const [lodge] = pack.lodges;
      await ui.find(lodge.name);
      const panel = $("#lodge");
      assert.ok((await panel.innerText()).includes(lodge.title ?? lodge.name));
      if (lodge.dining)
        assert.ok((await panel.innerText()).includes(lodge.dining));
      await click("Busy");
      assert.match(await panel.innerText(), /Saved here · Busy/);
      await ui.shot(`${name} ${size} lodge`);

      // Notes
      const add = panel.getByRole("button", { name: "Add note" });
      await add.click();
      await page.locator("#editor [name=title]").fill("Test <b>note</b>");
      await page.locator("#editor [name=body]").fill("Quiet before ten.");
      await click("Save note");
      assert.ok((await panel.innerText()).includes("Test <b>note</b>"));
      await click("Copy JSON for PR");
      const json = JSON.parse(await panel.locator("textarea").inputValue());
      assert.equal(json.targetId, lodge.id);
      assert.deepEqual(validNote([json]), []);
      await page.keyboard.press("Escape");
      assert.ok(await panel.isHidden());

      // Reviewed warnings
      const note = pack.notes.find((n) => n.targetType === "offmap");
      if (note) {
        const target = pack.find(note.targetId);
        await page.evaluate((id) => map.select(id), target.id);
        assert.ok((await card.innerText()).includes(note.body));
        assert.equal(await hud.getAttribute("aria-pressed"), "true");
        await ui.shot(`${name} ${size} note`);
        await click("Dismiss");
      }

      // Steepness
      const steep = pack.mountain.cameras.findIndex((c) =>
        c.layers?.includes("steepness"),
      );
      if (steep < 0)
        await page.evaluate(() => map.set({ layers: { steepness: true } }));
      else await page.evaluate((i) => map.camera(i), steep);
      const legend = $("#warnings");
      assert.ok(await legend.isVisible());
      assert.equal(
        /cliff/i.test(await legend.innerText()),
        pack.mountain.terrain.hazards.cliffs,
      );
      await ui.shot(`${name} ${size} steep`);
      assert.deepEqual(ui.errors, []);
    });
const validNote = (() => {
  const check = compile(new URL("../../pack.schema.json", import.meta.url));
  return (notes) => {
    const { grids, ...raw } = resort();
    return check({ ...raw, notes });
  };
})();

test("pointing at a drawn line names that line, wherever the map sits", async (t) => {
  const ui = await openPage(t, sizes.embedded);
  const { page, $ } = ui;
  await ui.mount(null);
  await ui.click("Pause lifts");
  await page.evaluate(() => {
    map.set({ layers: { lifts: false, places: false } });
    map.camera("Overview");
  });
  await ui.frames();
  const spots = await $("#trace").evaluate((c) => {
    const { left, top } = c.getBoundingClientRect(),
      d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data,
      out = [];
    const root = c.getRootNode();
    for (let y = 150; y < c.height - 250; y++)
      for (let x = 320; x < c.width - 120; x++) {
        const i = 4 * (y * c.width + x);
        if (
          d[i] === 0 &&
          d[i + 1] === 101 &&
          d[i + 2] === 230 &&
          root.elementFromPoint(x + left, y + top)?.id === "map"
        )
          out.push([x + left, y + top]);
      }
    return out;
  });
  assert.ok(spots.length > 20);
  const [x, y] = spots[Math.floor(spots.length / 2)];
  await page.mouse.move(x, y);
  await ui.frames();
  assert.match(await $("#feature").innerText(), /Middle/);
  await page.mouse.click(x, y);
  assert.match(await $("#feature.locked").innerText(), /Middle/);
  assert.deepEqual(ui.errors, []);
});

test("maps mount, leave and swap without leftovers", async (t) => {
  const ui = await openPage(t, sizes.desktop);
  const { page } = ui;
  const urls = chosen.map((s) => "/mountains/" + s + "/pack/");
  for (const source of [...urls, null, ...urls]) {
    await ui.mount(source);
    const slug = source?.split("/")[2],
      expected = slug ? load(slug).mountain.name : "Testberg";
    assert.equal(await ui.$("h1").textContent(), expected);
    await page.evaluate(() => map.destroy());
    assert.equal(
      await page.evaluate(
        () => document.querySelector("#host").childNodes.length,
      ),
      0,
    );
  }
  // Leaving while the files are still loading
  const outcome = await page.evaluate(async (url) => {
    const early = mountSkiMap(document.querySelector("#host"), url);
    early.destroy();
    return early.ready.then(
      () => "loaded",
      (e) => e.name,
    );
  }, urls[0]);
  assert.equal(outcome, "AbortError");
  // The page's own fields still work after a map has been there.
  await page.locator("#outside").pressSequentially("wasd");
  assert.equal(await page.locator("#outside").inputValue(), "wasd");
  await page.waitForTimeout(300);
  assert.deepEqual(ui.errors, []);
});

test("a map follows its container when the page resizes it", async (t) => {
  const ui = await openPage(t, sizes.desktop);
  await ui.mount(null);
  await ui.page.evaluate(() => {
    document.querySelector("#host").style.cssText =
      "inset:auto;left:20px;top:40px;width:380px;height:700px";
  });
  await ui.frames();
  await ui.page.waitForTimeout(200);
  const { width, height } = await ui.$("#trace").boundingBox();
  assert.deepEqual([width, height], [380, 700]);
  // Container rules, not window rules, pick the phone layout.
  assert.ok((await ui.$("#conditions").boundingBox()).width < 380);
  const buttons = await ui.$("#layers").boundingBox();
  assert.ok(buttons.x + buttons.width <= 400);
  assert.deepEqual(ui.errors, []);
});

test("a hostile pack shows as text and never runs", async (t) => {
  const ui = await openPage(t, sizes.desktop);
  const { page } = ui;
  await page.evaluate(async () => {
    window.hits = 0;
    const bad = '<img src=x onerror="hits++">',
      script = "javascript:hits++",
      pack = resort();
    const spoil = (o) => {
      for (const [key, v] of Object.entries(o ?? {})) {
        if (v && typeof v === "object" && !(v instanceof Uint8Array)) spoil(v);
        else if (
          ["name", "title", "body", "description", "dining", "text"].includes(
            key,
          )
        )
          o[key] = bad + v;
        else if (["accessLabel", "label", "author", "state"].includes(key))
          o[key] = bad;
        else if (key === "url") o[key] = script;
      }
    };
    spoil(pack);
    pack.mountain.attribution[0].url = script;
    pack.lodges.lodges[0].url = script;
    pack.mountain.terrain.hazards.resolution_m = bad;
    pack.weather.today.summit.temp = bad;
    window.map = mountSkiMap(document.querySelector("#host"), pack, {
      mountains: [{ slug: "testberg", name: bad, state: bad }],
    });
    await map.ready;
    map.set({ layers: { backcountry: true, tracks: true, closed: true } });
    for (const id of ["base", "p1", "aid", "cabin", "t1", "b2", "b4", "n1"])
      map.select(id);
  });
  await ui.find("Base Lodge");
  await ui.click("Map information");
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => window.hits), 0);
  assert.equal(await page.locator("#host img").count(), 0);
  const links = await page
    .locator("#host a[href]")
    .evaluateAll((all) => all.map((a) => a.protocol));
  assert.deepEqual(
    links.filter((p) => !["https:", "http:"].includes(p)),
    [],
  );
});

test("live status names its source and time, and says what it does not know", async (t) => {
  const ui = await openPage(t, sizes.desktop),
    card = ui.$("#feature"),
    panel = ui.$("#conditions");
  await ui.mount();
  assert.match(await panel.innerText(), /sample lifts/i);
  await ui.page.evaluate(() => map.select("cabin"));
  assert.match(await card.innerText(), /open · illustrative status/i);
  const use = (change) =>
    ui.page.evaluate(
      (change) =>
        map.operations({
          illustrative: false,
          fetchedAt: new Date().toISOString(),
          reportedOn: "2026-01-05",
          source: "<b>Testberg</b> report",
          sourceUrl: "https://example.com/report",
          today: {
            lifts: { cabin: { open: false } },
            closedTrails: [],
            unreportedTrails: ["t1"],
          },
          ...change,
        }),
      change,
    );
  assert.equal(await use(), true);
  // The open card changes in place.
  assert.match(await card.innerText(), /closed/i);
  assert.doesNotMatch(await card.innerText(), /illustrative|wait/i);
  assert.match(await panel.innerText(), /<b>Testberg<\/b> report/i);
  assert.match(await panel.innerText(), /report of Jan 5 · checked .*\d:\d\d/i);
  assert.doesNotMatch(await panel.innerText(), /sample|illustrative/i);
  assert.equal(
    await panel.locator("a").getAttribute("href"),
    "https://example.com/report",
  );
  for (const id of ["tram", "t1"]) {
    await ui.page.evaluate((id) => map.select(id), id);
    assert.match(await card.innerText(), /status not reported/i);
  }
  await ui.page.evaluate(() => map.set({ previous: true }));
  assert.match(
    await panel.innerText(),
    /no lift or trail status for this day/i,
  );
  assert.doesNotMatch(await panel.innerText(), /checked|illustrative/i);
  await ui.page.evaluate(() => map.set({ previous: false }));
  // Old status ends, and the sample comes back under its own name.
  assert.equal(await use({ fetchedAt: "2020-01-01T12:00:00Z" }), false);
  assert.match(await panel.innerText(), /sample lifts/i);
  assert.deepEqual(ui.errors, []);
});
test("page keys belong to the page until the map is in use", async (t) => {
  const ui = await openPage(t, sizes.embedded);
  const { page } = ui;
  await ui.mount(null);
  await page.evaluate(() => {
    document.body.style.height = "4000px";
    map.set({ paused: true });
  });
  // The browser scrolls the page for an arrow key that nobody claims. Software
  // rendering can delay that scroll by seconds, so watch the claim instead.
  await page.evaluate(() => {
    window.claims = [];
    addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") claims.push(e.defaultPrevented);
    });
  });
  const claims = () => page.evaluate(() => claims.splice(0));
  await page.mouse.move(5, 5);
  await page.keyboard.press("ArrowDown");
  assert.deepEqual(await claims(), [false]);
  await page.mouse.click(700, 400);
  await page.keyboard.press("Escape");
  const before = await ui.shot("keys");
  await page.keyboard.down("ArrowDown");
  await page.waitForTimeout(400);
  await page.keyboard.up("ArrowDown");
  await ui.frames();
  assert.deepEqual([...new Set(await claims())], [true]);
  assert.ok(changed(before, await ui.shot("keys")) > 1000, "the map pans");
});

test("a map that fails halfway gives its graphics memory back", async (t) => {
  const ui = await openPage(t, sizes.desktop);
  const lost = await ui.page.evaluate(async () => {
    let made = 0,
      gone = 0;
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      const context = original.call(this, type, ...rest);
      if (type === "webgl2" && context && !this.counted) {
        this.counted = true;
        made++;
        this.addEventListener("webglcontextlost", () => gone++);
      }
      return context;
    };
    const pack = resort();
    // Valid enough to start drawing, then broken for the first readout.
    pack.mountain.cameras[0].readout = null;
    pack.mountain.cameras[0].target = null;
    const map = mountSkiMap(document.querySelector("#host"), pack);
    const failed = await map.ready.then(
      () => false,
      () => true,
    );
    await new Promise((r) => setTimeout(r, 300));
    map.destroy();
    return { failed, made, gone };
  });
  assert.deepEqual(lost, { failed: true, made: 1, gone: 1 });
});

test("a missing pack explains itself on the map", async (t) => {
  const ui = await openPage(t, sizes.desktop);
  await ui.page.route("**/nowhere/**", (r) => r.fulfill({ status: 404 }));
  const reason = await ui.page.evaluate(() => {
    window.map = mountSkiMap(document.querySelector("#host"), "/nowhere/");
    return map.ready.catch((e) => e.message);
  });
  assert.match(reason, /mountain\.json \(404\)/);
  assert.match(await ui.page.getByRole("alert").innerText(), /could not load/i);
});

test("cards tell an area, a warned route and a retired lift apart from the rest", async (t) => {
  const ui = await openPage(t, sizes.desktop);
  await ui.page.evaluate(async () => {
    const raw = resort();
    const ring = [
      [-900, -900],
      [-500, -900],
      [-500, -500],
      [-900, -900],
    ];
    raw.trails.features.push({
      id: "woods",
      name: "Mapped Woods",
      difficulty: "advanced",
      glade: true,
      area: true,
      path: ring,
    });
    raw.backcountry.features.push(
      {
        id: "edge",
        name: "Side Basin",
        kind: "tour",
        area: true,
        path: ring,
      },
      {
        id: "nordic",
        name: "Lake Loop",
        kind: "tour",
        accessLabel: "Managed Nordic trail",
        maxSlope_deg: 31,
        nearCliff: true,
        path: ring.slice(0, 3),
      },
    );
    // Open with a wait in the sample status file
    raw.lifts.features.find((l) => l.id === "tram").retired = true;
    Object.assign(
      raw.lifts.features.find((l) => l.id === "bar"),
      { surface: "j-bar", seats: 1 },
    );
    window.map = mountSkiMap(document.querySelector("#host"), raw);
    await map.ready;
  });
  const card = async (id) => {
    await ui.page.evaluate((id) => map.select(id), id);
    const text = await ui.$("#feature").innerText();
    const actions = await ui.$("#feature .actions button").count();
    return { text, actions };
  };
  const woods = await card("woods");
  assert.match(woods.text, /Glade area[\s\S]*Mapped Woods[\s\S]*Advanced/i);
  assert.match(woods.text, /no mapped centerline/i);
  assert.doesNotMatch(woods.text, /drop|undefined|NaN/);
  assert.equal(woods.actions, 1);
  assert.equal((await card("t5")).actions, 3);

  const edge = await card("edge");
  assert.match(edge.text, /Area boundary/i);
  assert.match(edge.text, /does not show a descent/);
  const nordic = await card("nordic");
  assert.match(nordic.text, /Managed Nordic trail/i);
  assert.match(nordic.text, /31° max/);
  assert.match(nordic.text, /cliff nearby/i);
  assert.doesNotMatch(nordic.text, /Ski tour/i);

  const old = await card("tram");
  assert.match(old.text, /Retired/);
  assert.doesNotMatch(old.text, /\bOpen\b|wait/i);
  assert.match((await card("bar")).text, /J-bar · 1 rider/);
  assert.match((await card("cabin")).text, /Open-air gondola/);
  const closed = (await card("cabin2")).text;
  assert.match(closed, /Gondola/);
  assert.doesNotMatch(closed, /Open-air/);

  // People still use a lift's former name.
  await ui.page.getByRole("button", { name: "Find", exact: true }).click();
  await ui.page.getByLabel("Search map").fill("grandpa");
  assert.match(await ui.$("#results").innerText(), /Old Double/);
  assert.deepEqual(ui.errors, []);
});

test("the way home goes through the host page, and modified clicks stay links", async (t) => {
  const ui = await openPage(t, sizes.desktop);
  await ui.page.evaluate(async () => {
    window.left = 0;
    window.map = mountSkiMap(document.querySelector("#host"), resort(), {
      mountains: [{ slug: "testberg", name: "Testberg", state: "Imaginary" }],
      home: "/explore",
      onHome: () => left++,
    });
    await map.ready;
  });
  const back = ui.page.getByRole("link", { name: /All Mountains/ });
  assert.equal(await back.getAttribute("href"), "/explore");
  const prevented = (init) =>
    back.evaluate((a, init) => {
      let seen;
      window.addEventListener(
        "click",
        (e) => {
          seen = e.defaultPrevented;
          e.preventDefault();
        },
        { once: true },
      );
      a.dispatchEvent(
        new MouseEvent("click", {
          bubbles: true,
          composed: true,
          cancelable: true,
          ...init,
        }),
      );
      return seen;
    }, init);
  assert.equal(await prevented({}), true);
  assert.equal(await ui.page.evaluate(() => left), 1);
  assert.equal(await prevented({ ctrlKey: true }), false);
  assert.equal(await ui.page.evaluate(() => left), 1);
});

/** Hide everything but the ground, so shots compare the renderer alone. */
const groundOnly = (page) =>
  page.evaluate(() => {
    const style = document.createElement("style");
    style.textContent =
      "*, *::before { visibility: hidden !important } #map { visibility: visible !important }";
    document.querySelector("#host").firstElementChild.shadowRoot.append(style);
  });

for (const renderer of ["3d", "2d"])
  test(`at night a lit run glows only on days it is open, in ${renderer}`, async (t) => {
    // "lit" is a run with lights, open today and closed the day before.
    async function nights(lit) {
      const ui = await openPage(t, { width: 900, height: 700 });
      await ui.page.evaluate(
        async ([lit, renderer]) => {
          const raw = resort();
          raw.trails.features.find((f) => f.id === "t2").lit = lit;
          raw.operations.today.closedTrails = [];
          raw.operations.previous.closedTrails = ["t2"];
          window.map = mountSkiMap(document.querySelector("#host"), raw, {
            renderer: renderer === "2d" ? "2d" : undefined,
          });
          await map.ready;
          map.set({
            time: "Night",
            weather: "Clear",
            paused: true,
            layers: { lifts: false, closed: true },
          });
        },
        [lit, renderer],
      );
      await groundOnly(ui.page);
      const shots = [];
      for (const previous of [false, true, false]) {
        await ui.page.evaluate((previous) => map.set({ previous }), previous);
        await ui.frames();
        await ui.frames();
        shots.push(await ui.shot(`night ${renderer} ${lit} ${shots.length}`));
      }
      assert.deepEqual(ui.errors, []);
      return shots;
    }
    const [open, closed, again] = await nights(true);
    const [dark, darkBefore] = await nights(false);
    assert.ok(changed(open, dark) > 300, "open: " + changed(open, dark));
    assert.equal(changed(closed, darkBefore), 0, "closed runs stay dark");
    assert.equal(changed(open, again), 0, "the glow comes back");
  });

test("turning the map keeps its focus, even one above the ground", async (t) => {
  // OrbitControls turns 2π × rotateSpeed (0.54) per viewport height, so a
  // quarter turn is a whole number of pixels here.
  const ui = await openPage(t, { width: 1050, height: 756 });
  for (const target of [
    [123, 217],
    [-355, 77],
    [711, -433],
  ]) {
    await ui.page.evaluate(async (target) => {
      window.map?.destroy();
      const raw = resort();
      Object.assign(raw.mountain.cameras[0], {
        target,
        elevation_m: 900,
        eye: [1500, 900, 1200],
      });
      window.map = mountSkiMap(document.querySelector("#host"), raw);
      await map.ready;
      map.set({ time: "Midday", weather: "Clear", paused: true });
    }, target);
    await groundOnly(ui.page);
    await ui.frames();
    const start = await ui.shot("focus start");
    for (let i = 0; i < 4; i++) {
      await ui.page.mouse.move(330, 358);
      await ui.page.mouse.down();
      for (let step = 1; step <= 5; step++) {
        await ui.page.mouse.move(330 + 70 * step, 358);
        await ui.frames();
      }
      await ui.page.mouse.up();
      await ui.frames();
      if (i === 1)
        assert.ok(changed(start, await ui.shot("focus half")) > 50000);
    }
    const moved = changed(start, await ui.shot("focus end"));
    assert.ok(moved < 1050 * 756 * 0.02, `${target}: ${moved} pixels moved`);
  }
  assert.deepEqual(ui.errors, []);
});

test("trees that come back on the way in bring their shadows", async (t) => {
  const ui = await openPage(t, { width: 900, height: 700 });
  await ui.page.evaluate(async () => {
    const raw = resort();
    // The first view is far enough away to thin the whole forest.
    raw.mountain.cameras[0].eye = [6200, 4200, 5200];
    window.map = mountSkiMap(document.querySelector("#host"), raw);
    await map.ready;
    map.set({ time: "Midday", weather: "Clear", paused: true });
  });
  await groundOnly(ui.page);
  const settle = async () => {
    for (let i = 0; i < 8; i++) await ui.frames();
  };
  await settle();
  await ui.page.evaluate(() => map.camera(1));
  await settle();
  const arrived = await ui.shot("shadows arrived");
  // Another time of day and back draws every shadow again.
  for (const time of ["Golden Hour", "Midday"]) {
    await ui.page.evaluate((time) => map.set({ time }), time);
    await settle();
  }
  const fresh = await ui.shot("shadows fresh");
  assert.equal(changed(arrived, fresh), 0);
  assert.deepEqual(ui.errors, []);
});
