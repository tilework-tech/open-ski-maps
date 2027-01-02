// The real renderer in Chrome, through the same calls a website makes.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import * as T from "three";
import { chromium } from "playwright";
import { PNG } from "pngjs";
import { createServer } from "vite";
import { after, before } from "./hooks.mjs";
import { compile } from "../../pipeline/lib/validate.mjs";
import {
  claimCard,
  phoneTextures,
  pinDate,
  pinMemory,
  plainTextures,
  visitorDot,
  watchLines,
} from "../../bench/probe.js";
import { load, slugs } from "../packs.mjs";
import { createPack, EXAGGERATION } from "../../engine/pack.js";
import { createLifts } from "../../engine/lifts.js";
import { avalancheOrg } from "../fixtures/avalanche.mjs";
import { computed, resort } from "../fixtures/resort.mjs";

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
// SMOOTH=1 draws smooth edges in every test, as on a graphics card.
// The picture then gets smoother for 8 frames after a change, so tests that compare
// exact pictures right away fail with it.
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

/** Noon at the invented resort. By night lifts stand still and trails are closed. */
const NOON = Date.UTC(2026, 11, 27, 17);

async function openPage(
  t,
  {
    width,
    height,
    touch,
    box,
    dpr,
    motion,
    memory = 8,
    card = process.env.SMOOTH,
    textures,
    date = NOON,
  },
) {
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: !!touch,
    isMobile: !!touch,
    deviceScaleFactor: dpr,
    reducedMotion: motion ? "no-preference" : "reduce",
  });
  page.setDefaultTimeout(60000);
  const errors = [];
  let workers = 0;
  page.on("worker", () => workers++);
  page.on("pageerror", (e) => errors.push(e.stack));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  t.after(() => page.close());
  await page.addInitScript(pinMemory, memory);
  await page.addInitScript(pinDate, date);
  await page.addInitScript(watchLines);
  if (card) await page.addInitScript(claimCard);
  if (textures) await page.addInitScript(textures);
  await page.goto(base + "test/browser/page.html");
  await page.waitForFunction(() => window.mountSkiMap);
  if (box)
    await page.evaluate(([left, top, w, h]) => {
      document.querySelector("#host").style.cssText =
        `inset:auto;left:${left}px;top:${top}px;width:${w}px;height:${h}px`;
    }, box);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  /** How many pixels have each color among the lines of trails, routes and lifts. */
  const trace = () =>
    page.locator("#map").evaluate(async (c) => {
      const count = {},
        pictures = [await window.trailLines()];
      if (!c.getContext("2d")) pictures.push(await window.liftLines());
      for (const { data: d } of pictures)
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
    set: (change) => page.evaluate((change) => map.set(change), change),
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
    /**
     * Wait for the small shapes of the ground. Two workers prepare the map, and
     * a third one makes them and ends.
     */
    async shaped() {
      for (let i = 0; i < 400; i++) {
        if (workers > 2 && !page.workers().length) break;
        await page.waitForTimeout(50);
      }
      assert.ok(workers > 2 && !page.workers().length, "the shapes are made");
      await this.frames();
      await this.frames();
    },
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
const amber = "255,173,97,255",
  sand = "229,198,142,255";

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
      await ui.set({ weather: "Clear" });
      const overhead = pack.mountain.cameras.findIndex((c) => c.eye[0] === 0);
      await page.evaluate((i) => map.camera(i), Math.max(0, overhead));
      // On a small hill, lift lines cover the short runs of the overview.
      const view = pack.mountain.cameras[Math.max(0, overhead)],
        pixel = (view.width_m ?? 0) / Math.min(setup.width, setup.height),
        [open, shut] = [false, true].map((closed) =>
          pack.trails.filter(
            (x) =>
              pack.ops.closed(x, false) === closed &&
              x.length_m > Math.max(300, 80 * pixel),
          ),
        );
      for (const time of ["Night", "Midday"]) {
        await ui.set({ time });
        await frames();
        const seen = await trace();
        for (const [grade, color] of Object.entries(ink))
          if (open.some((x) => x.difficulty === grade))
            assert.ok(seen[color] > 3, `${grade} in ${time}`);
      }

      // Closed runs are an option, and look faded
      const total = (c) => Object.values(c).reduce((a, b) => a + b, 0);
      const before = total(await trace());
      if (pack.trails.some((x) => pack.ops.closed(x, false))) {
        await ui.toggle("All trail lines (incl. closed)");
        await frames();
        if (shut.length) assert.ok(total(await trace()) > before);
        assert.match(await legend(ui), /faded/i);
        await ui.toggle("All trail lines (incl. closed)");
      }

      // Backcountry, from the map and from Layers
      const hud = page.getByRole("button", {
        name: "Backcountry",
        exact: true,
      });
      assert.equal((await trace())[amber] ?? 0, 0);
      const routes = pack.offmap.filter((f) => f.kind !== "track");
      if (
        pack.mountain.backcountry?.available === false ||
        (!routes.length && !pack.navigation)
      )
        assert.ok(await hud.isHidden());
      else if (!routes.length) {
        // A map can have computed navigation without any mapped ski routes.
        await hud.click();
        assert.ok(await $("#terrain").isVisible());
        assert.ok(
          await page.getByRole("button", { name: "Hike zones" }).isVisible(),
        );
        assert.equal(
          await page.getByRole("button", { name: "Mapped routes" }).count(),
          0,
        );
        await hud.click();
        assert.ok(await $("#terrain").isHidden());
      } else {
        await hud.click();
        await frames();
        // Some hills only have routes that are beyond the edge of the overview,
        // or a few pixels long.
        const { target, width_m } = view,
          apart = ([x, z], [a, b]) => Math.hypot(x - a, z - b),
          near = (p) => apart(p, target) < width_m / 4,
          reaches = ({ path: [a, ...rest] }) =>
            near(a) && rest.some((p) => near(p) && apart(p, a) > 40 * pixel);
        if (routes.some((f) => f.path && reaches(f)))
          assert.ok((await trace())[amber] > 10);
        await click("Layers");
        const control = page.getByRole("switch", {
          name: "Backcountry routes",
        });
        assert.ok(await control.isChecked());
        await control.click();
        await frames();
        assert.equal((await trace())[amber] ?? 0, 0);
        // Nothing is left to show, unless the pack has computed layers as well.
        assert.equal(
          await hud.getAttribute("aria-pressed"),
          String(!!pack.navigation),
        );
        if (pack.navigation) await hud.click();
        await click("Layers");
      }

      // Weather can be hidden at any time of day
      await ui.set({ time: "Night", weather: "Snow" });
      const report = $("#conditions");
      await expandReport(ui);
      assert.match(await report.innerText(), /Snow/);
      assert.ok(await $("#snow").isVisible());
      await click("Hide weather");
      assert.match(await report.innerText(), /Weather off/);
      assert.ok(await $("#snow").isHidden());
      await click("Show weather");
      assert.ok(await $("#snow").isVisible());
      const lit = pack.trails.filter((x) => x.lit).length;
      assert.equal(
        /night skiing/i.test(await report.innerText()),
        lit > 0 || pack.mountain.nightSkiing.available === true,
      );
      await ui.shot(`${name} ${size} night`);
      await ui.set({ time: "Midday", weather: "Clear" });

      // Lift cards, hotkeys and motion
      await page.evaluate(() => map.camera(0));
      // Carpets and rope tows have no moving carriers. Visit a lift with
      // carriers when possible, even when the first lift is a beginner tow.
      const available = pack.lifts.filter((l) => !pack.ops.closed(l, false)),
        moving = available.find(
          (l) => l.archetype !== "carpet" && l.surface !== "rope",
        ),
        running = moving ?? available[0],
        lift = running ?? pack.lifts[0];
      // Find can list a station with the lift's name first.
      await page.evaluate((id) => map.select(id), lift.id);
      const card = $("#feature");
      assert.ok((await card.innerText()).includes(lift.name));
      // Only a source can say that a lift is open, or how long the wait is. The
      // notes below the status have words of their own.
      const known = pack.ops.known(false),
        status = (await card.locator("em").allInnerTexts()).join(" ");
      assert.equal(/\bopen\b/i.test(status), known && !!running);
      assert.equal(/closed/i.test(status), !running);
      assert.equal(
        /wait/i.test(await card.innerText()),
        pack.ops.wait(lift, false) != null,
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
        if (moving) {
          await page.emulateMedia({ reducedMotion: "no-preference" });
          const a = await ui.shot(`${name} ${size} lift`);
          let moved = 0;
          for (let i = 0; i < 10 && moved <= 20; i++) {
            await page.waitForTimeout(250);
            moved = changed(a, await ui.shot(`${name} ${size} lift`));
          }
          assert.ok(moved > 20, "lifts move");
          await page.emulateMedia({ reducedMotion: "reduce" });
        }
        // A slow renderer may still be drawing its last moving frame.
        let last = await ui.shot("resting"),
          still = false;
        for (let i = 0; i < 6 && !still; i++) {
          await page.waitForTimeout(250);
          const next = await ui.shot("resting");
          still = changed(last, next) === 0;
          last = next;
        }
        assert.ok(still, "lifts rest for visitors who prefer less motion");
      }
      await click("Dismiss");

      // Typing never drives the map
      await click("Find");
      await page.getByRole("searchbox").pressSequentially("wasdtbf");
      assert.equal(await page.getByRole("searchbox").inputValue(), "wasdtbf");
      await page.keyboard.press("Escape");

      // Lodges, where the map has any
      const [lodge] = pack.lodges;
      if (lodge) {
        await ui.find(lodge.name);
        const panel = $("#lodge");
        assert.ok(
          (await panel.innerText()).includes(lodge.title ?? lodge.name),
        );
        if (lodge.dining)
          assert.ok((await panel.innerText()).includes(lodge.dining));
        // Nobody reports how busy a lodge is, so the map does not guess.
        assert.doesNotMatch(
          await panel.innerText(),
          /busy|busiest|moderate|quiet|typical|activity/i,
        );
        await ui.shot(`${name} ${size} lodge`);

        // Notes
        const add = panel.getByRole("button", {
          name: "Add personal note",
        });
        await add.click();
        await page.locator("#editor [name=title]").fill("Test <b>note</b>");
        await page.locator("#editor [name=body]").fill("Quiet before ten.");
        await click("Save note");
        assert.ok((await panel.innerText()).includes("Test <b>note</b>"));
        assert.match(await panel.innerText(), /private · this device only/i);
        const stored = await page.evaluate(
          (id) => JSON.parse(localStorage[`open-ski-maps:${id}:notes`]),
          pack.mountain.id,
        );
        assert.equal(stored[0].targetId, lodge.id);
        assert.deepEqual(validNote(stored), []);
        await click("Delete");
        await click("Confirm delete");
        assert.ok(await panel.isVisible());
        assert.ok(!(await panel.innerText()).includes("Test <b>note</b>"));
        await page.keyboard.press("Escape");
        assert.ok(await panel.isHidden());
      }

      // Reviewed warnings
      const note = pack.notes.find((n) => n.targetType === "offmap");
      if (note && pack.mountain.backcountry?.available === false)
        assert.equal(
          await page.evaluate((id) => map.select(id), note.targetId),
          false,
        );
      else if (note) {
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
      const warning = $("#warnings");
      assert.ok(await warning.isVisible());
      assert.equal(
        /cliff/i.test(await warning.innerText()),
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
  await page.evaluate(() => {
    map.set({ layers: { lifts: false, places: false } });
    map.camera("Overview");
  });
  await ui.frames();
  const spots = await $("#map").evaluate(async (c) => {
    const { left, top } = c.getBoundingClientRect(),
      { data: d } = await window.trailLines(),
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

/** Hides the controls, labels and shade, which leaves the map and its lines. */
const mapOnly = (page) =>
  page.evaluate(() => {
    const style = document.createElement("style");
    style.textContent =
      "*, *::before { visibility: hidden !important } #map { visibility: visible !important }";
    document.querySelector("#host").firstElementChild.shadowRoot.append(style);
  });
/** The invented resort with one easy run along `path`, and a look at it. */
async function oneRun(t, path, [target, eye], { lift = [], setup } = {}) {
  const ui = await openPage(t, setup ?? { width: 1000, height: 700 });
  await ui.page.evaluate(
    async ([path, target, eye, lift]) => {
      const raw = resort();
      raw.trails.features = [{ ...raw.trails.features[1], lit: false, path }];
      delete raw.trails.features[0].grooming;
      raw.lifts.features = raw.lifts.features.filter((f) =>
        lift.includes(f.id),
      );
      Object.assign(raw.mountain.cameras[0], { target, eye });
      window.map = mountSkiMap(document.querySelector("#host"), raw);
      await map.ready;
      map.set({ time: "Midday", weather: "Clear" });
    },
    [path, target, eye, lift],
  );
  await mapOnly(ui.page);
  const shot = async (name, layers) => {
    await ui.set({ layers });
    for (let i = 0; i < 4; i++) await ui.frames();
    return ui.shot(name);
  };
  return { ...ui, shot };
}
const green = ({ data }, i) =>
  data[i] < 40 && Math.abs(data[i + 1] - 162) < 20 && data[i + 2] < 120;
/** Sunlit snow that is piled up at a lift looks much like the snow behind it. */
const touched = (a, b, i) =>
  [0, 1, 2].some((k) => Math.abs(a.data[i + k] - b.data[i + k]) > 2);
/** Whether a pixel is snow in the shade, which is a light blue at midday. */
const shaded = ({ data }, i) =>
  data[i + 2] > 170 && data[i + 2] - data[i] > 10 && data[i + 1] > 110;
const clearlyOther = (a, b, i) =>
  [0, 1, 2].some((k) => Math.abs(a.data[i + k] - b.data[i + k]) > 24);

for (const [what, layer, path, look, lift] of [
  [
    "a lift station",
    "lifts",
    [
      [-90, 1204],
      [90, 1204],
    ],
    [
      [0, 1200],
      [70, 60, 90],
    ],
    ["bubble"],
  ],
  [
    "a lift tower",
    "lifts",
    [
      [-160, 600],
      [160, 600],
    ],
    [
      [0, 600],
      [90, 60, 130],
    ],
    ["bubble"],
  ],
  [
    "a lodge",
    "places",
    [
      [800, 940],
      [1000, 940],
    ],
    [
      [900, 940],
      [60, 70, 120],
    ],
  ],
  [
    // Distant trees make way for lines, and buildings must not.
    "a lodge far away",
    "places",
    [
      [800, 925],
      [1000, 925],
    ],
    [
      [900, 940],
      [250, 700, 1300],
    ],
  ],
])
  test(`${what} covers the trail line that passes behind it`, async (t) => {
    const ui = await oneRun(t, path, look, { lift }),
      show = (trails, on) =>
        ui.shot(`${layer} ${what} ${trails} ${on}`, {
          trails,
          lifts: false,
          places: false,
          trees: false,
          [layer]: on,
        });
    const [line, thing, both, bare] = [
      await show(true, false),
      await show(false, true),
      await show(true, true),
      await show(false, false),
    ];
    let crossing = 0,
      over = 0,
      free = 0,
      kept = 0;
    for (let i = 0; i < line.data.length; i += 4) {
      if (!green(line, i)) continue;
      // Shade on the snow hides nothing.
      if (clearlyOther(thing, bare, i) && !shaded(thing, i)) {
        crossing++;
        if (green(both, i) && !green(thing, i)) over++;
      } else if (!touched(thing, bare, i)) {
        free++;
        if (green(both, i)) kept++;
      }
    }
    assert.ok(crossing > 30, `the line passes behind it: ${crossing} pixels`);
    // Corners and eaves share some pixels with the snow beside them.
    assert.ok(over < 3 + crossing * 0.05, `${over} of ${crossing} are on top`);
    // Riders and waiting skiers may stand on the rest.
    assert.ok(free > 100 && kept > free * 0.85, `${kept} of ${free} stay`);
    assert.deepEqual(ui.errors, []);
  });

test("trees in front of a run cover its line, and most of it still shows", async (t) => {
  const ui = await oneRun(
      t,
      [
        [-700, 700],
        [700, 700],
      ],
      [
        [0, 700],
        [0, 260, 620],
      ],
    ),
    look = (trees) => ui.shot("trees " + trees, { trees, places: false });
  const open = await look(false),
    wooded = await look(true);
  let line = 0,
    dark = 0;
  for (let i = 0; i < open.data.length; i += 4) {
    if (!green(open, i)) continue;
    line++;
    if (!green(wooded, i)) dark++;
  }
  assert.ok(line > 1000, line + " pixels without trees");
  assert.ok(dark > line * 0.05, `trees cover ${dark} of ${line} pixels`);
  assert.ok(dark < line * 0.5, `trees cover ${dark} of ${line} pixels`);
  assert.deepEqual(ui.errors, []);
});

test("trees make way for the line of a run that is far away", async (t) => {
  const path = [
      [-700, 700],
      [700, 700],
    ],
    ui = await oneRun(t, path, [
      [0, 700],
      [0, 1100, 2100],
    ]),
    look = (trees) => ui.shot("far trees " + trees, { trees, places: false });
  const open = await look(false),
    wooded = await look(true);
  let line = 0,
    kept = 0;
  for (let i = 0; i < open.data.length; i += 4)
    if (green(open, i)) {
      line++;
      if (green(wooded, i)) kept++;
    }
  assert.ok(line > 500, line + " pixels without trees");
  assert.ok(kept > line * 0.97, `${kept} of ${line} pixels stay`);
  assert.deepEqual(ui.errors, []);
});

test("the 3D map marks glades with trees, shades areas and dots the way up", async (t) => {
  const ui = await openPage(t, { width: 1000, height: 700 }),
    raw = computed();
  raw.mountain.cameras = [{ name: "Above", target: [0, 0], eye: [0, 5200, 1] }];
  raw.operations.today.closedTrails = [];
  raw.trails.features = [
    raw.trails.features.find((f) => f.glade),
    {
      id: "bowl",
      name: "Bowl",
      difficulty: "intermediate",
      area: true,
      path: [
        [300, 300],
        [1000, 300],
        [1000, 1000],
        [300, 1000],
        [300, 300],
      ],
    },
  ];
  await ui.mount(raw);
  const count = async (layers) => {
    await ui.set({ layers: { lifts: false, places: false, ...layers } });
    await ui.frames();
    return ui.page.evaluate(async () => {
      const { data } = await window.trailLines(),
        found = { tree: 0, shade: 0, purple: 0 };
      for (let i = 0; i < data.length; i += 4) {
        const [r, g, b, a] = data.subarray(i, i + 4);
        const near = (x, y, z) =>
          Math.abs(r - x) + Math.abs(g - y) + Math.abs(b - z) < 24;
        if (a > 230 && near(23, 115, 76)) found.tree++;
        // The ground stays visible under the shade.
        if (a > 20 && a < 80 && near(0, 101, 230)) found.shade++;
        if (a > 230 && near(220, 174, 255)) found.purple++;
      }
      return found;
    });
  };
  const trails = await count({});
  assert.ok(trails.tree > 30, trails.tree + " pixels of trees");
  assert.ok(trails.shade > 2000, trails.shade + " pixels of shade");
  assert.equal(trails.purple, 0);
  const routes = await count({ trails: false, backcountry: true });
  assert.deepEqual([routes.tree, routes.shade], [0, 0]);
  assert.ok(routes.purple > 100, routes.purple + " pixels of ski lines");
  assert.deepEqual(ui.errors, []);
});

test("riders ski on top of the line of their run", async (t) => {
  const ui = await oneRun(
    t,
    [
      [0, 100],
      [0, 1300],
    ],
    [
      [0, 560],
      [70, 110, 210],
    ],
  );
  const picture = await ui.shot("riders", {
      trees: false,
      places: false,
      lifts: false,
    }),
    lines = await ui.page.evaluate(async () => {
      const { data } = await window.trailLines();
      return Array.from(data);
    });
  let painted = 0,
    skied = 0;
  for (let i = 0; i < lines.length; i += 4) {
    if (lines[i + 3] < 255) continue;
    painted++;
    // Whoever stands on the line hides the color that was painted there.
    if (
      [0, 1, 2].some((k) => Math.abs(lines[i + k] - picture.data[i + k]) > 24)
    )
      skied++;
  }
  assert.ok(painted > 500, painted + " pixels of line");
  assert.ok(skied > 15, skied + " pixels have a rider on them");
  assert.ok(skied < painted * 0.4, "the rest of the line shows");
  assert.deepEqual(ui.errors, []);
});

test("a ridge hides the part of a line behind it", async (t) => {
  // The hill rises 430 m between the eye and the far half, which turns aside.
  const near = [
      [0, 900],
      [0, 60],
    ],
    beyond = [
      [0, -200],
      [500, -900],
    ],
    low = [
      [0, 500],
      [0, 120, 900],
    ],
    above = [
      [0, 0],
      [0, 4200, 10],
    ];
  const painted = async (path, look) => {
    const ui = await oneRun(t, path, look);
    await ui.shot("ridge " + path.length + look[1][1], {
      trees: false,
      lifts: false,
      places: false,
    });
    const pixels = await ui.page.evaluate(async () => {
      const { data } = await window.trailLines();
      let n = 0;
      for (let i = 3; i < data.length; i += 4) n += data[i] > 200;
      return n;
    });
    assert.deepEqual(ui.errors, []);
    return pixels;
  };
  const half = await painted(near, low),
    whole = await painted([...near, ...beyond], low);
  assert.ok(half > 800, half + " pixels on the near side");
  assert.ok(
    Math.abs(whole - half) < half * 0.05,
    `${whole} and ${half} pixels`,
  );
  // From above, the far half is as plain to see.
  const [a, b] = [
    await painted(near, above),
    await painted([...near, ...beyond], above),
  ];
  assert.ok(b > a * 1.8, `${b} and ${a} pixels from above`);
});

/** The colors of the status lines of lifts, and of the bars on closed stations. */
const liftInk = {
  open: [[82, 255, 206]],
  closed: [
    [186, 192, 206],
    [255, 194, 173],
  ],
  chosen: [[255, 210, 119]],
};
/**
 * Looks at the status lines of lifts on the 3D map. `seen` has the pixels [x, y]
 * in each color, as the page counts them, and `cables` the corners of the haul
 * ropes there.
 */
const liftLines = (page) =>
  page.evaluate(async (inks) => {
    const { width, data, cables } = await window.liftLines(),
      ratio = width / document.querySelector("#host").clientWidth,
      seen = Object.fromEntries(Object.keys(inks).map((k) => [k, []]));
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 160) continue;
      for (const [name, colors] of Object.entries(inks))
        if (
          colors.some((c) => c.every((v, k) => Math.abs(v - data[i + k]) < 14))
        )
          seen[name].push([
            ((i / 4) % width) / ratio,
            Math.floor(i / 4 / width) / ratio,
          ]);
    }
    return { seen, cables: cables.map((p) => p.map((v) => v / ratio)) };
  }, liftInk);
/** A report with these lifts open and all others closed. */
const openLifts = (page, ids) =>
  page.evaluate(async (ids) => {
    const { lifts } = await map.ready;
    map.operations({
      fetchedAt: new Date().toISOString(),
      source: "Testberg",
      today: {
        lifts: Object.fromEntries(
          lifts.map(({ id }) => [id, { open: ids.includes(id) }]),
        ),
        closedTrails: [],
        unreportedTrails: [],
      },
    });
  }, ids);

/** Killington from the southeast, with Skye Peak before the lifts of its far side. */
async function behindSkyePeak(t, setup) {
  const ui = await openPage(t, setup),
    { page } = ui,
    source = "/mountains/killington/pack/";
  const views = [
    { eye: [900, 300, 2200], name: "From behind" },
    { eye: [-250, 2400, -2600], name: "From the front" },
  ].map((view) => ({
    ...view,
    target: [820, 260],
    elevation_m: 1100,
    readout: [0, 0],
    narrow: { scale: 1 },
  }));
  await page.route("**" + source + "mountain.json", async (route) => {
    const response = await route.fetch(),
      mountain = await response.json();
    await route.fulfill({
      response,
      json: { ...mountain, cameras: [...mountain.cameras, ...views] },
    });
  });
  await ui.mount(source);
  await ui.set({ time: "Midday", weather: "Clear" });
  return {
    ...ui,
    async from(name) {
      await page.evaluate((name) => map.camera(name), name);
      await ui.frames();
      return (await liftLines(page)).seen;
    },
  };
}
const SNOWSHED_DOUBLE = "203680469",
  SUPERSTAR = "203680474",
  SKYE_PEAK = "32959913";
for (const size of ["desktop", "phone"])
  test(`Skye Peak hides the lifts on its far side on ${size}`, async (t) => {
    const ui = await behindSkyePeak(t, sizes[size]),
      { page } = ui;
    await openLifts(page, [SNOWSHED_DOUBLE]);
    assert.equal(
      (await ui.from("From behind")).open.length,
      0,
      "a lift at the foot of the far side",
    );
    await ui.shot(`far lift behind Skye Peak ${size}`);
    const front = (await ui.from("From the front")).open.length;
    assert.ok(front > 30, front + " pixels from the side of the lift");

    // This one climbs the far side up to the peak, where only its end shows.
    await openLifts(page, [SUPERSTAR]);
    const whole = (await ui.from("From the front")).open.length,
      end = (await ui.from("From behind")).open.length;
    assert.ok(whole > 100, whole + " pixels from the side of the lift");
    assert.ok(end < whole * 0.2, `${end} of ${whole} pixels behind the peak`);

    // The lift on the near side is in plain view at the same time.
    await openLifts(page, [SUPERSTAR, SKYE_PEAK]);
    const near = (await ui.from("From behind")).open.length;
    assert.ok(near > end + 100, near + " pixels on the near side");
    assert.deepEqual(ui.errors, []);
  });

test("a crest right before a lift hides its stations too, with their light", async (t) => {
  const painted = async (high) => {
    const ui = await openPage(t, { width: 1000, height: 700 });
    await ui.page.evaluate(async (high) => {
      // A wall of snow that runs beside the whole lift, 25 m from its cable.
      const raw = resort(
        {},
        { ground: (x) => 500 + high * Math.exp(-((x / 15) ** 2)) },
      );
      raw.lifts.features = raw.lifts.features
        .filter((f) => f.id === "bubble")
        .map((f) => ({
          ...f,
          path: [
            [-25, -500],
            [-25, 500],
          ],
        }));
      Object.assign(raw.mountain.cameras[0], {
        target: [0, 0],
        eye: [2600, 350, 0],
      });
      window.map = mountSkiMap(document.querySelector("#host"), raw);
      await map.ready;
      map.set({ weather: "Clear", layers: { trees: false } });
    }, high);
    await openLifts(ui.page, ["bubble"]);
    await ui.frames();
    const pixels = await ui.page.evaluate(async () => {
      const { data } = await window.liftLines();
      let n = 0;
      for (let i = 3; i < data.length; i += 4) n += data[i] > 0;
      return n;
    });
    await ui.shot("crest " + high);
    assert.deepEqual(ui.errors, []);
    return pixels;
  };
  const open = await painted(0);
  assert.ok(open > 1000, open + " pixels without the crest");
  assert.equal(await painted(80), 0);
});

/** One lift of the invented resort, from the side and far enough for its line. */
const LIFT_VIEW = [
  [0, 620],
  [2300, 1100, 700],
];
const oneLift = async (t, setup) => {
  const ui = await oneRun(
    t,
    [
      [-900, -900],
      [-950, -950],
    ],
    LIFT_VIEW,
    { lift: ["bubble"], setup },
  );
  await ui.shot("lift line", { trees: false, places: false, trails: false });
  return ui;
};
/** How far a pixel is from the closest haul rope. */
const fromCables = (cables) => {
  // Follow the edges the renderer draws, including bends shared by two spans.
  const pieces = [];
  for (let i = 0; i < cables.length; i += 3) {
    const [a, b, c] = cables.slice(i, i + 3);
    pieces.push([a, b], [b, c], [c, a]);
  }
  return ([x, y]) =>
    Math.min(
      ...pieces.map(([[a, b], [c, d]]) => {
        const [u, v] = [c - a, d - b],
          s = ((x - a) * u + (y - b) * v) / (u * u + v * v || 1),
          k = Math.max(0, Math.min(1, s));
        return Math.hypot(x - a - u * k, y - b - v * k);
      }),
    );
};
for (const [size, setup] of [
  ["desktop", { width: 1000, height: 700 }],
  ["phone", { ...sizes.phone, dpr: 3 }],
])
  test(`the line of a lift lies on its cables, open, closed or chosen, on ${size}`, async (t) => {
    const ui = await oneLift(t, setup),
      { page } = ui;
    const middle = async () => {
      const { open } = (await liftLines(page)).seen;
      return open[Math.floor(open.length / 2)];
    };
    const check = async (state) => {
      await ui.frames();
      const { seen, cables } = await liftLines(page),
        pixels = seen[state];
      await ui.shot(`lift line ${state} ${size}`);
      for (const other of Object.keys(liftInk))
        // The end of a line can have a pixel or two that look like another.
        if (other !== state)
          assert.ok(seen[other].length < 5, `${other} while ${state}`);
      assert.ok(pixels.length > 60, `${pixels.length} pixels when ${state}`);
      const off = fromCables(cables),
        worst = Math.max(...pixels.map(off));
      // Two ropes run beside each other, and the ends have round marks.
      assert.ok(worst < 9, `${worst.toFixed(1)} px from the cables`);
      // It runs along the whole lift, and dashes leave only small gaps.
      const shown = cables.filter(
        ([x, y]) => x > 0 && y > 0 && x < setup.width && y < setup.height,
      );
      let gap = 0;
      for (const [x, y] of shown)
        gap = Math.max(
          gap,
          Math.min(...pixels.map(([a, b]) => Math.hypot(x - a, y - b))),
        );
      assert.ok(shown.length > 20 && gap < 16, `a gap of ${gap.toFixed(1)} px`);
      return pixels.length;
    };
    await openLifts(page, ["bubble"]);
    const solid = await check("open");
    await openLifts(page, []);
    const dashed = await check("closed");
    assert.ok(dashed < solid * 0.85, `${dashed} of ${solid} pixels in dashes`);
    await openLifts(page, ["bubble"]);
    // The middle of the lift is in the middle of the view.
    await page.mouse.move(...(await middle()));
    await check("chosen");
    assert.deepEqual(ui.errors, []);
  });

test("the line of a lift fades on the way in and leaves the models alone", async (t) => {
  const ui = await openPage(t, { width: 1000, height: 700 }),
    far = [4200, 3000, 2100, 1500, 1100, 800, 500];
  await ui.page.evaluate(async (far) => {
    const raw = resort();
    raw.lifts.features = raw.lifts.features.filter((f) => f.id === "bubble");
    raw.mountain.cameras = far.map((d) => ({
      name: "At " + d,
      target: [0, 620],
      eye: [0.9 * d, 0.436 * d, 0],
    }));
    window.map = mountSkiMap(document.querySelector("#host"), raw);
    await map.ready;
    map.set({ weather: "Clear", layers: { trees: false } });
  }, far);
  await openLifts(ui.page, ["bubble"]);
  const strongest = [];
  for (const i of far.keys()) {
    await ui.page.evaluate((i) => map.camera(i), i);
    await ui.frames();
    strongest.push(
      await ui.page.evaluate(async () => {
        const { data } = await window.liftLines();
        let most = 0;
        for (let i = 3; i < data.length; i += 4) most = Math.max(most, data[i]);
        return most;
      }),
    );
  }
  assert.equal(strongest[0], 255);
  assert.ok(strongest.at(-1) < 12, "the models are clear: " + strongest.join());
  for (let i = 1; i < strongest.length; i++)
    assert.ok(strongest[i] <= strongest[i - 1], strongest.join());
  assert.ok(
    strongest.some((v) => v > 10 && v < 200),
    "it fades: " + strongest.join(),
  );
  assert.deepEqual(ui.errors, []);
});

/**
 * A real mountain with a look at its lifts from close by. `look` turns the camera
 * to a place of the 3D map, from some meters beside it. `drawn` finds the pixel
 * closest to a place that shows a model with a name like `kind`.
 */
async function closeLifts(t, slug, setup = sizes.desktop) {
  const ui = await openPage(t, setup),
    { page, $ } = ui,
    pack = load(slug),
    { paths } = createLifts(new T.Scene(), pack.lifts, pack.height);
  await ui.mount(`/mountains/${slug}/pack/`);
  await ui.set({ time: "Midday", weather: "Clear" });
  return {
    ...ui,
    pack,
    path: (id) => paths.find(({ lift }) => lift.id === id),
    async look({ x, y, z }, eye) {
      await page.evaluate(
        async (view) => {
          const { mountain } = await map.ready;
          Object.assign(mountain.cameras[0], view);
          map.camera(0);
        },
        {
          target: [x, z],
          elevation_m: y / EXAGGERATION + pack.datum,
          eye,
          narrow: { scale: 1 },
        },
      );
      // Ramps of snow come in idle time, and hide what lies behind them.
      await page.evaluate(
        () =>
          new Promise((r) => requestIdleCallback(() => requestIdleCallback(r))),
      );
      await ui.frames();
    },
    /** Where a place is on the page. */
    async project(place) {
      const { camera, width, height } = await page.evaluate(async () => {
          const { camera } = await window.liftParts("^terminal-");
          return { camera, width: innerWidth, height: innerHeight };
        }),
        at = new T.Vector3(...place);
      for (const matrix of camera)
        at.applyMatrix4(new T.Matrix4().fromArray(matrix));
      return [((1 + at.x) / 2) * width, ((1 - at.y) / 2) * height];
    },
    async drawn(kind, place) {
      const spot = await page.evaluate(
        async ([kind, place]) => {
          const host = document.querySelector("#host"),
            root = host.firstElementChild.shadowRoot,
            { width, height, data, camera } = await window.liftParts(kind),
            ratio = width / host.clientWidth,
            at = new THREE.Vector3(...place);
          for (const matrix of camera)
            at.applyMatrix4(new THREE.Matrix4().fromArray(matrix));
          const x = ((1 + at.x) / 2) * width,
            y = ((1 - at.y) / 2) * height;
          return Array.from({ length: width * height }, (_, i) => i)
            .filter((i) => data[i * 4 + 3] > 250)
            .map((i) => [(i % width) + 0.5, Math.floor(i / width) + 0.5])
            .map(([u, v]) => [Math.hypot(u - x, v - y), u / ratio, v / ratio])
            .filter(([off]) => off < 30 * ratio)
            .sort(([a], [b]) => a - b)
            .map(([, u, v]) => [u, v])
            .find(([u, v]) => root.elementFromPoint(u, v)?.id === "map");
        },
        [kind, place],
      );
      assert.ok(spot, `${kind} shows near ${place.map(Math.round)}`);
      return spot;
    },
    /** What a pointer over a place names. */
    async hover([x, y]) {
      await page.mouse.move(x, y);
      await ui.frames();
      const name = (await $("#feature h3").allInnerTexts()).join();
      await page.mouse.move(5, 5);
      await ui.frames();
      return name;
    },
    /** What a click or a tap on a place opens. It closes the card again. */
    async press([x, y]) {
      // Two of them in a short time turn the map.
      await page.waitForTimeout(400);
      if (setup.touch) await page.touchscreen.tap(x, y);
      else await page.mouse.click(x, y);
      const name = (await $("#feature.locked h3").allInnerTexts()).join();
      if (name) await page.getByRole("button", { name: "Dismiss" }).click();
      if (!setup.touch) await page.mouse.move(5, 5);
      await ui.frames();
      return name;
    },
  };
}
/** From `a`: meters along the way to `b`, up, and to the right of it. */
const beside = (a, b, along, up, aside) => {
  const far = Math.hypot(b.x - a.x, b.z - a.z),
    [u, v] = [(b.x - a.x) / far, (b.z - a.z) / far];
  return [a.x + u * along - v * aside, a.y + up, a.z + v * along + u * aside];
};
/** The offset of an eye that is `along`, `up` and `aside` of `a`. */
const offset = (a, b, ...way) =>
  beside(a, b, ...way).map((v, i) => v - [a.x, a.y, a.z][i]);
/** Places on an end of a lift, as the model that shows there and where. */
const stationParts = (at, side) => ({
  roof: ["^terminal-", at(0, 14, 0)],
  wall: ["^terminal-", at(8, 5, 19)],
  leg: ["^terminal-", at(8, -14, 0)],
  deck: ["^terminal (base|top)", at(-12, -12, 8 * side)],
});
for (const [slug, id, name] of [
  ["killington", "203680474", "Superstar Express Six"],
  // The names of a village and of a restaurant stand right at these two.
  ["killington", "32959270", "Sunrise Village Triple"],
  ["snowbird", "10125080", "Aerial Tram"],
])
  test(`up close, every part of ${name} opens its card`, async (t) => {
    const ui = await closeLifts(t, slug),
      { points, stations } = ui.path(id);
    const check = async (what, kind, place) => {
      const spot = await ui.drawn(kind, place);
      assert.equal(await ui.hover(spot), name, `hover on ${what} at ${spot}`);
      assert.equal(await ui.press(spot), name, `click on ${what} at ${spot}`);
      return spot;
    };
    // People get on and off on the right of a lift, as it goes up.
    for (const [end, ordered, side] of [
      ["bottom", points, 1],
      ["top", [...points].reverse(), -1],
    ]) {
      const [a] = ordered,
        b = ordered.find((p) => p.distanceTo(a) > 60);
      await ui.look(a, offset(a, b, -80, 75, 120));
      await ui.shot(`${name} ${end}`);
      const parts = stationParts((...way) => beside(a, b, ...way), side);
      if (name.endsWith("Tram")) delete parts.deck;
      for (const [part, [kind, place]] of Object.entries(parts))
        await check(`the ${part} of the ${end} station`, kind, place);
    }
    const k = stations.findIndex(
        (p, i) => i && p.distanceTo(stations[i + 1]) > 55,
      ),
      [tower, next] = stations.slice(k),
      ground = ui.pack.height(tower.x, tower.z) - tower.y;
    await ui.look(tower, offset(tower, next, -50, 55, 110));
    await ui.shot(`${name} tower`);
    await check("the mast", "^tower", beside(tower, next, 0, ground / 2, 0));
    for (const side of [-9, 9])
      await check("the crossarm", "^tower", beside(tower, next, 0, 1, side));
    const i = points.findIndex(
        (p, i) => i > points.indexOf(tower) && p.distanceTo(tower) > 20,
      ),
      middle = points[i].clone().lerp(points[i + 1], 0.5),
      lanes = [];
    for (const side of [-10.8, 10.8])
      lanes.push(
        await check("a cable", "^Haul ropes", beside(middle, next, 0, 0, side)),
      );
    const [[x, y], [u, v]] = lanes;
    assert.ok(Math.hypot(x - u, y - v) > 40, "the cables are far apart");
    assert.deepEqual(ui.errors, []);
  });

test("a finger finds the station, the tower and the cables of a lift up close", async (t) => {
  const ui = await closeLifts(t, "killington", sizes.phone),
    { points, stations } = ui.path("203680474"),
    [a] = points,
    b = points.find((p) => p.distanceTo(a) > 60);
  const { roof, deck } = stationParts((...way) => beside(a, b, ...way), 1);
  const press = async (spots) => {
    for (const [kind, place] of spots)
      assert.equal(
        await ui.press(await ui.drawn(kind, place)),
        "Superstar Express Six",
        kind,
      );
  };
  await ui.look(a, offset(a, b, -110, 90, 150));
  await ui.shot("station under a finger");
  await press([roof, deck]);
  const [, tower, next] = stations;
  await ui.look(tower, offset(tower, next, -80, 60, 150));
  await ui.shot("tower under a finger");
  await press([
    ["^tower", beside(tower, next, 0, 1, 9)],
    ["^Haul ropes", beside(tower, next, 15, 0, 10.8)],
  ]);
  assert.deepEqual(ui.errors, []);
});

test("the name of a place still answers on the snow beside a station", async (t) => {
  const ui = await closeLifts(t, "killington"),
    { points } = ui.path("32959270"),
    [a] = points,
    b = points.find((p) => p.distanceTo(a) > 60);
  await ui.set({ layers: { trails: false } });
  await ui.look({ ...a, y: a.y - 30 }, offset(a, b, 80, 105, -120));
  // On the ground to the left of the station, where it has no deck.
  const [x, , z] = beside(a, b, 5, 0, -24),
    spot = await ui.project([x, ui.pack.height(x, z), z]);
  assert.equal(await ui.hover(spot), "Sunrise Village");
  assert.equal(await ui.press(spot), "Sunrise Village");
  assert.deepEqual(ui.errors, []);
});

test("a run beside a lift answers as if there were no lift", async (t) => {
  const ui = await closeLifts(t, "killington"),
    { page } = ui,
    [a] = ui.path("203680474").points;
  await ui.set({ layers: { places: false } });
  let near = 0;
  for (const eye of [
    [-120, 260, -160],
    [-700, 900, -900],
    [-2100, 2000, -2300],
  ]) {
    await ui.look(a, eye);
    const [close, clear] = await page.evaluate(async () => {
      const root = document.querySelector("#host").firstElementChild.shadowRoot,
        { width, height, data } = await window.trailLines(),
        // Every model of the lifts, without people, and their status lines.
        above = [
          await window.liftParts("^(?!Corral|Passenger|Status|Lift)."),
          await window.liftLines(),
        ];
      /** Whether a lift shows within some pixels. */
      const lift = (x, y, within) => {
        for (let v = y - within; v <= y + within; v++)
          for (let u = x - within; u <= x + within; u++)
            if (above.some(({ data }) => data[4 * (v * width + u) + 3]))
              return true;
        return false;
      };
      // In the middle of a line, right beside a lift and away from them.
      const close = [],
        clear = [],
        line = (x, y) => data[4 * (y * width + x) + 3] > 250;
      for (let y = 100; y < height - 150; y++)
        for (let x = 100; x < width - 100; x++)
          if (
            [-1, 0, 1].every((k) => line(x + k, y) && line(x, y + k)) &&
            !lift(x, y, 4) &&
            root.elementFromPoint(x, y)?.id === "map"
          )
            (lift(x, y, 8) ? close : clear).push([x, y]);
      return [close, clear].map((list) =>
        list.filter((_, i) => i % Math.ceil(list.length / 6) === 0),
      );
    });
    const spots = [...close, ...clear];
    near += close.length;
    assert.ok(spots.length > 4, spots.length + " places on runs from " + eye);
    const names = async (lifts) => {
      await ui.set({ layers: { lifts } });
      await ui.frames();
      const out = [];
      for (const spot of spots) out.push(await ui.hover(spot));
      return out;
    };
    const alone = await names(false);
    assert.ok(alone.filter(Boolean).length > 4, alone.join());
    assert.deepEqual(await names(true), alone);
  }
  assert.ok(near > 4, near + " places right beside a lift");
  assert.deepEqual(ui.errors, []);
});

test("pointing at a mountain does not find the lift behind it", async (t) => {
  const ui = await behindSkyePeak(t, sizes.desktop),
    { page, $ } = ui;
  await ui.set({ layers: { trails: false, places: false } });
  /** Names of the lifts under a pointer on places of the map. */
  const named = async (spots) => {
    const names = new Set();
    for (const [x, y] of spots) {
      await page.mouse.move(x, y);
      await ui.frames();
      names.add((await $("#feature h3").allInnerTexts()).join());
    }
    return [...names].filter(Boolean);
  };
  await openLifts(page, [SKYE_PEAK]);
  const { open } = await ui.from("From behind"),
    spots = (list) =>
      [0.2, 0.35, 0.5, 0.65, 0.8].map((k) => list[Math.floor(list.length * k)]);
  assert.ok((await named(spots(open))).includes("Skye Peak Express Quad"));
  await page.mouse.move(5, 5);

  // Where a camera sees the cable of the other lift, 25 m over the ground.
  const pack = load("killington"),
    { width, height } = sizes.desktop,
    cam = new T.PerspectiveCamera(36, width / height, 4, 34000),
    focus = new T.Vector3(820, (1100 - pack.datum) * EXAGGERATION, 260);
  const cable = (...eye) => {
    cam.position.set(...eye).add(focus);
    cam.lookAt(focus);
    cam.updateMatrixWorld();
    return pack.find(SNOWSHED_DOUBLE).path.map(([x, z]) => {
      const p = new T.Vector3(x, pack.height(x, z) + 25, z).project(cam);
      return [((1 + p.x) / 2) * width, ((1 - p.y) / 2) * height];
    });
  };
  const hidden = cable(900, 300, 2200);
  assert.ok(
    hidden.every(([x, y]) => x > 0 && y > 0 && x < width && y < height),
    "the hidden lift is within the picture",
  );
  assert.ok(!(await named(hidden)).includes("Snowshed Double"));
  // With nothing in front of it, the same lift answers.
  await ui.from("From the front");
  assert.ok(
    (await named(cable(-250, 2400, -2600))).includes("Snowshed Double"),
  );
  assert.deepEqual(ui.errors, []);
});

test("the 3D map has nothing on the canvas over it, and the flat map still draws there", async (t) => {
  const drawn = async (options, id) => {
    const ui = await openPage(t, { ...sizes.phone, dpr: 3 });
    await ui.mount(null, options);
    const canvas = ui.$("#trace");
    const seen = [];
    for (const change of [
      () => map.camera(0),
      () => map.select("cabin"),
      () => map.set({ previous: true }),
      () => map.set({ layers: { closed: true, backcountry: true } }),
    ]) {
      await ui.page.evaluate(change);
      await ui.frames();
      seen.push(await canvas.isVisible());
    }
    // A hidden canvas would still hold a picture of the whole screen.
    const { width, height } = sizes.phone,
      pixels = await canvas.evaluate((c) => c.width * c.height);
    assert.equal(pixels > width * height, seen[0], id);
    assert.deepEqual(ui.errors, [], id);
    return seen;
  };
  assert.deepEqual(await drawn({}, "3D"), Array(4).fill(false));
  assert.deepEqual(await drawn({ renderer: "2d" }, "2D"), Array(4).fill(true));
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
  const { width, height } = await ui.$("#map").boundingBox();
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
  await ui.page.evaluate(async () => {
    window.map = mountSkiMap(
      document.querySelector("#host"),
      resort({ operations: undefined }),
    );
    await map.ready;
    map.select("bubble");
  });
  assert.doesNotMatch(await card.innerText(), /open|closed|status|wait/i);
  const use = (change) =>
    ui.page.evaluate(
      (change) =>
        map.operations({
          illustrative: false,
          fetchedAt: new Date().toISOString(),
          reportedOn: new Date().toISOString().slice(0, 10),
          source: "<b>Testberg</b> report",
          sourceUrl: "https://example.com/report",
          today: {
            lifts: { bubble: { open: false }, bar: { open: true } },
            closedTrails: ["t2"],
            unreportedTrails: ["t1", "t3", "t4"],
            groomedTrails: ["t2"],
            resortNotes: ["<img src=x> Dress <b>warm</b>"],
          },
          snow: { baseDepth_cm: 61, baseMax_cm: 102, snowfall24h_cm: 8 },
          ...change,
        }),
      change,
    );
  assert.equal(await use(), true);
  // The open card changes in place.
  assert.match(await card.innerText(), /closed/i);
  const report = await panel.innerText();
  assert.match(report, /<b>Testberg<\/b> report/i);
  assert.match(report, /report of \w+ \d+ · checked .*\d:\d\d/i);
  assert.match(report, /1\s*\/\s*2\s*lifts open/i);
  assert.match(report, /not reported.*3 trails.*5 lifts/i);
  assert.match(report, /snow base\s*24–40″/i);
  assert.match(report, /<img src=x> Dress <b>warm<\/b>/);
  assert.equal(
    await panel.locator("a").getAttribute("href"),
    "https://example.com/report",
  );
  for (const id of ["tram", "t1"]) {
    await ui.page.evaluate((id) => map.select(id), id);
    assert.match(await card.innerText(), /status not reported/i);
  }
  await ui.set({ previous: true });
  assert.match(
    await panel.innerText(),
    /no lift or trail status for this day/i,
  );
  assert.doesNotMatch(await panel.innerText(), /checked|24–40/i);
  await ui.set({ previous: false });
  // Old status ends, and nothing takes its place.
  assert.equal(await use({ fetchedAt: "2020-01-01T12:00:00Z" }), false);
  assert.doesNotMatch(await panel.innerText(), /open|testberg/i);
  assert.deepEqual(ui.errors, []);
});

/**
 * Mounts the invented resort with two real days of weather up to now. The base
 * is 10 °F at midnight and a degree warmer every hour. Without an argument, the
 * pack has no status, as every real one.
 */
const mountHistory = async (ui, change = {}, options = {}) => {
  // In winter, so that 7:30 PM is dark. Yesterday is December 26.
  await ui.page.clock.setFixedTime("2026-12-27T15:20:00Z");
  await ui.page.evaluate(
    async ([change, options]) => {
      const HOUR = 3600000,
        pack = resort({ operations: undefined, ...change }),
        { timezone } = pack.mountain;
      const local = (ms, how) =>
        new Intl.DateTimeFormat("sv-SE", { timeZone: timezone, ...how }).format(
          ms,
        );
      const hour = (ms) => +local(ms, { hour: "2-digit" });
      const now = Math.floor(Date.now() / HOUR) * HOUR,
        times = Array.from({ length: 64 }, (_, i) => now - (63 - i) * HOUR);
      const row = (ms) => [10 + hour(ms), 9, 0, 100, 3, 21, 1];
      const yesterday = times.findLast(
        (ms) => local(ms) < local(now) && hour(ms) === 12,
      );
      window.yesterday = { noon: yesterday, date: local(yesterday), HOUR };
      const { today, previous } = pack.weather;
      pack.weather = {
        today: { ...today, time: new Date(now).toISOString() },
        previous: { ...previous, time: new Date(yesterday).toISOString() },
        history: times.map((ms) => ({
          time: new Date(ms).toISOString(),
          summit: row(ms).with(0, hour(ms)),
          base: row(ms),
        })),
      };
      window.asked = [];
      if (options.ask) options.onInterest = (m) => asked.push(m.slug);
      window.map = mountSkiMap(document.querySelector("#host"), pack, options);
      await map.ready;
    },
    [change, options],
  );
};
const baseTemp = async (ui) =>
  +/base\s+(-?\d+)°/i.exec(await ui.$("#conditions").innerText())[1];

for (const size of ["desktop", "phone"])
  test(`a mountain without a report is a plain map that takes requests on ${size}`, async (t) => {
    const ui = await openPage(t, sizes[size]),
      panel = ui.$("#conditions"),
      ask = ui.page.getByRole("button", { name: /vote to prioritize/i });
    await mountHistory(ui, {}, { ask: true });
    // Until the host has looked for a report, nobody knows.
    assert.equal(await ask.isVisible(), false);
    assert.equal(
      await ui.page.evaluate(() => map.operations(undefined)),
      false,
    );
    await expandReport(ui);
    assert.match(await panel.innerText(), /out of reach/i);
    assert.equal(await ask.isVisible(), false);
    assert.equal(await ui.page.evaluate(() => map.operations(null)), false);
    // The keyboard keeps its place while the report renews itself.
    await ask.focus();
    await ui.page.evaluate(() => map.operations(null));
    assert.equal(
      await ask.evaluate((el) => el.getRootNode().activeElement === el),
      true,
    );
    await ui.click("Layers");
    assert.equal(
      await ui.page.getByRole("switch", { name: /incl\. closed/ }).count(),
      0,
    );
    await ui.click("Layers");
    for (const previous of [false, true]) {
      await ui.set({ previous });
      assert.doesNotMatch(
        await panel.innerText(),
        /sample|illustrative|\bopen\b|closed/i,
      );
      for (const id of ["bubble", "t1", "t4", "old"]) {
        await ui.page.evaluate((id) => map.select(id), id);
        assert.doesNotMatch(
          await ui.$("#feature").innerText(),
          /open|closed|wait|illustrative|status/i,
        );
      }
      await ui.click("Dismiss");
    }
    await ui.set({ previous: false });
    assert.match(
      await ask.innerText(),
      /Live lift & trail status isn’t available here yet\. Vote to prioritize it\./,
    );
    await ask.click();
    assert.match(
      await panel.getByRole("status").innerText(),
      /Vote recorded — we’ll use it to prioritize live status for Testberg\./,
    );
    assert.equal(
      await panel
        .getByRole("status")
        .filter({ hasText: "Vote recorded" })
        .evaluate((el) => el.getRootNode().activeElement === el),
      true,
      "the keyboard moves to the answer",
    );
    assert.equal(await ask.count(), 0);
    assert.deepEqual(await ui.page.evaluate(() => asked), ["testberg"]);
    // A report that arrives later replaces all of it.
    await ui.page.evaluate(() =>
      map.operations({
        fetchedAt: new Date().toISOString(),
        source: "Testberg",
        today: { lifts: { cabin: { open: true } }, closedTrails: [] },
      }),
    );
    assert.doesNotMatch(await panel.innerText(), /vote|isn’t available/i);
    await ui.shot(`static ${size}`);
    assert.deepEqual(ui.errors, []);
  });

for (const size of ["desktop", "phone"])
  test(`dragging through yesterday changes light, weather, status and notes on ${size}`, async (t) => {
    const ui = await openPage(t, sizes[size]),
      { page } = ui,
      slider = page.getByRole("slider", { name: /previous day/i }),
      panel = ui.$("#conditions"),
      time = () => slider.getAttribute("aria-valuetext");
    await mountHistory(ui);
    await page.evaluate(() => {
      const { noon, date, HOUR } = yesterday;
      const snapshot = (hours, open, note) => ({
        at: new Date(noon + hours * HOUR).toISOString(),
        lifts: { cabin: { open } },
        closedTrails: open ? [] : ["t1"],
        resortNotes: [note],
      });
      map.operations({
        fetchedAt: new Date().toISOString(),
        source: "Testberg",
        today: { lifts: { cabin: { open: true } }, closedTrails: [] },
        previousDay: {
          date,
          snapshots: [
            snapshot(-4, false, "Wind hold"),
            snapshot(2, true, "All lifts spinning"),
          ],
        },
      });
    });
    // Today is always now, with nothing to choose.
    assert.equal(await slider.isVisible(), false);
    assert.equal(await page.getByRole("button", { name: "Midday" }).count(), 0);
    await ui.click("Previous Day");
    assert.match(await time(), /12:30 PM/);

    // The marks
    for (const [mark, clock, temp] of [
      ["Opening", /8:30 AM/, 19],
      ["Midday", /12:30 PM/, 23],
      ["End of Day", /3:30 PM/, 26],
      ["Night", /7:30 PM/, 30],
    ]) {
      const button = page.getByRole("button", { name: mark });
      if (setup(size).touch) await button.tap();
      else await button.click();
      assert.match(await time(), clock);
      assert.match(await time(), new RegExp(mark));
      await ui.frames();
      if (setup(size).touch) await expandReport(ui);
      assert.equal(await baseTemp(ui), temp, mark);
      await ui.shot(`timeline ${size} ${mark}`);
    }
    assert.match(await panel.innerText(), /All lifts spinning/);

    // A drag, which snaps to a mark that it comes near
    const { x, y, width, height } = await slider.boundingBox();
    const spot = async (name) => {
      const b = await page.getByRole("button", { name }).boundingBox();
      return b.x + b.width / 2;
    };
    const from = await spot("Night"),
      to = (await spot("Opening")) + 0.004 * width;
    const middle = y + height / 2;
    const dark = await ui.shot("timeline night");
    if (setup(size).touch) {
      const cdp = await page.context().newCDPSession(page);
      const touch = (type, x) =>
        cdp.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: x === undefined ? [] : [{ x, y: middle }],
        });
      await touch("touchStart", from);
      for (let i = 1; i <= 6; i++)
        await touch("touchMove", from + ((to - from) * i) / 6);
      await touch("touchEnd");
    } else {
      await page.mouse.move(from, middle);
      await page.mouse.down();
      await page.mouse.move((from + to) / 2, middle, { steps: 4 });
      const passing = await time();
      assert.doesNotMatch(passing, /Night|Opening/);
      await page.mouse.move(to, middle, { steps: 4 });
      await page.mouse.up();
    }
    assert.match(await time(), /8:30 AM.*Opening/);
    await ui.frames();
    assert.match(await panel.innerText(), /Wind hold/);
    assert.ok(changed(dark, await ui.shot("timeline opening")) > 50000);
    await page.evaluate(() => map.select("cabin"));
    assert.match(await ui.$("#feature").innerText(), /closed/i);
    await ui.click("Dismiss");

    // Keys
    await slider.focus();
    await page.keyboard.press("ArrowRight");
    assert.match(await time(), /8:45 AM/);
    await page.keyboard.press("PageDown");
    assert.match(await time(), /8:30 AM/);
    await page.keyboard.press("PageUp");
    assert.match(await time(), /12:30 PM.*Midday/);
    await page.keyboard.press("Home");
    assert.match(await time(), /12:00 AM/);
    await page.keyboard.press("End");
    assert.match(await time(), /11:55 PM/);

    await ui.click("Today");
    assert.equal(await slider.isVisible(), false);
    assert.doesNotMatch(await panel.innerText(), /Wind hold|spinning/);
    assert.ok(x >= 0 && x + width <= sizes[size].width);
    assert.deepEqual(ui.errors, []);
  });
const setup = (size) => sizes[size];

const mint = "82,255,206,255";
for (const size of ["desktop", "phone", "relief"])
  test(`a day without any saved status says so and keeps its solid lines on ${size}`, async (t) => {
    const ui = await openPage(t, sizes[size]),
      { page, $ } = ui,
      notice = $("#conditions").getByText(
        "No lift or trail status for this day",
      );
    await mountHistory(ui, {}, sizes[size].options);
    const report = (change = {}) =>
      page.evaluate(
        (change) =>
          map.operations({
            fetchedAt: new Date().toISOString(),
            source: "Testberg",
            today: {
              lifts: { cabin: { open: true }, tram: { open: true } },
              closedTrails: ["t1"],
              unreportedTrails: [],
            },
            ...change,
          }),
        change,
      );
    const overhead = await page.evaluate(async () =>
      (await map.ready).mountain.cameras.findIndex((c) => c.eye[0] === 0),
    );
    await page.evaluate((i) => map.camera(i), Math.max(0, overhead));
    await ui.frames();
    const plain = await ui.trace();
    await report();
    await ui.frames();
    const today = await ui.trace();
    assert.ok(today[mint] > 20, "open lifts today");
    assert.equal(await notice.isVisible(), false);
    // Closed runs are faded, so the legend explains that.
    await ui.set({ layers: { closed: true } });
    assert.match(await legend(ui), /faded/i);

    await ui.click("Previous Day");
    await ui.frames();
    const before = await ui.trace();
    // Neither fainter than on a map without any report, nor with more on it.
    const inked = (seen) =>
      Object.values(ink).reduce((n, color) => n + (seen[color] ?? 0), 0);
    for (const amount of [inked, (seen) => seen[mint] ?? 0]) {
      const [a, b] = [plain, before].map(amount);
      assert.ok(a > 10 && Math.abs(a - b) < 0.1 * a, `${a} became ${b}`);
    }
    assert.doesNotMatch(await legend(ui), /faded/i);
    // The notice needs no unfolding, and nothing lies over it.
    assert.equal(await notice.isVisible(), true);
    const box = await notice.boundingBox(),
      { width, height } = sizes[size];
    assert.ok(box.x >= 0 && box.x + box.width <= width);
    assert.ok(box.y >= 0 && box.y + box.height <= height);
    assert.equal(
      await notice.evaluate((el) => {
        const { left, top, width, height } = el.getBoundingClientRect();
        return el.contains(
          el.getRootNode().elementFromPoint(left + width / 2, top + height / 2),
        );
      }),
      true,
    );
    for (const id of ["cabin", "t2"]) {
      await page.evaluate((id) => map.select(id), id);
      const status = await $("#feature").locator("em").first().innerText();
      assert.match(status, /^no status for this day$/i);
    }
    await ui.click("Dismiss");
    await ui.shot(`no status ${size}`);

    // A saved report takes the notice away.
    await page.evaluate((i) => map.camera(i), Math.max(0, overhead));
    const { date, noon } = await page.evaluate(() => yesterday);
    await report({
      previousDay: {
        date,
        snapshots: [
          {
            at: new Date(noon).toISOString(),
            lifts: { cabin: { open: true } },
            closedTrails: [],
          },
        ],
      },
    });
    await ui.frames();
    assert.equal(await notice.isVisible(), false);
    assert.ok((await ui.trace())[mint] > 10);
    assert.deepEqual(ui.errors, []);
  });

test("lifts stand still on a day without any saved status", async (t) => {
  const ui = await openPage(t, { width: 720, height: 480 }),
    { page } = ui;
  await mountHistory(ui);
  await page.evaluate(() => {
    map.operations({
      fetchedAt: new Date().toISOString(),
      source: "Testberg",
      today: { lifts: { cabin: { open: true } }, closedTrails: [] },
    });
    map.select("cabin");
  });
  await ui.click("Bottom");
  await ui.set({ time: "Midday", weather: "Clear" });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  assert.ok(await moves(ui), "today the cabins move");
  await ui.set({ previous: true, time: "Midday", weather: "Clear" });
  assert.ok(await rests(ui), "nobody knows whether they ran");
  assert.deepEqual(ui.errors, []);
});
/** 03:10 at the invented resort. */
const DEAD_OF_NIGHT = Date.UTC(2026, 11, 27, 8, 10);
test("closed for the night, the map says so, and its trails stay as faded lines", async (t) => {
  const ui = await openPage(t, { ...sizes.desktop, date: DEAD_OF_NIGHT }),
    { page } = ui;
  await page.evaluate(async () => {
    window.map = mountSkiMap(
      document.querySelector("#host"),
      resort({ operations: undefined }),
    );
    const { lifts } = await map.ready;
    map.operations({
      fetchedAt: new Date().toISOString(),
      source: "Testberg",
      today: {
        // The report leaves one lift open until the afternoon.
        lifts: Object.fromEntries(
          lifts.map(({ id }) => [
            id,
            id === "cabin" ? { open: true, closes: "16:00" } : { open: false },
          ]),
        ),
        closedTrails: ["t4"],
        unreportedTrails: [],
      },
    });
  });
  await expandReport(ui);
  const text = async () =>
    (await ui.$("#conditions").innerText()).replace(/\s+/g, " ");
  assert.match(await text(), /closed overnight/i);
  assert.match(await text(), /\b0 ?\/ ?\d+ trails open/i);
  assert.match(await text(), /\b0 ?\/ ?\d+ lifts open/i);
  await page.evaluate(() => map.select("cabin"));
  assert.equal(await ui.$("#feature em").innerText(), "Closed");
  await page.evaluate(() => map.camera(0));
  assert.match(await legend(ui), /faded/i);
  const pixels = async () =>
    Object.values(await ui.trace()).reduce((sum, n) => sum + n, 0);
  const all = await pixels();
  await ui.set({ layers: { trails: false } });
  assert.ok(all > 1.5 * (await pixels()), "the trails are still on the map");
  assert.deepEqual(ui.errors, []);
});
test("an open card follows a lift that closes while the map stays open", async (t) => {
  const ui = await openPage(t, { width: 720, height: 480 }),
    { page } = ui;
  await page.evaluate(async () => {
    // The map looks at the clock once a minute, which is too long for a test.
    const wait = window.setInterval;
    window.setInterval = (work, ms) => wait(work, Math.min(ms, 200));
    window.map = mountSkiMap(
      document.querySelector("#host"),
      resort({ operations: undefined }),
    );
    await map.ready;
    map.operations({
      fetchedAt: new Date().toISOString(),
      source: "Testberg",
      today: {
        lifts: { cabin: { open: true, closes: "16:00" } },
        closedTrails: [],
      },
    });
    map.select("cabin");
  });
  const status = ui.$("#feature em");
  assert.match(await status.innerText(), /^Open · Closes 4:00 PM$/);
  await page.evaluate(pinDate, Date.UTC(2026, 11, 27, 21));
  await ui.page.getByText("Closed", { exact: true }).waitFor();
  assert.equal(await status.innerText(), "Closed");
  assert.deepEqual(ui.errors, []);
});
test("without a report, lifts stand still at night and run at a time that someone picks", async (t) => {
  const ui = await openPage(t, {
      width: 720,
      height: 480,
      date: DEAD_OF_NIGHT,
    }),
    { page } = ui;
  await page.evaluate(async () => {
    window.map = mountSkiMap(
      document.querySelector("#host"),
      resort({ operations: undefined }),
    );
    await map.ready;
    map.select("cabin");
  });
  await ui.click("Bottom");
  await ui.set({ weather: "Clear" });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  assert.ok(await rests(ui), "no lift runs at ten past three");
  await expandReport(ui);
  const panel = ui.$("#conditions");
  assert.match(
    await panel.innerText(),
    /closed overnight by typical hours, not by a report/i,
  );
  // No line is faded, so the legend does not explain that.
  assert.doesNotMatch(await legend(ui), /faded/i);
  await ui.set({ time: "Midday", weather: "Clear" });
  assert.ok(await moves(ui), "at midday the cabins move");
  assert.doesNotMatch(await panel.innerText(), /closed overnight/i);
  assert.deepEqual(ui.errors, []);
});
/** Whether the picture changes within a moment. */
async function shifts(ui) {
  const first = await ui.shot("lift");
  await ui.page.waitForTimeout(250);
  return changed(first, await ui.shot("lift")) > 0;
}
async function moves(ui) {
  let moved = false;
  for (let i = 0; i < 10 && !moved; i++) moved = await shifts(ui);
  return moved;
}
async function rests(ui) {
  // A slow renderer may still be drawing its last moving frame.
  let still = 0;
  for (let i = 0; i < 10 && still < 3; i++)
    still = (await shifts(ui)) ? 0 : still + 1;
  return still === 3;
}
async function expandReport(ui) {
  const toggle = ui.page.getByRole("button", { name: /weather report/i });
  if ((await toggle.getAttribute("aria-expanded")) === "false")
    await toggle.click();
}
/** What the legend says. A phone keeps it in the Layers panel. */
async function legend(ui) {
  const key = ui.$("#key");
  if (await key.isVisible()) return key.innerText();
  await ui.click("Layers");
  const text = (await key.isVisible()) ? await key.innerText() : "";
  await ui.click("Layers");
  return text;
}

test("without hourly weather, yesterday shows its one report at any time", async (t) => {
  const ui = await openPage(t, sizes.desktop);
  await ui.mount(null);
  await ui.click("Previous Day");
  for (const mark of ["Opening", "Night"]) {
    await ui.page.getByRole("button", { name: mark }).click();
    await ui.frames();
    const text = await ui.$("#conditions").innerText();
    assert.match(text, /Snapshot · Dec 26/);
    assert.match(text, /11–24°F/);
  }
  assert.deepEqual(ui.errors, []);
});

for (const size of ["desktop", "phone"])
  test(`the weather report folds away, and its snow cue explains itself on ${size}`, async (t) => {
    const ui = await openPage(t, sizes[size]),
      { page } = ui,
      panel = ui.$("#conditions"),
      toggle = page.getByRole("button", { name: /weather report/i }),
      why = page.getByRole("button", { name: /why/i }),
      reason = page.getByRole("tooltip");
    const cold = (change) =>
      page.evaluate(async (change) => {
        const HOUR = 3600000,
          pack = resort(),
          now = Math.floor(Date.now() / HOUR) * HOUR;
        pack.weather.today.time = new Date(now).toISOString();
        const history = Array.from({ length: 30 }, (_, i) => {
          const row = [18, 14, i > 24 ? 1.1 : 0, 100, i > 24 ? 73 : 3, 30, 1];
          return {
            time: new Date(now - (29 - i) * HOUR).toISOString(),
            summit: row,
            base: row,
          };
        });
        pack.weather.history = history.slice(change.skip ?? 0);
        window.map?.destroy();
        window.map = mountSkiMap(document.querySelector("#host"), pack);
        await map.ready;
      }, change);
    await cold({});
    const phone = size === "phone";
    assert.equal(await toggle.getAttribute("aria-expanded"), String(!phone));
    if (phone) await toggle.click();
    const full = (await panel.boundingBox()).height;
    assert.match(await panel.innerText(), /summit[\s\S]*base[\s\S]*mph/i);
    await toggle.click();
    assert.ok((await panel.boundingBox()).height < full);
    if (phone) {
      // One line stays: how old it is, the range of temperatures and the sky.
      const chip = await toggle.innerText();
      assert.match(chip, /^5\/6 trails · Snapshot · 20–28°F · [\w ]+$/);
      assert.ok((await toggle.boundingBox()).height <= 44);
      assert.doesNotMatch(await panel.innerText(), /likely fresh snow/i);
    } else {
      // The gist stays: the sky, both temperatures and the cue.
      assert.match(await panel.innerText(), /20°[\s\S]*28°/);
      assert.match(await panel.innerText(), /likely fresh snow/i);
    }
    await toggle.click();

    assert.equal(await reason.isVisible(), false);
    if (phone) await why.tap();
    else {
      await why.hover();
      assert.ok(await reason.isVisible());
      await page.mouse.move(700, 600);
      assert.equal(await reason.isVisible(), false);
      await why.click();
      await page.mouse.move(700, 600);
    }
    assert.ok(await reason.isVisible());
    assert.match(await reason.innerText(), /5\.5″/);
    assert.match(await reason.innerText(), /not .*(grooming|groomed)/i);
    const box = await reason.boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= sizes[size].width);
    await ui.shot(`cue ${size}`);
    await page.keyboard.press("Escape");
    assert.equal(await reason.isVisible(), false);

    // With half a day of observations there is no cue.
    await cold({ skip: 18 });
    assert.equal(await why.count(), 0);
    assert.doesNotMatch(await panel.innerText(), /likely/i);
    assert.deepEqual(ui.errors, []);
  });
for (const size of ["desktop", "phone", "relief"])
  test(`a visitor on the mountain sees a dot where they stand on ${size}`, async (t) => {
    const ui = await openPage(t, sizes[size]),
      { page, $ } = ui,
      pack = load("killington"),
      peak = pack.places.find((p) => p.kind === "peak"),
      [latitude, longitude] = pack.locate(peak.x, peak.z),
      context = page.context(),
      me = page.getByRole("button", { name: "My location" }),
      flat = size === "relief",
      dot = $("#me .dot"),
      say = (change) =>
        context.setGeolocation({
          latitude,
          longitude,
          accuracy: 40,
          ...change,
        });
    await context.grantPermissions(["geolocation"]);
    await say();
    await ui.mount("/mountains/killington/pack/", sizes[size].options);
    // The 3D map paints the dot on its snow, and the flat one has it on top.
    const painted = async () => visitorDot(await ui.shot(`location ${size}`)),
      shows = async () => (flat ? dot.isVisible() : (await painted()).n > 20);
    assert.equal(await shows(), false, "nothing asks before a tap");
    await me.click();
    for (let i = 0; !(await shows()); i++) {
      assert.ok(i < 50, "the dot shows");
      await page.waitForTimeout(100);
    }
    assert.equal(await me.getAttribute("aria-pressed"), "true");
    await ui.frames();
    await ui.frames();
    // The camera went there, so the dot is about in the middle.
    const middle = async (part) => {
      if (!flat) {
        const { x, y } = await painted();
        return [x, y];
      }
      const b = await $("#me " + part).boundingBox();
      return [b.x + b.width / 2, b.y + b.height / 2, b.width];
    };
    const { width, height } = sizes[size],
      [x, y] = await middle(".dot");
    assert.ok(Math.abs(x - width / 2) < width * 0.12, `x ${x}`);
    assert.ok(Math.abs(y - height / 2) < height * 0.14, `y ${y}`);
    // The circle is as wide as the device is unsure, and around the dot.
    if (flat) {
      const [ringX, , wide] = await middle(".reach");
      assert.ok(Math.abs(ringX - x) < 8 && wide > 16, `${ringX} ${wide}`);
    }
    // Walking 60 m east moves the dot and leaves the camera alone.
    const before = await middle(".dot");
    await say({ longitude: longitude + 60 / 80729.8 });
    let walked;
    for (let i = 0; ; i++) {
      walked = await middle(".dot");
      if (Math.hypot(walked[0] - before[0], walked[1] - before[1]) > 12) break;
      assert.ok(i < 50, "the dot walks");
      await page.waitForTimeout(100);
    }
    // It stays on the ground while the map moves.
    await ui.click("Reset view");
    await ui.frames();
    await ui.frames();
    const [u, v] = await middle(".dot");
    // From there, a summit or a lift may stand in front of it.
    assert.ok(
      !(Math.hypot(u - walked[0], v - walked[1]) <= 5),
      "follows the map",
    );
    await me.click();
    await ui.frames();
    assert.equal(await shows(), false);
    assert.equal(await me.getAttribute("aria-pressed"), "false");
    assert.deepEqual(ui.errors, []);
  });
test("a visitor at home is told how far away the mountain is", async (t) => {
  const ui = await openPage(t, sizes.desktop),
    context = ui.page.context(),
    me = ui.page.getByRole("button", { name: "My location" });
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 42.3601, longitude: -71.0589 });
  await ui.mount("/mountains/killington/pack/");
  await me.click();
  const note = ui.page.getByText(
    /^Outside this mountain's map — 12\d mi away$/,
  );
  await note.waitFor();
  // The edge of a blue trail line can have a pixel of the same color.
  const { n } = visitorDot(await ui.shot("location far away"));
  assert.ok(n <= 20, n + " pixels of a dot");
  assert.equal(await me.getAttribute("aria-pressed"), "false");
  assert.deepEqual(ui.errors, []);
});
test("leaving the map stops the search for the visitor", async (t) => {
  const ui = await openPage(t, sizes.desktop);
  const counts = await ui.page.evaluate(async () => {
    let next = 0;
    const live = new Set();
    Object.defineProperty(navigator, "geolocation", {
      value: {
        watchPosition: () => (live.add(++next), next),
        clearWatch: (id) => live.delete(id),
      },
    });
    const map = mountSkiMap(document.querySelector("#host"), resort());
    await map.ready;
    const { shadowRoot } = document.querySelector("#host").firstElementChild;
    shadowRoot.querySelector('[aria-label="My location"]').click();
    const during = live.size;
    map.destroy();
    return [during, live.size];
  });
  assert.deepEqual(counts, [1, 0]);
});

test("page keys belong to the page until the map is in use", async (t) => {
  const ui = await openPage(t, sizes.embedded);
  const { page } = ui;
  await ui.mount(null);
  await page.evaluate(() => {
    document.body.style.height = "4000px";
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
  const bar = (await card("bar")).text;
  assert.match(bar, /J-bar/);
  assert.doesNotMatch(bar, /rider|\bperson\b/);
  assert.match((await card("cabin")).text, /8-person open-air gondola/);
  const closed = (await card("cabin2")).text;
  assert.match(closed, /Gondola/);
  // Nobody recorded how many people its cabins hold.
  assert.doesNotMatch(closed, /open-air|\bperson\b/i);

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
      map.set({ time: "Midday", weather: "Clear" });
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
    map.set({ time: "Midday", weather: "Clear" });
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

test("a host may reuse its grids as soon as it has asked for a map", async (t) => {
  const ui = await openPage(t, { width: 900, height: 600 });
  const heights = await ui.page.evaluate(async () => {
    const host = document.createElement("div");
    host.style.cssText = "position:fixed;inset:0";
    document.body.append(host);
    const raw = window.resort(),
      map = window.mountSkiMap(host, raw);
    for (const grid of Object.values(raw.grids)) grid.fill(0);
    const pack = await map.ready;
    const found = [pack.elevation(0, 0), pack.elevation(1500, 1500)];
    map.destroy();
    return found;
  });
  assert.ok(heights[0] > 840 && heights[1] < 600, heights.join());
});

/** Pixels that differ clearly, so noise from rounding does not count. */
const differing = (a, b, limit = 24) => {
  let n = 0;
  for (let i = 0; i < a.data.length; i += 4)
    if (
      Math.max(
        Math.abs(a.data[i] - b.data[i]),
        Math.abs(a.data[i + 1] - b.data[i + 1]),
        Math.abs(a.data[i + 2] - b.data[i + 2]),
      ) > limit
    )
      n++;
  return n;
};

for (const button of ["left", "right"])
  test(`night lights stay steady while a ${button} drag pauses, goes on and ends`, async (t) => {
    const ui = await openPage(t, { width: 900, height: 700 }),
      { mouse } = ui.page;
    await ui.page.evaluate(async () => {
      const raw = resort();
      for (const f of raw.trails.features) f.lit = !f.area;
      window.map = mountSkiMap(document.querySelector("#host"), raw);
      await map.ready;
      map.set({ time: "Night", weather: "Clear", layers: { lifts: false } });
    });
    await groundOnly(ui.page);
    const rest = async () => {
      for (let i = 0; i < 8; i++) await ui.frames();
    };
    await mouse.move(450, 350);
    await mouse.down({ button });
    for (let x = 460; x <= 520; x += 20) {
      await mouse.move(x, 350);
      await ui.frames();
    }
    await rest();
    const paused = await ui.shot(`night ${button} paused`);
    // A move of one pixel shifts the picture a little, and back again.
    await mouse.move(521, 350);
    await mouse.move(520, 350);
    await ui.frames();
    const moving = await ui.shot(`night ${button} moving`);
    await mouse.up({ button });
    await rest();
    const ended = await ui.shot(`night ${button} ended`);
    for (const [name, shot] of Object.entries({ moving, ended })) {
      const n = differing(paused, shot);
      assert.ok(n < 900 * 700 * 0.002, `${name}: ${n} pixels flicker`);
    }
    assert.deepEqual(ui.errors, []);
  });

for (const [size, setup] of Object.entries({
  desktop: { width: 1440, height: 900 },
  phone: { width: 390, height: 844, touch: true },
}))
  test(`lit runs still glow from far away on ${size}`, async (t) => {
    const views = ["Clear", "Overcast", "Snow"].flatMap((weather) => [
      { weather, lines: true },
      { weather, lines: false },
    ]);
    async function shots(lit) {
      const ui = await openPage(t, setup);
      await ui.page.evaluate(async (lit) => {
        const raw = resort();
        raw.trails.features.find((f) => f.id === "t2").lit = lit;
        raw.operations.today.closedTrails = [];
        // Look down on the run from as far away as zooming out allows.
        raw.mountain.cameras[0].eye = [0, 14000, 8700];
        window.map = mountSkiMap(document.querySelector("#host"), raw);
        await map.ready;
        map.set({ time: "Night", layers: { lifts: false } });
      }, lit);
      await groundOnly(ui.page);
      const out = [];
      for (const { weather, lines } of views) {
        // The colored trail lines keep their width and could cover the glow.
        await ui.page.evaluate(
          ([weather, lines]) => {
            window.hideLines = !lines;
            map.set({ weather });
          },
          [weather, lines],
        );
        await ui.frames();
        out.push(await ui.shot(`far ${size} ${weather} ${lines} ${lit}`));
      }
      assert.deepEqual(ui.errors, []);
      return out;
    }
    const lit = await shots(true),
      dark = await shots(false);
    // Count the rows of the picture where the run shines. It reaches 1,200 m
    // from north to south, seen from 16.5 km away.
    const fov = ((size === "phone" ? 53 : 36) * Math.PI) / 180,
      rows = (1200 * setup.height) / (2 * 16500 * Math.tan(fov / 2));
    views.forEach(({ weather, lines }, k) => {
      const { width, data } = lit[k],
        before = dark[k].data,
        shining = new Set();
      for (let i = 0; i < data.length; i += 4)
        if (
          data[i] > 190 &&
          data[i] > data[i + 2] + 20 &&
          data[i] - before[i] > 70
        )
          shining.add(Math.floor(i / 4 / width));
      assert.ok(
        shining.size > rows * 0.5,
        `${weather}, ${lines ? "with" : "without"} lines: ${shining.size} of ${Math.round(rows)} rows`,
      );
    });
  });

test("the night report counts only the lit runs that are open that day", async (t) => {
  const ui = await openPage(t, sizes.desktop);
  await ui.page.evaluate(async () => {
    const raw = resort();
    for (const f of raw.trails.features) f.lit = ["t2", "t4"].includes(f.id);
    raw.operations.today.closedTrails = ["t4"];
    raw.operations.previous.closedTrails = [];
    window.map = mountSkiMap(document.querySelector("#host"), raw);
    await map.ready;
    map.set({ time: "Night" });
  });
  const report = () => ui.$("#conditions .availability").innerText();
  assert.match(await report(), /\b1 lit trail\b/);
  await ui.page.evaluate(() => map.set({ previous: true }));
  assert.match(await report(), /\b2 lit trails\b/);
  await ui.page.evaluate(async () => {
    map.destroy();
    const raw = resort();
    raw.operations.today.closedTrails = ["t2"];
    window.map = mountSkiMap(document.querySelector("#host"), raw);
    await map.ready;
    map.set({ time: "Night" });
  });
  assert.match(await report(), /lit trails? closed/);
  // One lit run is closed, and nobody says anything about the other.
  await ui.page.evaluate(async () => {
    map.destroy();
    const raw = resort({ operations: undefined });
    for (const f of raw.trails.features) f.lit = ["t2", "t4"].includes(f.id);
    window.map = mountSkiMap(document.querySelector("#host"), raw);
    await map.ready;
    map.set({ time: "Night" });
    map.operations({
      fetchedAt: new Date().toISOString(),
      source: "Testberg",
      today: { lifts: {}, closedTrails: ["t2"], unreportedTrails: ["t4"] },
    });
  });
  assert.match(await report(), /no lit trail is reported open/i);
  // A run that is partly open is not closed.
  await ui.page.evaluate(() =>
    map.operations({
      fetchedAt: new Date().toISOString(),
      source: "Testberg",
      today: {
        lifts: {},
        closedTrails: ["t2"],
        unreportedTrails: ["t4"],
        states: { t4: "partial" },
      },
    }),
  );
  assert.match(await report(), /no lit trail is reported open/i);
  assert.doesNotMatch(await report(), /closed/i);
  assert.deepEqual(ui.errors, []);
});

test("a map below the fold of another site's page is ready before anyone scrolls to it", async (t) => {
  const page = await browser.newPage({
    viewport: { width: 900, height: 700 },
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(60000);
  t.after(() => page.close());
  // Browsers draw no frames for another site's frame until it comes into view.
  // The same server has two names, which count as two sites.
  await page.goto(
    base.replace("127.0.0.1", "localhost") + "test/browser/page.html",
  );
  await page.evaluate((src) => {
    const frame = document.createElement("iframe");
    Object.assign(frame, { src, width: 800, height: 600 });
    frame.style.marginTop = "6000px";
    document.querySelector("#host").replaceChildren(frame);
  }, base + "test/browser/page.html");
  await page.waitForTimeout(500);
  const frame = page.frames()[1];
  await frame.waitForFunction(() => window.mountSkiMap, null, { polling: 100 });
  const draws = await frame.evaluate(() =>
    Promise.race([
      new Promise((r) => requestAnimationFrame(() => r(true))),
      new Promise((r) => setTimeout(r, 1000, false)),
    ]),
  );
  assert.equal(draws, false, "the browser holds frames back here");
  const outcome = await frame.evaluate(() => {
    window.map = mountSkiMap(document.querySelector("#host"), resort());
    return Promise.race([
      map.ready.then(() => "ready"),
      new Promise((r) => setTimeout(r, 20000, "still waiting")),
    ]);
  });
  assert.equal(outcome, "ready");
  // The first look shows a drawn map, not the loading cover.
  assert.equal(await frame.locator("#load").count(), 0);
  await page.evaluate(() => scrollTo(0, 1e5));
  const tones = new Set();
  // A busy computer may take seconds for the first frame.
  for (let tries = 0; tries < 20 && tones.size <= 40; tries++) {
    await page.waitForTimeout(500);
    const { data } = PNG.sync.read(await page.locator("iframe").screenshot());
    tones.clear();
    for (let i = 0; i < data.length; i += 404)
      tones.add([data[i] >> 4, data[i + 1] >> 4, data[i + 2] >> 4].join());
  }
  assert.ok(tones.size > 40, tones.size + " tones");
});

// A full screen, and what the browser's own bars leave of two phones.
for (const [width, height] of [
  [390, 844],
  [390, 664],
  [375, 548],
])
  test(`every control is large enough to tap on a ${width}×${height} phone`, async (t) => {
    const ui = await openPage(t, { width, height, touch: true });
    const { page } = ui;
    await page.evaluate(async (raw) => {
      // More areas than fit side by side.
      raw.mountain.areas = ["Summit", "Village", "North Bowl", "Old Base"].map(
        (name, i) => ({ name, point: [i * 200, 0] }),
      );
      window.map = mountSkiMap(document.querySelector("#host"), raw, {
        mountains: [
          {
            slug: "testberg",
            name: "The Testberg Club at Long Name Mountain",
            state: "Imaginary",
          },
        ],
        home: "/explore",
      });
      await map.ready;
    }, computed());
    // Press 21 pixels from the middle in each direction and see what answers.
    const small = () =>
      page.evaluate(() => {
        const { shadowRoot } =
            document.querySelector("#host").firstElementChild,
          missed = [];
        for (const el of shadowRoot.querySelectorAll(
          "button, .switcher :is(a, select), #search input",
        )) {
          if (!el.checkVisibility({ visibilityProperty: true })) continue;
          // Labels sit on the map and the day switch is a separate decision.
          if (el.closest("#labels, #markers, #days, #results")) continue;
          const { left, top, width, height } = el.getBoundingClientRect(),
            x = left + width / 2,
            y = top + height / 2;
          // A row or card that scrolls may hide part of a button.
          const scroller = el.closest(".chips, #feature");
          if (scroller) {
            const box = scroller.getBoundingClientRect();
            if (x + 21 > box.right) continue;
            if (scroller.id === "feature" && y + 21 > box.bottom) continue;
          }
          for (const [dx, dy] of [
            [-21, 0],
            [21, 0],
            [0, -21],
            [0, 21],
          ]) {
            const hit = shadowRoot.elementFromPoint(x + dx, y + dy);
            if (hit !== el && !el.contains(hit)) {
              missed.push(
                (el.getAttribute("aria-label") || el.textContent.trim()) +
                  ` ${Math.round(width)}×${Math.round(height)}`,
              );
              break;
            }
          }
        }
        return missed;
      });
    assert.deepEqual(await small(), []);
    for (const view of ["with", "without"]) {
      await ui.click("Backcountry");
      assert.deepEqual(await small(), [], view + " Backcountry");
    }
    // The header keeps its parts apart and inside the screen.
    const boxes = {};
    for (const s of [".switcher", "#find", "#days", "#backcountry"])
      boxes[s] = await ui.$(s).boundingBox();
    const right = (b) => b.x + b.width,
      bottom = (b) => b.y + b.height;
    assert.ok(right(boxes[".switcher"]) < boxes["#find"].x);
    assert.ok(right(boxes["#days"]) < boxes["#backcountry"].x);
    assert.ok(bottom(boxes[".switcher"]) <= boxes["#days"].y);
    for (const id of ["bubble", "t2"]) {
      await page.evaluate((id) => map.select(id), id);
      assert.deepEqual(await small(), [], "with the card of " + id);
    }
    assert.deepEqual(ui.errors, []);
  });

test("panels on a phone stay on the screen and out of each other's way", async (t) => {
  const ui = await openPage(t, sizes.phone);
  const { page, $, click } = ui;
  await ui.mount(null);
  await click("Map information");
  const info = await $("#notes").boundingBox();
  assert.ok(info.y >= 0 && info.y + info.height <= 844, JSON.stringify(info));
  assert.ok(await $("#notes h2").isVisible());
  await click("Close");
  // iOS zooms the page when a field with smaller text gets the focus.
  await click("Find");
  const size = await $("#search input").evaluate((el) =>
    parseFloat(getComputedStyle(el).fontSize),
  );
  assert.ok(size >= 16, size + "px");
  await click("Find");
  await ui.toggle("Steepness Warning");
  await click("Layers");
  await click("Drop personal note");
  const covered = await $("#dropHint").evaluate((hint) => {
    const { left, right, top, bottom } = hint.getBoundingClientRect(),
      y = (top + bottom) / 2;
    for (let x = left + 4; x < right - 4; x += 6)
      if (!hint.contains(hint.getRootNode().elementFromPoint(x, y))) return x;
    return null;
  });
  assert.equal(covered, null, "the hint is not covered");
  assert.ok(await $("#warnings").isHidden(), "one message at a time");
  assert.deepEqual(ui.errors, []);
});

/**
 * What covers the map: every visible control and panel. Labels belong to the
 * map. Returns the share of the map left open, in percent, and which controls
 * overlap or leave the screen.
 */
const layout = (page) =>
  page.evaluate(async () => {
    // Labels move out of the way of a control that has just appeared.
    for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
    const { shadowRoot } = document.querySelector("#host").firstElementChild,
      frame = shadowRoot.querySelector("#map").getBoundingClientRect();
    const boxes = [
      ".switcher, #find, #camera, #layers, #days, #backcountry",
      "#conditions, #warnings, #areas, #terrain, #tools > button, #tools > div",
      ".about, #climate, output, #feature",
    ]
      .flatMap((s) => [...shadowRoot.querySelectorAll(s)])
      .filter((el) => el.checkVisibility({ visibilityProperty: true }))
      .map((el) => [el.id || el.className || el.tagName, el])
      .map(([name, el]) => [name, el.getBoundingClientRect()])
      .filter(([, b]) => b.width && b.height);
    const problems = [];
    boxes.forEach(([name, a], i) => {
      if (
        a.left < 0 ||
        a.top < 0 ||
        a.right > frame.right ||
        a.bottom > frame.bottom
      )
        problems.push(name + " leaves the screen");
      for (const [other, b] of boxes.slice(i + 1))
        if (
          a.left < b.right - 0.5 &&
          b.left < a.right - 0.5 &&
          a.top < b.bottom - 0.5 &&
          b.top < a.bottom - 0.5
        )
          problems.push(name + " overlaps " + other);
    });
    // Labels that show must not sit under a control either.
    for (const el of shadowRoot.querySelectorAll("#labels > *")) {
      if (!el.checkVisibility({ visibilityProperty: true })) continue;
      const a = el.getBoundingClientRect();
      for (const [other, b] of boxes)
        if (
          a.left < b.right &&
          b.left < a.right &&
          a.top < b.bottom &&
          b.top < a.bottom
        )
          problems.push(el.textContent + " is under " + other);
    }
    let points = 0,
      free = 0;
    for (let y = 1; y < frame.height; y += 3)
      for (let x = 1; x < frame.width; x += 3) {
        points++;
        const covered = boxes.some(
          ([, b]) => x >= b.left && x < b.right && y >= b.top && y < b.bottom,
        );
        // Whatever else answers there covers the map as well.
        const top = shadowRoot.elementFromPoint(x, y);
        if (!covered && top?.closest("#map, #labels, #markers")) free++;
      }
    return { open: (100 * free) / points, problems };
  });
/** A resort with everything that the controls of a phone may have to hold. */
const mountFull = (ui, options = {}, country = "CA") =>
  ui.page.evaluate(
    async ([raw, options, country]) => {
      raw.mountain.country = country;
      raw.mountain.areas = ["Lincoln Mountain", "Canyon Lodge", "Eagle Lodge"]
        .concat("Main Lodge")
        .map((name, i) => ({ name, point: [i * 200 - 300, 0] }));
      window.map = mountSkiMap(document.querySelector("#host"), raw, {
        mountains: [
          { slug: "testberg", name: "The Long Testberg", state: "Imaginary" },
        ],
        home: "/explore",
        // The site offers to share a group on every map.
        group: {
          state: () => ({ phase: "idle", members: [], name: "" }),
          subscribe: () => () => {},
        },
        ...options,
      });
      await map.ready;
      map.operations(null);
    },
    [computed(), options, country],
  );
for (const [width, height, least] of [
  [412, 915, 80],
  [390, 844, 78],
  // What the browser's own bars leave of a small phone.
  [360, 640, 70],
])
  test(`a ${width}×${height} phone shows the mountain, not the controls`, async (t) => {
    const ui = await openPage(t, { width, height, touch: true, dpr: 3 }),
      { page, $, click } = ui;
    await mountFull(ui);
    const check = async (name, atLeast) => {
      await ui.frames();
      await ui.shot(`open ${width} ${name}`);
      const { open, problems } = await layout(page);
      assert.deepEqual(problems, [], name);
      assert.ok(open >= atLeast, `${name}: ${open.toFixed(1)}% is open`);
    };
    await check("today", least);
    // The legend waits in Layers.
    assert.ok(await $("#key").isHidden());
    assert.match(await legend(ui), /Easy[\s\S]*Expert/);
    await click("Backcountry");
    await check("backcountry", least);
    assert.match(await legend(ui), /Expert[\s\S]*Backcountry/);
    await ui.toggle("Steepness Warning");
    await check("steepness", least - 7);
    await ui.toggle("Steepness Warning");

    // What the colors mean, and what nobody has checked, is one tap away.
    const bar = $("#terrain"),
      key = page.getByRole("button", { name: "Key", exact: true });
    assert.doesNotMatch(await bar.innerText(), /patrolled/i);
    assert.equal(await key.getAttribute("aria-expanded"), "false");
    await click("Logging roads");
    await key.tap();
    assert.equal(await key.getAttribute("aria-expanded"), "true");
    assert.match(await bar.innerText(), /Hike in, glide out/);
    assert.match(await bar.innerText(), /not patrolled/i);
    await check("key", least - 25);
    await key.tap();
    assert.doesNotMatch(await bar.innerText(), /patrolled/i);

    await click("Previous Day");
    await check("previous day", least - 14);
    await click("Today");
    await click("Backcountry");
    assert.deepEqual(ui.errors, []);
  });

test("every button in a row that scrolls on a phone comes fully into view", async (t) => {
  const ui = await openPage(t, {
      width: 412,
      height: 915,
      touch: true,
      dpr: 3,
    }),
    { page, $, click } = ui;
  await mountFull(ui);
  const hidden = (row) =>
    $(row).evaluate(async (row) => {
      const root = row.getRootNode(),
        faded = () => getComputedStyle(row).maskImage,
        settle = () =>
          new Promise((r) =>
            requestAnimationFrame(() => requestAnimationFrame(() => r())),
          ),
        missed = [];
      row.scrollLeft = 0;
      await settle();
      const start = faded();
      for (const b of row.querySelectorAll("button")) {
        b.scrollIntoView({ inline: "center", block: "nearest" });
        await settle();
        const { left, right, top, bottom } = b.getBoundingClientRect();
        for (const x of [left + 3, right - 3])
          if (!b.contains(root.elementFromPoint(x, (top + bottom) / 2)))
            missed.push(b.textContent);
      }
      row.scrollLeft = 1e4;
      await settle();
      return { missed, start, end: faded() };
    });
  for (const row of ["#areas .chips", "#terrain .chips"]) {
    if (row.startsWith("#terrain")) await click("Backcountry");
    const { missed, start, end } = await hidden(row);
    assert.deepEqual(missed, [], row);
    // The edge fades on the side where there is more.
    assert.match(start, /gradient/, row);
    assert.notEqual(start, end, row);
  }
  assert.deepEqual(ui.errors, []);
});

test("a phone shows elevation and slope for the place that was tapped, until the map moves", async (t) => {
  const ui = await openPage(t, {
      width: 390,
      height: 844,
      touch: true,
      dpr: 3,
    }),
    { page, $ } = ui;
  await mountFull(ui);
  const readout = $("output");
  assert.ok(await readout.isHidden());
  await ui.set({ layers: { trails: false, lifts: false, places: false } });
  await ui.frames();
  await page.touchscreen.tap(200, 520);
  await ui.frames();
  assert.ok(await readout.isVisible());
  assert.match(await readout.innerText(), /elevation\s*[\d,]+ ft/i);
  assert.match(await readout.innerText(), /slope\s*\d+°/i);
  assert.deepEqual((await layout(page)).problems, []);
  // The place stays in mind when the map turns.
  await ui.click("Face north");
  await ui.frames();
  assert.ok(await readout.isVisible());
  // A drag puts the place out of mind.
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, x) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: x === undefined ? [] : [{ x, y: 500 }],
    });
  await touch("touchStart", 150);
  for (const x of [170, 200, 230]) await touch("touchMove", x);
  await touch("touchEnd");
  await readout.waitFor({ state: "hidden" });
  // A chosen run brings it back, beside its card.
  await page.evaluate(() => map.select("t2"));
  assert.ok(await readout.isVisible());
  assert.deepEqual((await layout(page)).problems, []);
  await page.evaluate(() => map.camera(0));
  assert.ok(await readout.isHidden());
  assert.deepEqual(ui.errors, []);
});

test("a phone needs no zoom buttons on the 3D map, and keeps them on the flat one", async (t) => {
  for (const [renderer, shows] of [
    [undefined, false],
    ["2d", true],
  ]) {
    const ui = await openPage(t, sizes.phone);
    await mountFull(ui, { renderer });
    const plus = ui.page.getByRole("button", { name: "Zoom in" });
    assert.equal(await plus.isVisible(), shows, renderer);
    assert.deepEqual((await layout(ui.page)).problems, []);
  }
  // A narrow map on a computer has no fingers.
  const ui = await openPage(t, { width: 390, height: 844 });
  await mountFull(ui);
  assert.ok(await ui.page.getByRole("button", { name: "Zoom in" }).isVisible());
  assert.deepEqual((await layout(ui.page)).problems, []);
});

test("a phone turned on its side shows the numbers, and one line when upright", async (t) => {
  const ui = await openPage(t, { width: 390, height: 844, touch: true });
  await mountFull(ui);
  assert.ok(await ui.$("#stats").isHidden());
  await ui.page.setViewportSize({ width: 844, height: 390 });
  await ui.$("#stats").waitFor({ state: "visible" });
  await ui.shot("side");
  assert.deepEqual((await layout(ui.page)).problems, []);
  await ui.page.setViewportSize({ width: 390, height: 844 });
  await ui.$("#stats").waitFor({ state: "hidden" });
  assert.match(await legend(ui), /Expert/);
  assert.deepEqual(ui.errors, []);
});

/** How many canvas pixels stand behind each pixel of the page. */
const density = (ui, id) =>
  ui.$(id).evaluate((c) => c.width / c.getBoundingClientRect().width);

test("a sharp phone screen gets snow and ground in its own pixels", async (t) => {
  const ui = await openPage(t, {
    width: 412,
    height: 915,
    touch: true,
    dpr: 3,
    motion: true,
  });
  await mountFull(ui);
  await ui.set({ time: "Midday", weather: "Snow" });
  await ui.frames();
  assert.ok((await density(ui, "#snow")) >= 2);
  const ground = await density(ui, "#map");
  // Three would cost more than twice as many pixels.
  assert.equal(ground, 2);
  // The picture that fades out when the light changes is as sharp as the map.
  await ui.$("#earlier").waitFor({ state: "hidden" });
  const fading = await ui.page.evaluate(() => {
    const { shadowRoot } = document.querySelector("#host").firstElementChild,
      earlier = shadowRoot.querySelector("#earlier");
    map.set({ time: "Night" });
    return [earlier.hidden, earlier.width / earlier.clientWidth];
  });
  assert.deepEqual(fading, [false, ground]);
  assert.deepEqual(ui.errors, []);
});

test("the flat map is sharp on a phone, and a tap finds the place under it", async (t) => {
  const { width, height } = sizes.phone,
    ui = await above(t, {
      ...sizes.phone,
      dpr: 3,
      options: { renderer: "2d" },
    });
  assert.equal(await density(ui, "#map"), 3);
  assert.equal(await density(ui, "#trace"), 3);
  await ui.click("Backcountry");
  for (const layer of ["trails", "lifts", "places", "routes", "corridors"])
    await ui.set({ layers: { [layer]: false } });
  for (const [k, words] of [
    [-1, /way out\s*hike in first/i],
    [1, /way out\s*hike out/i],
  ]) {
    await ui.page.touchscreen.tap(
      width / 2 + k * width * 0.3,
      height / 2 - width * 0.22,
    );
    assert.ok(await ui.$("output").isVisible());
    assert.match(await ui.$("output").innerText(), words);
  }
  assert.deepEqual(ui.errors, []);
});

test("a phone with little memory draws the ground with fewer pixels", async (t) => {
  const phone = { width: 412, height: 915, touch: true, dpr: 3, memory: 2 },
    ui = await openPage(t, phone);
  await ui.mount(null);
  assert.equal(await density(ui, "#map"), 1.5);
  assert.deepEqual(ui.errors, []);
});

test("trail lines keep their place and width on every screen, and only get sharper", async (t) => {
  /** Rows and columns that the lines reach, and the area they cover. */
  const drawn = async (dpr) => {
    const ui = await openPage(t, { width: 390, height: 700, dpr });
    await ui.mount(null);
    await ui.set({ layers: { places: false } });
    // Close up, some lines cross the edge of the picture.
    await ui.page.evaluate(() => map.camera(1));
    await ui.frames();
    return ui.page.evaluate(async () => {
      const { width, height, data } = await window.trailLines(),
        scale = width / 390,
        out = { scale, left: 1e9, right: 0, top: 1e9, bottom: 0, area: 0 };
      for (let i = 3; i < data.length; i += 4) {
        if (!data[i]) continue;
        out.area += data[i] / 255 / scale ** 2;
        if (data[i] < 128) continue;
        const x = (((i - 3) / 4) % width) / scale,
          y = Math.floor((i - 3) / 4 / width) / scale;
        out.left = Math.min(out.left, x);
        out.right = Math.max(out.right, x);
        out.top = Math.min(out.top, y);
        out.bottom = Math.max(out.bottom, y);
      }
      return out;
    });
  };
  const plain = await drawn(1),
    sharp = await drawn(3);
  assert.ok(plain.area > 500, "there are lines");
  // The ground goes up to 2 pixels, and its lines are painted with it.
  assert.deepEqual([plain.scale, sharp.scale], [1, 2]);
  for (const side of ["left", "right", "top", "bottom"])
    assert.ok(
      Math.abs(plain[side] - sharp[side]) < 1.5,
      `${side}: ${plain[side]} and ${sharp[side]}`,
    );
  assert.ok(Math.abs(sharp.area / plain.area - 1) < 0.04, "the same width");
});

test("the outline of the terrain is smooth against the sky", async (t) => {
  const ui = await openPage(t, { width: 900, height: 600, card: true });
  await ui.page.evaluate(async () => {
    const raw = resort();
    Object.assign(raw.mountain.cameras[0], {
      target: [0, 0],
      elevation_m: 900,
      eye: [2600, 60, 1900],
    });
    window.map = mountSkiMap(document.querySelector("#host"), raw);
    await map.ready;
    map.set({
      time: "Night",
      weather: "Clear",
      layers: { trees: false, places: false, lifts: false, trails: false },
    });
  });
  await groundOnly(ui.page);
  await ui.frames();
  const { data, width, height } = await ui.shot("outline");
  const light = (x, y) => {
    const i = 4 * (y * width + x);
    return data[i] + data[i + 1] + data[i + 2];
  };
  // On both sides of the hill, dark mountains far away meet a pale sky. A hard
  // edge steps from one to the other. A smooth one has a tone between them
  // wherever it crosses a pixel, which is in most columns.
  let edges = 0,
    between = 0;
  for (let x = 0; x < width; x++) {
    if (Math.abs(x - width / 2) < 200) continue;
    let y = Math.round(height / 2);
    while (y < height - 8 && light(x, y) - light(x, y + 3) < 250) y++;
    if (y === height - 8) continue;
    edges++;
    const above = light(x, y - 1),
      below = light(x, y + 4);
    const soft = [0, 1, 2, 3].some((k) => {
      const share = (light(x, y + k) - below) / (above - below);
      return share > 0.12 && share < 0.88;
    });
    if (soft) between++;
  }
  assert.ok(edges > 300, edges + " columns show the outline");
  assert.ok(between > edges * 0.3, `${between} of ${edges} edges are soft`);
  assert.deepEqual(ui.errors, []);
});

for (const size of ["desktop", "phone"])
  test(
    "a lift card on a " + size + " says when an open lift closes",
    async (t) => {
      const ui = await openPage(t, sizes[size]),
        card = ui.$("#feature"),
        select = async (id) => {
          await ui.page.evaluate((id) => map.select(id), id);
          return (await card.innerText()).replace(/\s+/g, " ");
        };
      await ui.page.evaluate(async () => {
        window.map = mountSkiMap(
          document.querySelector("#host"),
          resort({ operations: undefined }),
        );
        await map.ready;
        map.operations({
          fetchedAt: new Date().toISOString(),
          source: "Testberg",
          today: {
            lifts: {
              bubble: { open: true, wait_min: 6, closes: "16:00" },
              cabin: { open: true, closes: "21:30" },
              bar: { open: true },
              tram: { open: false, closes: "16:00" },
              cabin2: { open: true, closes: "<b>late</b>" },
            },
            closedTrails: [],
            unreportedTrails: [],
          },
        });
      });
      assert.match(
        await select("bubble"),
        /6-person bubble chair.*Open · 6 min wait · Closes 4:00 PM/,
      );
      // The card stays inside the screen, and its status on one line.
      const { width } = ui.page.viewportSize(),
        box = await card.boundingBox(),
        line = await card.locator("em.open").boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= width, JSON.stringify(box));
      assert.ok(line.height < 24, JSON.stringify(line));
      if (proof)
        await ui.page.screenshot({ path: `${proof}/closing-time-${size}.png` });
      assert.match(await select("cabin"), /Open · Closes 9:30 PM/);
      for (const id of ["bar", "cabin2"]) {
        const text = await select(id);
        assert.match(text, /Open/);
        assert.doesNotMatch(text, /closes|late/i, id);
      }
      const tram = await select("tram");
      assert.match(tram, /60-person aerial tram.*Closed/);
      assert.doesNotMatch(tram, /closes|4:00/i);
      // Nobody reported on this one.
      assert.doesNotMatch(await select("old"), /closes/i);
      // Nor on the day before.
      await ui.page.evaluate(() => map.set({ previous: true }));
      assert.doesNotMatch(await select("bubble"), /closes|wait/i);
      assert.deepEqual(ui.errors, []);
    },
  );

for (const size of ["desktop", "phone"])
  test(
    "a card on a " + size + " says what is scheduled, on hold or partly open",
    async (t) => {
      const ui = await openPage(t, sizes[size]),
        card = ui.$("#feature"),
        select = async (id) => {
          await ui.page.evaluate((id) => map.select(id), id);
          return (await card.innerText()).replace(/\s+/g, " ");
        };
      await ui.page.evaluate(async () => {
        window.map = mountSkiMap(
          document.querySelector("#host"),
          resort({ operations: undefined }),
        );
        await map.ready;
        map.operations({
          fetchedAt: new Date().toISOString(),
          source: "Testberg",
          today: {
            lifts: { cabin: { open: true }, tram: { open: false } },
            closedTrails: ["t2"],
            unreportedTrails: ["t1", "t3"],
            states: { bubble: "scheduled", old: "hold", t3: "partial" },
          },
        });
      });
      const { width } = ui.page.viewportSize(),
        colorOf = (line) => line.evaluate((e) => getComputedStyle(e).color);
      await select("tram");
      const closed = await colorOf(card.locator("em"));
      for (const [id, words] of [
        ["bubble", "Scheduled to open"],
        ["old", "On hold"],
        ["t3", "Partly open"],
      ]) {
        const text = await select(id);
        assert.match(text, new RegExp(words), id);
        assert.doesNotMatch(text, /status not reported|closed/i, id);
        // It looks like what is closed.
        const line = card.locator("em");
        assert.equal(await line.innerText(), words);
        assert.equal(await colorOf(line), closed);
        const box = await card.boundingBox();
        assert.ok(
          box.x >= 0 && box.x + box.width <= width,
          JSON.stringify(box),
        );
        if (proof)
          await ui.page.screenshot({
            path: `${proof}/state-${id}-${size}.png`,
          });
      }
      // What is closed or missing keeps its words.
      assert.match(await select("tram"), /Closed/);
      assert.match(await select("t1"), /Status not reported/);
      assert.match(await select("cabin"), /Open/);
      // Nobody closed it, so the button does not say so.
      assert.match(await select("t3"), /Show this run/);
      assert.match(await select("t2"), /Show closed runs/);
      // The numbers count neither as open, and call neither of them missing.
      const panel = (await ui.$("#conditions").textContent()).replace(
        /\s+/g,
        " ",
      );
      assert.match(panel, /3 ?\/ ?5 trails open/i);
      assert.match(panel, /1 ?\/ ?4 lifts open/i);
      assert.match(panel, /not reported.*1 trail, 3 lifts/i);
      // Search says the same.
      await ui.click("Find");
      const results = ui.$("#results");
      await ui.page.getByRole("searchbox").fill("orange");
      assert.match(await results.innerText(), /Scheduled to open/);
      await ui.page.getByRole("searchbox").fill("middle");
      assert.match(await results.innerText(), /Partly open/);
      assert.deepEqual(ui.errors, []);
    },
  );

test("the panel starts with what is open, and never names the light", async (t) => {
  const ui = await openPage(t, sizes.desktop),
    panel = ui.$("#conditions"),
    text = async () => (await panel.innerText()).replace(/\s+/g, " ");
  await ui.page.evaluate(async () => {
    window.map = mountSkiMap(
      document.querySelector("#host"),
      resort({ operations: undefined }),
    );
    await map.ready;
  });
  // Without a report there are only totals, and nothing claims to be open.
  assert.match(await text(), /6 trails 7 lifts ≈ ?\d+ acres/i);
  assert.doesNotMatch(await text(), /open/i);
  const acres = ui.$("#stats [title]");
  assert.match(await acres.getAttribute("title"), /estimate/i);
  for (const time of ["Morning", "Midday", "Golden Hour", "Alpenglow"]) {
    await ui.set({ time, weather: "Clear" });
    assert.doesNotMatch(await text(), new RegExp(time, "i"));
    assert.match(await text(), /Clear/);
  }
  const use = (today) =>
    ui.page.evaluate(
      (today) =>
        map.operations({
          fetchedAt: new Date().toISOString(),
          source: "Testberg",
          today: {
            lifts: {
              bubble: { open: true, wait_min: 19 },
              cabin: { open: true, wait_min: 4 },
              tram: { open: false },
            },
            closedTrails: ["t2"],
            unreportedTrails: ["t6"],
            ...today,
          },
        }),
      today,
    );
  // The resort's own acres stand as they are.
  await use({ openAcres: 1229, totalAcres: 3360 });
  assert.match(
    await text(),
    /4 ?\/ ?5 trails open 2 ?\/ ?3 lifts open 1,229 ?\/ ?3,360 acres open/i,
  );
  assert.doesNotMatch(await text(), /≈/);
  // Only a reported wait says anything about crowds.
  assert.match(await text(), /longest reported wait 19 min · orange six/i);
  await use({ lifts: { bubble: { open: true } } });
  assert.match(await text(), /≈ ?\d+ ?\/ ?\d+ acres open/i);
  assert.doesNotMatch(await text(), /wait|busy|crowd|quiet/i);
  assert.deepEqual(ui.errors, []);
});

test("the numbers on a phone keep clear of the button that folds them", async (t) => {
  const ui = await openPage(t, sizes.phone);
  await ui.mount(null);
  await ui.page.evaluate(() =>
    map.operations({
      fetchedAt: new Date().toISOString(),
      source: "Testberg",
      today: {
        lifts: { cabin: { open: true } },
        closedTrails: [],
        unreportedTrails: [],
        openAcres: 13348,
        totalAcres: 13500,
      },
    }),
  );
  await expandReport(ui);
  const button = await ui.$("#fold").boundingBox();
  for (const number of await ui.$("#stats b").all()) {
    const { x, y, width } = await number.boundingBox();
    assert.ok(x + width <= button.x || y >= button.y + button.height);
  }
  assert.deepEqual(ui.errors, []);
});

test("one line on a phone starts with the open trails, once somebody reports them", async (t) => {
  const ui = await openPage(t, sizes.phone),
    line = ui.$("#chip");
  await ui.page.evaluate(async () => {
    window.map = mountSkiMap(
      document.querySelector("#host"),
      resort({ operations: undefined }),
    );
    await map.ready;
  });
  assert.doesNotMatch(await line.innerText(), /trails/);
  await ui.page.evaluate(() =>
    map.operations({
      fetchedAt: new Date().toISOString(),
      source: "Testberg",
      today: { lifts: {}, closedTrails: ["t2"], unreportedTrails: ["t6"] },
    }),
  );
  assert.match(await line.innerText(), /^4\/5 trails · Snapshot · 20–28°F · /);
  assert.deepEqual(ui.errors, []);
});

test("nothing explains the colors over the map, and Layers does", async (t) => {
  for (const size of ["desktop", "phone"]) {
    const ui = await openPage(t, sizes[size]),
      key = ui.$("#key");
    await ui.mount(null);
    assert.ok(await key.isHidden(), size);
    await ui.click("Layers");
    assert.match(
      (await key.innerText()).replace(/\s+/g, " "),
      /Easy.*Intermediate.*Advanced.*Expert.*Glade/,
    );
    await ui.shot(`legend ${size}`);
    assert.deepEqual(ui.errors, []);
  }
});

test("the legend explains the backcountry lines only while they show", async (t) => {
  const ui = await openPage(t, sizes.desktop);
  const { page, $, click } = ui;
  await ui.mount(null);
  const legend = () => $("#key").innerText();
  await click("Layers");
  assert.doesNotMatch(await legend(), /Backcountry/);
  await click("Backcountry");
  assert.match(await legend(), /Expert[\s\S]*Backcountry/);
  // The routes stay when the trails go, and so does their entry.
  await page.evaluate(() => map.set({ layers: { trails: false } }));
  assert.match(await legend(), /Backcountry/);
  assert.doesNotMatch(await legend(), /Expert/);
  await click("Backcountry");
  assert.ok(await $("#key").isHidden());
  assert.deepEqual(ui.errors, []);
});

test("a hill without backcountry offers no trace of it", async (t) => {
  const ui = await openPage(t, sizes.desktop);
  const { page, $, click } = ui;
  const raw = resort();
  raw.mountain.backcountry = { available: false, because: [] };
  // A host cannot switch it on either.
  await ui.mount(raw, { layers: { backcountry: true, tracks: true } });
  assert.ok(await $("#backcountry").isHidden());
  assert.ok(await $("#terrain").isHidden());
  assert.equal((await ui.trace())[amber] ?? 0, 0);
  await click("Layers");
  assert.doesNotMatch(await $("#options").innerText(), /Backcountry|Logging/);
  await click("Find");
  await page.getByRole("searchbox").fill("Far Traverse");
  assert.match(await $("#results").innerText(), /No matches/);
  assert.deepEqual(ui.errors, []);
});

for (const size of ["desktop", "phone"])
  test(`a visitor's own notes are marked as private everywhere on ${size}`, async (t) => {
    const ui = await openPage(t, sizes[size]),
      { page, $, click } = ui,
      card = $("#feature"),
      badge = /private · this device only/i;
    // A note that the visitor wrote on the day that `mountHistory` calls yesterday.
    await page.evaluate(() => {
      const { mountain } = resort();
      localStorage.setItem(
        "open-ski-maps:" + mountain.id + ":notes",
        JSON.stringify([
          {
            id: "mine",
            targetType: "lift",
            targetId: "bubble",
            category: "tip",
            title: "Sit on the left",
            body: "Out of the wind.",
            author: "Anonymous",
            createdAt: "2026-12-26T17:00:00Z",
          },
        ]),
      );
    });
    await mountHistory(ui);

    if (sizes[size].touch) await click("Layers");
    await click("Drop personal note");
    assert.match(await $("#dropHint").innerText(), /personal note/i);
    const { width, height } = sizes[size];
    await page.mouse.click(width / 2, height * 0.6);
    const dialog = page.getByRole("dialog", { name: "Add personal note" });
    assert.match(await dialog.innerText(), /on this device only/i);
    await dialog.getByLabel("Title").fill("Meet here");
    await dialog.getByRole("textbox", { name: "Note" }).fill("At noon.");
    await ui.shot(`personal note dialog ${size}`);
    await click("Save note");
    assert.match(await card.innerText(), /personal note/i);
    assert.match(await card.innerText(), badge);
    assert.doesNotMatch(await card.innerText(), /community|map note/i);
    await ui.shot(`personal note ${size}`);
    await click("Dismiss");

    await click("Find");
    await page.getByRole("searchbox").fill("Meet here");
    assert.match(await $("#results").innerText(), /personal note/i);
    await click("Find");

    // Beside the notes of the resort
    await click("Previous Day");
    await expandReport(ui);
    const day = $("#dayNotes li").filter({ hasText: "Sit on the left" });
    assert.match(await day.innerText(), badge);
    await page.evaluate(() => map.select("bubble"));
    await click("Delete");
    await click("Confirm delete");
    assert.equal(await day.count(), 0);

    // A note that comes with the map is for everyone.
    await page.evaluate(() => map.select("b2"));
    assert.match(await card.innerText(), /Crosses private land/);
    assert.match(await card.innerText(), /curated/i);
    assert.doesNotMatch(await card.innerText(), badge);
    assert.deepEqual(ui.errors, []);
  });

test("a note cannot open a feature of a hill without backcountry", async (t) => {
  const ui = await openPage(t, sizes.desktop),
    raw = computed();
  raw.mountain.backcountry = { available: false, because: [] };
  await ui.mount(raw);
  for (const id of ["b2", "corridor-1"])
    assert.equal(await ui.page.evaluate((id) => map.select(id), id), false);
  assert.equal(await ui.$("#feature").innerText(), "");
  assert.deepEqual(ui.errors, []);
});
test("Backcountry survives a lost graphics context", async (t) => {
  const ui = await above(t, sizes.desktop),
    { page, frames } = ui;
  await ui.set({ layers: { trees: true } });
  await ui.click("Backcountry");
  await frames();
  // Open ground that is a hike out, and dense woods.
  const spots = [
    [970, 570],
    [820, 250],
  ];
  const look = async (name) => {
    const shot = await ui.shot(name);
    return spots.flatMap((spot) => colorAt(shot, ...spot));
  };
  const before = await look("before a lost context");
  await page.evaluate(async () => {
    const canvas = document
        .querySelector("#host")
        .firstElementChild.shadowRoot.querySelector("#map"),
      lost = canvas.getContext("webgl2").getExtension("WEBGL_lose_context"),
      back = new Promise((r) =>
        canvas.addEventListener("webglcontextrestored", r, { once: true }),
      );
    lost.loseContext();
    await new Promise((r) => setTimeout(r, 100));
    lost.restoreContext();
    await back;
  });
  await page.waitForTimeout(1500);
  const after = await look("after a lost context");
  before.forEach((v, i) => assert.ok(Math.abs(v - after[i]) < 8, `${after}`));
});

/** The average color of the ground around a place on the map. */
const colorAt = (shot, x, y, r = 14) => {
  const sum = [0, 0, 0];
  for (let j = y - r; j <= y + r; j++)
    for (let i = x - r; i <= x + r; i++)
      for (let c = 0; c < 3; c++)
        sum[c] += shot.data[4 * (j * shot.width + i) + c];
  return sum.map((v) => v / (2 * r + 1) ** 2);
};
/** The invented resort from straight above, with north up. */
async function above(t, setup, change = {}) {
  const ui = await openPage(t, setup),
    raw = computed();
  raw.mountain.cameras = [
    { name: "Above", target: [0, 0], eye: [0, 7000, 1], width_m: 4400 },
  ];
  Object.assign(raw, change);
  await ui.mount(raw, setup.options);
  await ui.set({ time: "Midday", weather: "Clear", layers: { trees: false } });
  return ui;
}
for (const size of ["desktop", "phone", "relief"])
  test(
    "Backcountry tints hike zones and tree density on " + size,
    async (t) => {
      const ui = await above(t, sizes[size]),
        { page, $, click, frames } = ui,
        { width, height } = sizes[size],
        // West is the hike in, east the hike out. North is dense, south open.
        wide = Math.min(width, height) * 0.3,
        [west, middle, east] = [-1, 0, 1].map((k) =>
          Math.round(width / 2 + k * wide),
        ),
        // Clear of the labels, the bar and the map buttons.
        row = Math.round(height / 2 + wide * (size === "phone" ? -0.75 : 0.45));
      const look = async (name) => {
        await frames();
        const shot = await ui.shot(size + " navigation " + name);
        return (x) => colorAt(shot, x, row);
      };
      const warmth = ([r, , b]) => r / b;
      const plain = await look("off");
      assert.ok(await $("#terrain").isHidden());
      await click("Backcountry");
      await click("Mapped routes");
      await click("Ski lines");
      await click("Tree density");
      const zones = await look("zones");
      assert.ok(warmth(zones(west)) > warmth(plain(west)) * 1.15, "amber");
      assert.ok(warmth(zones(east)) > warmth(plain(east)) * 1.15, "red");
      // Red ground has much less green than amber ground.
      const [amberRed, amberGreen] = zones(west),
        [red, green] = zones(east);
      assert.ok(green / red < (amberGreen / amberRed) * 0.9);
      // Beyond what a glide reaches there is no way out either, and it shows.
      const edge = Math.round(width / 2 + (east - width / 2) * 1.22);
      if (size === "desktop")
        assert.ok(warmth(zones(edge)) > warmth(plain(edge)) * 1.12, "far red");
      const clear = zones(middle);
      plain(middle).forEach((v, i) => assert.ok(Math.abs(v - clear[i]) < 6));
      await click("Hike zones");
      const off = await look("nothing");
      plain(west).forEach((v, i) => assert.ok(Math.abs(v - off(west)[i]) < 6));
      // Leaving the view takes everything with it, and coming back restores it.
      await click("Hike zones");
      await click("Backcountry");
      assert.ok(await $("#terrain").isHidden());
      const left = await look("left");
      plain(east).forEach((v, i) => assert.ok(Math.abs(v - left(east)[i]) < 6));
      await click("Backcountry");
      assert.equal(
        await page
          .getByRole("button", { name: "Hike zones" })
          .getAttribute("aria-pressed"),
        "true",
      );
      assert.equal(
        await page
          .getByRole("button", { name: "Tree density" })
          .getAttribute("aria-pressed"),
        "false",
      );
      assert.deepEqual(ui.errors, []);
    },
  );

/** Color as lightness and two hues, where distance follows what people see. */
function perceived([r, g, b]) {
  const [lr, lg, lb] = [r, g, b].map((v) =>
      v > 10.3 ? ((v / 255 + 0.055) / 1.055) ** 2.4 : v / 255 / 12.92,
    ),
    f = (v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116),
    x = f((0.4124 * lr + 0.3576 * lg + 0.1805 * lb) / 0.9505),
    y = f(0.2126 * lr + 0.7152 * lg + 0.0722 * lb),
    z = f((0.0193 * lr + 0.1192 * lg + 0.9505 * lb) / 1.089);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
for (const size of ["desktop", "relief"])
  test(`hike zones stand out from clear snow in any light on ${size}`, async (t) => {
    const { width, height } = sizes[size],
      ui = await above(t, sizes[size], { roads: { features: [] } }),
      wide = height * 0.3,
      row = Math.round(height / 2 + wide * 0.45);
    await ui.click("Backcountry");
    for (const chip of ["Mapped routes", "Ski lines", "Tree density"])
      await ui.click(chip);
    for (const time of [
      "Morning",
      "Midday",
      "Golden Hour",
      "Alpenglow",
      "Night",
    ]) {
      await ui.set({ time, weather: "Clear" });
      await ui.frames();
      await ui.frames();
      const shot = await ui.shot(`zones ${size} ${time}`),
        [hikeIn, clear, hikeOut] = [-1, 0, 1].map((k) =>
          perceived(colorAt(shot, Math.round(width / 2 + k * wide), row)),
        ),
        apart = (a, b) => Math.hypot(...a.map((v, i) => v - b[i])),
        // How far a color leans toward the red and amber of a warning.
        warm = ([, a, b]) => Math.max(0, a) + Math.max(0, b);
      const seen = `${time}: ${[hikeIn, clear, hikeOut].map((c) => c.map(Math.round))}`;
      assert.ok(apart(hikeOut, clear) > 28, "hike out at " + seen);
      assert.ok(apart(hikeIn, clear) > 20, "hike in at " + seen);
      assert.ok(apart(hikeIn, hikeOut) > 18, "each other at " + seen);
      assert.ok(warm(clear) < 0.45 * warm(hikeOut), "clear snow at " + seen);
    }
    // Without the zones, the sunset keeps its color.
    await ui.set({ time: "Alpenglow", weather: "Clear" });
    await ui.click("Backcountry");
    await ui.frames();
    const [r, g] = colorAt(
      await ui.shot(`sunset ${size}`),
      Math.round(width / 2),
      row,
    );
    assert.ok(r > 1.25 * g, "the sunset stays pink");
    assert.deepEqual(ui.errors, []);
  });

for (const size of ["desktop", "phone", "relief"])
  test(`Tree density leaves a cut run bare and lightens a glade on ${size}`, async (t) => {
    const box = [
      [-1150, -1550],
      [-450, -1550],
      [-450, -850],
      [-1150, -850],
      [-1150, -1550],
    ];
    // The whole north was measured as dense. A glade thins its west, a run that
    // winds back and forth clears a square in its east, and the middle stays.
    const winding = Array.from({ length: 71 }, (_, i) => i).flatMap((i) => {
      const row = -1550 + 10 * i,
        ends = [
          [450, row],
          [1150, row],
        ];
      return i % 2 ? ends.reverse() : ends;
    });
    const raw = computed();
    const ui = await above(t, sizes[size], {
        trails: {
          ...raw.trails,
          features: [
            {
              id: "glade",
              name: "Glade",
              difficulty: "advanced",
              glade: true,
              area: true,
              path: box,
            },
            {
              id: "winding",
              name: "Winding",
              difficulty: "easy",
              path: winding,
            },
          ],
        },
        lifts: { ...raw.lifts, features: [] },
        roads: { ...raw.roads, features: [] },
        streams: { ...raw.streams, features: [] },
      }),
      { width, height } = sizes[size],
      scale = (Math.min(width, height) * 0.3) / 1400,
      look = async (name) => {
        await ui.frames();
        const shot = await ui.shot(`${size} density ${name}`);
        return [-800, 0, 800].map((x) =>
          perceived(
            colorAt(
              shot,
              Math.round(width / 2 + x * scale),
              Math.round(height / 2 - 1200 * scale),
              8,
            ),
          ),
        );
      };
    const apart = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
    await ui.set({ layers: { trails: false } });
    const plain = await look("off");
    await ui.click("Backcountry");
    for (const chip of ["Hike zones", "Mapped routes", "Ski lines"])
      await ui.click(chip);
    const [glade, dense, run] = await look("on"),
      seen = JSON.stringify({ plain, glade, dense, run });
    assert.ok(apart(run, plain[2]) < 3, "a cut run stays snow " + seen);
    assert.ok(apart(dense, plain[1]) > 25, "dense woods show " + seen);
    assert.ok(apart(glade, plain[0]) > 8, "the glade shows " + seen);
    // Compare what the layer darkens, because slopes differ in light.
    const darker = [glade, dense].map((c, i) => plain[i][0] - c[0]);
    assert.ok(darker[0] < darker[1] - 10, "and is lighter than woods " + seen);
    if (size !== "relief")
      // The trees hide the ground, so they carry the tint too, also in the
      // shader that cuts them away from steep ground.
      for (const steepness of [false, true]) {
        const wood = {};
        for (const density of [false, true]) {
          await ui.set({ layers: { trees: true, steepness, density } });
          wood[density] = await look(`trees ${steepness} ${density}`);
        }
        const [thin, thick, bare] = wood.true.map((c, i) =>
            apart(c, wood.false[i]),
          ),
          told = JSON.stringify({ steepness, thin, thick, bare });
        assert.ok(thick > 4, "trees of dense woods have a tint " + told);
        assert.ok(thin > 4, "and those of a glade " + told);
        assert.ok(bare < 3, "a cut run has none " + told);
        assert.ok(wood.true[0][0] > wood.true[1][0] + 15, "glades are lighter");
      }
    assert.deepEqual(ui.errors, []);
  });

test("a map without computed ski lines offers no button for them", async (t) => {
  const raw = computed();
  raw.navigation.corridors = [];
  const ui = await openPage(t, sizes.desktop),
    { page, $, click } = ui;
  await ui.mount(raw);
  await click("Backcountry");
  for (const chip of ["Hike zones", "Tree density", "Mapped routes"])
    assert.ok(await page.getByRole("button", { name: chip }).isVisible(), chip);
  assert.equal(
    await page.getByRole("button", { name: "Ski lines" }).count(),
    0,
  );
  assert.doesNotMatch(await $("#terrain").innerText(), /corridor/i);
  await click("Layers");
  assert.equal(
    await page.getByRole("switch", { name: /ski lines/i }).count(),
    0,
  );
  await page.getByRole("switch", { name: /^Hike zones/ }).click();
  assert.doesNotMatch(await $("#terrain").innerText(), /hike out|corridor/i);
  assert.deepEqual(ui.errors, []);
});

test("the Backcountry bar explains the layers that show, and only those", async (t) => {
  const ui = await above(t, sizes.desktop),
    { $, click } = ui,
    legend = () => $("#terrain").innerText();
  await click("Backcountry");
  for (const words of [
    /Hike in, glide out/,
    /Hike out/,
    /Cut-back line/,
    /No tint inside the map: glide in and out/,
    /Computed terrain corridors \(canopy \+ slope\)/,
    /Estimated way up on foot/,
    /Gladed/,
    /not patrolled/i,
    /avalanche/i,
  ])
    assert.match(await legend(), words);
  await click("Hike zones");
  assert.doesNotMatch(await legend(), /Cut-back line|Hike out/);
  await click("Ski lines");
  assert.doesNotMatch(await legend(), /Computed terrain corridors|way up/);
  // The same choices, in the Layers panel.
  await click("Layers");
  const control = ui.page.getByRole("switch", { name: /^Hike zones/ });
  assert.equal(await control.isChecked(), false);
  await control.click();
  assert.match(await legend(), /Cut-back line/);
  assert.deepEqual(ui.errors, []);
});

/** How many pixels show the color of logging roads. Few lie fully in a dot. */
const roadsDrawn = async (ui) => {
  await ui.frames();
  const wanted = sand.split(",").map(Number);
  return Object.entries(await ui.trace()).reduce((n, [key, count]) => {
    const color = key.split(",").map(Number);
    return color[3] > 128 &&
      wanted.slice(0, 3).every((v, k) => Math.abs(v - color[k]) < 12)
      ? n + count
      : n;
  }, 0);
};
for (const size of ["desktop", "phone", "relief"])
  test(
    "logging roads wait for their button in Backcountry and leave with it on " +
      size,
    async (t) => {
      const ui = await above(t, sizes[size]),
        { page, $, click } = ui,
        road = page.getByRole("button", { name: "Logging roads", exact: true }),
        key = async () => {
          const button = page.getByRole("button", { name: "Key", exact: true });
          if (
            (await button.isVisible()) &&
            (await button.getAttribute("aria-expanded")) === "false"
          )
            await button.click();
          return $("#meaning").innerText();
        };
      assert.equal(await roadsDrawn(ui), 0);
      await click("Backcountry");
      assert.equal(await road.getAttribute("aria-pressed"), "false");
      assert.equal(await roadsDrawn(ui), 0);
      assert.doesNotMatch(await key(), /logging roads/i);
      await ui.shot("roads off " + size);

      await road.click();
      assert.equal(await road.getAttribute("aria-pressed"), "true");
      assert.ok((await roadsDrawn(ui)) > 5);
      assert.match(await key(), /logging roads/i);
      await ui.shot("roads on " + size);

      await click("Backcountry");
      assert.ok(await $("#terrain").isHidden());
      assert.equal(await roadsDrawn(ui), 0);
      await click("Layers");
      assert.equal(
        await page.getByRole("switch", { name: /^Logging roads/ }).isChecked(),
        false,
      );
      assert.deepEqual(ui.errors, []);
    },
  );

test("switching on logging roads in Layers opens Backcountry with them alone", async (t) => {
  const ui = await above(t, sizes.desktop),
    { page, $, click } = ui;
  await click("Layers");
  await page.getByRole("switch", { name: /^Logging roads/ }).click();
  assert.equal(await $("#backcountry").getAttribute("aria-pressed"), "true");
  assert.ok((await roadsDrawn(ui)) > 5);
  for (const [chip, on] of [
    ["Logging roads", "true"],
    ["Hike zones", "false"],
    ["Ski lines", "false"],
    ["Mapped routes", "false"],
  ])
    assert.equal(
      await page
        .getByRole("button", { name: chip, exact: true })
        .getAttribute("aria-pressed"),
      on,
      chip,
    );
  // Both controls say the same.
  await click("Logging roads");
  assert.equal(
    await page.getByRole("switch", { name: /^Logging roads/ }).isChecked(),
    false,
  );
  assert.equal(await roadsDrawn(ui), 0);
  assert.deepEqual(ui.errors, []);
});

test("finding a logging road opens Backcountry and draws it", async (t) => {
  const ui = await above(t, sizes.desktop),
    { page, $, click } = ui,
    // The color of a line whose card is open.
    chosen = "255,248,206,255";
  await ui.find("Forest track");
  assert.match(await $("#feature").innerText(), /Forest track/);
  assert.equal(await $("#backcountry").getAttribute("aria-pressed"), "true");
  // An open card takes the place of the bar.
  await click("Dismiss");
  assert.equal(
    await page
      .getByRole("button", { name: "Logging roads", exact: true })
      .getAttribute("aria-pressed"),
    "true",
  );
  assert.ok((await roadsDrawn(ui)) > 5);
  // Leaving Backcountry takes the card of the road away too.
  await ui.find("Forest track");
  await ui.frames();
  assert.ok((await ui.trace())[chosen] > 5);
  await click("Backcountry");
  assert.equal(await $("#feature").innerText(), "");
  assert.equal(await roadsDrawn(ui), 0);
  assert.equal((await ui.trace())[chosen] ?? 0, 0);
  assert.deepEqual(ui.errors, []);
});

test("a map without logging roads offers no button for them", async (t) => {
  const { backcountry } = computed();
  backcountry.features = backcountry.features.filter((f) => f.kind !== "track");
  const ui = await above(t, sizes.desktop, { backcountry }),
    { page, $, click } = ui;
  await click("Backcountry");
  assert.ok(await page.getByRole("button", { name: "Ski lines" }).isVisible());
  await click("Layers");
  assert.doesNotMatch(await $("#terrain").innerText(), /logging/i);
  assert.doesNotMatch(await $("#options").innerText(), /logging/i);
  assert.deepEqual(ui.errors, []);
});

test("Backcountry without computed layers closes once nothing in it shows", async (t) => {
  const ui = await openPage(t, sizes.desktop),
    { page, $, click } = ui,
    pressed = () => $("#backcountry").getAttribute("aria-pressed"),
    routes = page.getByRole("switch", { name: "Backcountry routes" }),
    roads = page.getByRole("switch", { name: /^Logging roads/ }),
    raw = resort();
  raw.mountain.cameras = [
    { name: "Above", target: [0, 0], eye: [0, 7000, 1], width_m: 4400 },
  ];
  await ui.mount(raw);
  // Where other lines meet, a pixel can have the color of a road.
  const before = await roadsDrawn(ui);
  await click("Backcountry");
  await click("Layers");
  assert.ok(await routes.isChecked());
  assert.equal(await roads.isChecked(), false);
  await roads.click();
  await routes.click();
  assert.equal(await pressed(), "true");
  assert.ok((await roadsDrawn(ui)) > before + 5);
  await roads.click();
  assert.equal(await pressed(), "false");
  assert.equal(await roadsDrawn(ui), before);
  // It opens again as it first did, not empty.
  await click("Backcountry");
  assert.ok(await routes.isChecked());
  assert.equal(await roads.isChecked(), false);
  assert.deepEqual(ui.errors, []);
});

test("a computed line says what it is, and what nobody has checked", async (t) => {
  const ui = await above(t, sizes.desktop),
    { page, $, click } = ui;
  // Selecting it opens the layer that holds it.
  assert.ok(await page.evaluate(() => map.select("corridor-1")));
  const card = await $("#feature").innerText();
  assert.match(card, /Computed terrain corridor \(canopy \+ slope\)/i);
  assert.match(card, /394 ft drop/);
  assert.match(card, /24° average · 33° steepest/);
  assert.match(card, /climb/);
  assert.match(
    card,
    /dotted.*estimated way up, 0\.\d+ mi long and up to 27° steep/i,
  );
  assert.match(card, /avalanche/);
  assert.match(card, /not (a )?(run|patrolled)/i);
  assert.doesNotMatch(card, /\bopen\b/i);
  assert.equal(await $("#backcountry").getAttribute("aria-pressed"), "true");
  await click("Full");
  await click("Dismiss");
  await click("Find");
  await page.getByRole("searchbox").fill("computed");
  assert.match(await $("#results").innerText(), /No matches/);
  assert.deepEqual(ui.errors, []);
});

test("a tap in Backcountry tells whether there is a way out", async (t) => {
  const ui = await above(t, sizes.desktop),
    { page, $, click } = ui,
    { width, height } = sizes.desktop,
    x = (k) => width / 2 + k * height * 0.3,
    y = height * 0.6;
  await page.mouse.click(x(1), y);
  assert.doesNotMatch(await $("output").innerText(), /way out/i);
  await click("Backcountry");
  for (const [k, words] of [
    [-1, /way out\s*hike in first/i],
    [0, /way out\s*glide/i],
    [1, /way out\s*hike out/i],
  ]) {
    await page.mouse.click(x(k), y);
    assert.match(await $("output").innerText(), words);
  }
  // No glide goes over a cliff, whatever the ground around it allows.
  await page.evaluate(async () => {
    const pack = await map.ready;
    pack.flags.fill(8);
  });
  await page.mouse.click(x(0), y);
  assert.match(await $("output").innerText(), /way out\s*cliff/i);
  assert.deepEqual(ui.errors, []);
});

/** Avalanche.org answers from here, with one forecast that is hours old. */
async function avalanches(page, change = {}) {
  const at = (hours) =>
    new Date(NOON + hours * 3600000).toISOString().slice(0, 19) + "Z";
  const service = avalancheOrg([
    {
      id: 1,
      center: "Test Range",
      name: "Middle Zone",
      bounds: [-74, 45, -72, 47],
      issued: at(-5),
      expires: at(19),
      level: 3,
      bands: [1, 2, 3],
      ...change,
    },
  ]);
  await page.route("https://api.avalanche.org/**", (route) =>
    route.fulfill({
      json: service.reply(route.request().url()),
      headers: { "access-control-allow-origin": "*" },
    }),
  );
  return service;
}
/** The invented resort in the United States, where a center may cover it. */
async function forecasted(t, setup, change) {
  const ui = await openPage(t, setup),
    service = await avalanches(ui.page, change),
    raw = computed();
  raw.mountain.country = "US";
  await ui.mount(raw, { avalanche: true, ...setup.options });
  return { ...ui, service, card: ui.$("#avalanche") };
}
for (const size of ["desktop", "phone", "relief"])
  test(
    "Backcountry leads with the avalanche forecast on " + size,
    async (t) => {
      const ui = await forecasted(t, sizes[size]),
        { page, click, card, service } = ui;
      // Most visits never open Backcountry, so nothing is asked before that.
      assert.deepEqual(service.calls, []);
      await click("Backcountry");
      await card.getByText("Upper").waitFor();
      // A phone keeps who issued it, and when, behind Key.
      if (size === "phone") await click("Key");
      const text = await card.innerText();
      for (const words of [
        /3\s*Considerable/,
        /avalanche danger/i,
        /Upper\s*3\s*Middle\s*2\s*Lower\s*1/,
        /Test Range Avalanche Center/,
        /Issued/,
        /expires/,
      ])
        assert.match(text, words);
      assert.equal(
        await card.getAttribute("href"),
        "https://example.org/forecast/1",
      );
      await ui.shot(size + " avalanche");
      // It is about today, and leaves with the view.
      await page.evaluate(() => map.set({ previous: true }));
      assert.ok(await card.isHidden());
      await page.evaluate(() => map.set({ previous: false }));
      assert.ok(await card.isVisible());
      await click("Backcountry");
      assert.ok(await card.isHidden());
      assert.deepEqual(ui.errors, []);
    },
  );
test("a slow answer about elevation bands does not hold up the rating", async (t) => {
  const ui = await forecasted(t, sizes.desktop);
  let answer;
  await ui.page.route(/avalanche_center_id/, async (route) => {
    await new Promise((r) => (answer = r));
    await route.fallback();
  });
  await ui.click("Backcountry");
  await ui.card.waitFor({ timeout: 3000 });
  assert.match(await ui.card.innerText(), /Considerable/);
  assert.doesNotMatch(await ui.card.innerText(), /Upper/);
  answer();
  await ui.card.getByText("Upper").waitFor();
  assert.deepEqual(ui.errors, []);
});
test("without a current rating the card only leads to the center", async (t) => {
  const ui = await forecasted(t, sizes.phone, {
    level: undefined,
    bands: undefined,
  });
  await ui.click("Backcountry");
  await ui.card.waitFor();
  const text = await ui.card.innerText();
  assert.match(text, /No current danger rating/);
  assert.doesNotMatch(text, /Low|Moderate|Considerable|High|Extreme|Upper/);
  assert.deepEqual(ui.errors, []);
});
test("outside every forecast zone Backcountry has no avalanche card", async (t) => {
  const ui = await forecasted(t, sizes.desktop, { bounds: [10, 45, 12, 47] });
  const answered = ui.page.waitForResponse(/map-layer/);
  await ui.click("Backcountry");
  await answered;
  // Long enough for a card to show, if there was one.
  await ui.page.waitForTimeout(500);
  assert.ok(await ui.card.isHidden());
  assert.match(
    await ui.$("#terrain").innerText(),
    /No avalanche forecast shown/,
  );
  assert.deepEqual(ui.errors, []);
});

for (const [width, height, least] of [
  [412, 915, 75],
  [390, 844, 75],
  [375, 553, 60],
  [360, 640, 62],
])
  test(`the avalanche forecast leaves a ${width}×${height} phone its mountain`, async (t) => {
    const ui = await openPage(t, { width, height, touch: true, dpr: 3 }),
      { page, $, click } = ui;
    await avalanches(page);
    await mountFull(ui, { avalanche: true }, "US");
    await click("Backcountry");
    const card = $("#avalanche");
    await card.getByText("Upper").waitFor();
    await page.waitForTimeout(400);
    await ui.shot(`avalanche ${width}`);
    const { open, problems } = await layout(page);
    assert.deepEqual(problems, []);
    assert.ok(open >= least, open.toFixed(1) + "% is open");
    const row = await Promise.all(
      ["Upper", "Lower"].map((text) => card.getByText(text).boundingBox()),
    );
    assert.equal(row[0].y, row[1].y, "the bands share one line");
    assert.match(
      await card.innerText(),
      /3\s*Considerable avalanche danger\s*Upper\s*3\s*Middle\s*2\s*Lower\s*1\s*Forecast/,
    );
    // Who issued it and when is one tap away.
    await click("Key");
    assert.match(
      await card.innerText(),
      /Test Range Avalanche Center[\s\S]*Issued [\s\S]*expires/,
    );
    await ui.shot(`avalanche key ${width}`);
    assert.deepEqual((await layout(page)).problems, []);
    assert.deepEqual(ui.errors, []);
  });

test("the Backcountry bar fits every screen and covers no control", async (t) => {
  for (const setup of [
    sizes.desktop,
    { width: 1280, height: 800 },
    { width: 1100, height: 900 },
    { width: 1024, height: 700 },
    { width: 900, height: 900 },
    { width: 820, height: 1180, touch: true },
    { width: 760, height: 820 },
    sizes.phone,
    { width: 360, height: 640, touch: true },
    { width: 375, height: 553, touch: true },
    { width: 844, height: 390, touch: true },
    { width: 568, height: 320, touch: true },
  ]) {
    const ui = await forecasted(t, setup),
      { page, $, click } = ui,
      name = setup.width + "x" + setup.height;
    await click("Backcountry");
    await ui.card.waitFor();
    // The bar is at its largest with everything on.
    await click("Logging roads");
    await ui.shot("bar " + name);
    const bar = await $("#terrain").boundingBox();
    assert.ok(bar.x >= 0 && bar.x + bar.width <= setup.width, name);
    assert.ok(bar.y >= 0 && bar.y + bar.height <= setup.height, name);
    for (const s of [
      "#tools",
      "#conditions",
      "header nav",
      "#backcountry",
      "output",
      "#clock",
    ]) {
      if (!(await $(s).count()) || !(await $(s).isVisible())) continue;
      const b = await $(s).boundingBox();
      assert.ok(
        b.x >= bar.x + bar.width ||
          b.x + b.width <= bar.x ||
          b.y >= bar.y + bar.height ||
          b.y + b.height <= bar.y,
        s + " on " + name,
      );
    }
    // Nothing in the forecast is cut off.
    for (const part of await ui.card.locator("> :visible").all()) {
      const b = await part.boundingBox();
      // Some only group others, and have no place of their own.
      if (!b) continue;
      assert.ok(
        b.x >= bar.x &&
          b.x + b.width <= bar.x + bar.width &&
          b.y >= bar.y &&
          b.y + b.height <= bar.y + bar.height,
        (await part.innerText()) + " on " + name,
      );
    }
    // A small map folds the key away, and a tap brings it back.
    const key = page.getByRole("button", { name: "Key", exact: true });
    if (await key.isVisible()) {
      assert.ok(await $("#meaning").isHidden(), name);
      await key.click();
    }
    assert.match(await $("#meaning").innerText(), /Cut-back line/);
    for (const chip of [
      "Hike zones",
      "Ski lines",
      "Tree density",
      "Logging roads",
      "Steepness",
    ])
      await page.getByRole("button", { name: chip }).click();
    // Only a small map scrolls the row. Elsewhere every button shows.
    if (setup.width > 700 && setup.height > 610)
      for (const button of await $("#terrain .chips button").all()) {
        const b = await button.boundingBox();
        assert.ok(
          b.x >= bar.x && b.x + b.width <= bar.x + bar.width,
          (await button.innerText()) + " on " + name,
        );
      }
    assert.deepEqual(ui.errors, []);
  }
});

test("Escape closes a panel and gives the keyboard back to its button", async (t) => {
  const ui = await openPage(t, sizes.desktop);
  const { page, $ } = ui;
  await ui.mount(null);
  for (const [name, panel] of [
    ["Find", "#search"],
    ["Layers", "#options"],
    ["Camera", "#cameras"],
  ]) {
    const button = page.getByRole("button", { name, exact: true });
    assert.equal(await button.getAttribute("aria-expanded"), "false");
    await button.click();
    assert.equal(await button.getAttribute("aria-expanded"), "true");
    await $(panel).locator("button, input").first().focus();
    await page.keyboard.press("Escape");
    assert.ok(await $(panel).isHidden());
    assert.ok(
      await button.evaluate((b) => b.getRootNode().activeElement === b),
      name,
    );
  }
  assert.deepEqual(ui.errors, []);
});

test("a report that was kept says when, and one from another day is not shown", async (t) => {
  const ui = await openPage(t, sizes.desktop);
  const { page, $ } = ui;
  const HOUR = 3600000,
    now = Date.parse("2026-12-27T15:20:00Z");
  await mountHistory(
    ui,
    {},
    {
      savedWeather: {
        at: now - HOUR / 12,
        value: {
          today: {
            time: new Date(now - HOUR / 12).toISOString(),
            cloud: 90,
            snowing: false,
            wet: false,
            fog: false,
            summit: { temp: 11, wind: 12, snow: 3, low: 5, high: 15 },
            base: { temp: 21, wind: 4, snow: 1, low: 15, high: 25 },
          },
          previous: {
            time: new Date(now - 24 * HOUR).toISOString(),
            cloud: 90,
            snowing: false,
            wet: false,
            fog: false,
            summit: { temp: 11, wind: 12, snow: 3, low: 5, high: 15 },
            base: { temp: 21, wind: 4, snow: 1, low: 15, high: 25 },
          },
        },
      },
    },
  );
  assert.match(await $("#conditions .stamp").innerText(), /^Saved .*\d:\d\d/);
  assert.match(await $("#readings").innerText(), /11°F/);
  const shown = await page.evaluate(
    (at) =>
      map.operations(
        {
          fetchedAt: new Date(at).toISOString(),
          source: "Testers",
          today: { lifts: {}, closedTrails: [], unreportedTrails: [] },
        },
        { saved: true },
      ),
    now - 30 * HOUR,
  );
  assert.equal(shown, false);
  assert.match(await $("#ask").innerText(), /saved .* report is too old/);
  assert.doesNotMatch(await $("#stats").innerText(), /open/);
  assert.deepEqual(ui.errors, []);
});

test("the folded line never shows a kept trail count without its time", async (t) => {
  const ui = await openPage(t, sizes.phone);
  await mountHistory(ui);
  await ui.page.evaluate(() =>
    map.operations(
      {
        fetchedAt: "2026-12-27T13:05:00Z",
        source: "Testers",
        today: { lifts: {}, closedTrails: [], unreportedTrails: [] },
      },
      { saved: true },
    ),
  );
  const line = await ui.$("#chip").innerText();
  assert.match(line, /trails · Saved \d+:05/);
  assert.deepEqual(ui.errors, []);
});

/** Draw what `build` makes in the page, and return the pixels. */
async function drawn(t, build) {
  const ui = await openPage(t, { width: 400, height: 300 });
  const made = await ui.page.evaluate(
    async ([code]) => {
      const T = await import("/node_modules/three/build/three.module.js");
      const renderer = new T.WebGLRenderer({ antialias: false });
      renderer.setSize(400, 300);
      const target = new T.WebGLRenderTarget(400, 300),
        out = [];
      for (const { scene, camera } of await new Function(
        "T",
        `return (${code})(T)`,
      )(T)) {
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
        const pixels = new Uint8Array(400 * 300 * 4);
        renderer.readRenderTargetPixels(target, 0, 0, 400, 300, pixels);
        out.push(Array.from(pixels));
      }
      renderer.dispose();
      return out;
    },
    [String(build)],
  );
  assert.deepEqual(ui.errors, []);
  return made;
}
const levels = (pixels, k) => pixels.filter((_, i) => i % 4 === k);

test("ground tiles have the surface, slopes and shadow depth of one mesh", async (t) => {
  const [slopes, slopesOfOne, depth, depthOfOne] = await drawn(t, async (T) => {
    const [{ groundTiles, placeGround }, tiles] = await Promise.all([
      import("/engine/ground.js"),
      import("/engine/tiles.js"),
    ]);
    const n = 48,
      size = n + 1,
      spacing = 10,
      unit = 0.25,
      heights = new Uint16Array(size * size).map((_, k) => {
        const [i, j] = [k % size, Math.floor(k / size)];
        return (
          400 + 160 * Math.sin(i * 0.25) + 120 * Math.cos(j * 0.35) + 4 * i
        );
      });
    const camera = new T.PerspectiveCamera(50, 4 / 3, 250, 900);
    camera.position.set(130, 520, 380);
    camera.lookAt(0, 100, 0);
    // Near enough to all heights that an even mesh looks the same.
    const mesh = tiles.cut({
        heights,
        size,
        unit,
        tile: 24,
        root: 8,
        most: Infinity,
        least: 0.05,
      }),
      g = new T.PlaneGeometry(n * spacing, n * spacing, n, n).rotateX(
        -Math.PI / 2,
      ),
      p = g.attributes.position;
    for (let k = 0; k < p.count; k++) p.setY(k, heights[k] * unit);
    g.computeVertexNormals();
    const [nx, ny, nz] = [0, 1, 2].map((axis) =>
        Float32Array.from(heights, (_, k) =>
          g.attributes.normal.getComponent(k, axis),
        ),
      ),
      level = Float32Array.from(heights);
    tiles.spread(mesh, [level, nx, ny, nz]);
    const drawn = tiles.drawnLevels(mesh, level, [unit, 0]),
      ground = { spacing, rise: drawn.rise },
      parts = groundTiles(tiles.tilesOf(mesh, drawn, { nx, nz }, spacing));
    return [T.MeshNormalMaterial, T.MeshDepthMaterial].flatMap((Material) => {
      const placed = new Material();
      placed.onBeforeCompile = (s) => placeGround(s, ground);
      return [
        [parts, placed],
        [[g], new Material()],
      ].map(([shapes, material]) => {
        const scene = new T.Scene();
        for (const shape of shapes) scene.add(new T.Mesh(shape, material));
        return { scene, camera };
      });
    });
  });
  for (const [a, b] of [
    [slopes, slopesOfOne],
    [depth, depthOfOne],
  ]) {
    const off = a.filter((v, i) => Math.abs(v - b[i]) > 2).length;
    assert.ok(off < a.length * 0.0005, off + " values differ");
    assert.ok(new Set(levels(b, 0)).size > 50, "the picture has shades");
  }
});

test("a cable shows its color and thickness, and a carpet lies flat", async (t) => {
  const [thin, thick, close, carpet, above] = await drawn(t, async (T) => {
    const { haulRopes } = await import("/engine/lift-cables.js");
    const { liftLight } = await import("/engine/lift-light.js");
    const ropes = (cables) => haulRopes(cables, liftLight());
    // One pixel is 0.1 m, from any distance.
    const look = (...from) => {
      const camera = new T.OrthographicCamera(-20, 20, 15, -15, 1, 5000);
      camera.position.set(...from);
      camera.lookAt(0, 0, 0);
      return camera;
    };
    return [
      [1, look(0, 0, 2000)],
      [5, look(0, 0, 2000)],
      [5, look(0, 0, 60)],
      [5, look(0, 0, 2000), true],
      [5, look(0, 2000, 0), true],
    ].map(([thickness, camera, carpet = false]) => {
      const path = { carpet, lift: { archetype: "carpet" } },
        { mesh, style } = ropes([
          { a: new T.Vector3(-9, 0, 0), b: new T.Vector3(9, 0, 0), path },
        ]);
      style(path, new T.Color(0, 0.25, 1), thickness);
      const scene = new T.Scene();
      scene.add(mesh);
      return { scene, camera };
    });
  });
  const near = (pixels, wanted) => {
    let n = 0;
    for (let i = 0; i < pixels.length; i += 4)
      if (pixels[i + 2]) {
        n++;
        assert.deepEqual(pixels.slice(i, i + 3), [0, 64, 255]);
      }
    const area = n / 100;
    assert.ok(Math.abs(area - wanted) < wanted * 0.15, area + " m²");
  };
  near(thin, 18);
  near(thick, 18 * 5);
  // It narrows to the size of its grips when the camera is close.
  near(close, 18 * 5 * 0.15);
  // Carpets are 6 m wide and 2 m high, and keep their size.
  near(carpet, 18 * 2);
  near(above, 18 * 6);
});

test("a trail line lies where the camera sees its run", async (t) => {
  const ui = await openPage(t, { width: 900, height: 700 });
  await ui.page.evaluate(async () => {
    const raw = resort();
    raw.trails.features = [
      { ...raw.trails.features[0], path: [[0, -500], [0, 300]] },
    ]; // prettier-ignore
    raw.operations.today.closedTrails = [];
    // From straight above, a little south so that north stays up.
    raw.mountain.cameras[0] = {
      ...raw.mountain.cameras[0],
      target: [0, 0],
      eye: [0, 6000, 6],
      layers: [],
    };
    window.map = mountSkiMap(document.querySelector("#host"), raw);
    await map.ready;
    map.set({ layers: { lifts: false, places: false } });
  });
  await ui.frames();
  const { left, right, top, bottom } = await ui.page.evaluate(async () => {
    const { width, data } = await window.trailLines(),
      xs = [],
      ys = [];
    for (let i = 3; i < data.length; i += 4)
      if (data[i] > 128) {
        xs.push(((i - 3) / 4) % width);
        ys.push(Math.floor((i - 3) / 4 / width));
      }
    return {
      left: Math.min(...xs),
      right: Math.max(...xs),
      top: Math.min(...ys),
      bottom: Math.max(...ys),
    };
  });
  // Both ends are within 300 m of the height that the camera looks at.
  const perMeter = 700 / (2 * 6000 * 1.0 * Math.tan((18 * Math.PI) / 180));
  assert.ok(Math.abs((left + right) / 2 - 450) < 4, `${left} to ${right}`);
  assert.ok(right - left < 12);
  for (const [found, meters] of [
    [top, -500],
    [bottom, 300],
  ]) {
    const wanted = 350 + meters * perMeter;
    assert.ok(
      Math.abs(found - wanted) < 6 + Math.abs(meters * perMeter) * 0.08,
      `${found} is not ${wanted}`,
    );
  }
  assert.deepEqual(ui.errors, []);
});

test("nearby exits keep distinct search results without stacking labels", async (t) => {
  const ui = await openPage(t, sizes.phone);
  await ui.page.evaluate(async () => {
    const raw = resort();
    raw.backcountry.features = [0, 1].map((n) => ({
      id: "gate-" + n,
      name: "Boundary gate " + n,
      kind: "exit",
      point: [n * 8, 0],
      featured: true,
    }));
    window.map = mountSkiMap(document.querySelector("#host"), raw, {
      renderer: "2d",
    });
    await map.ready;
  });
  await ui.click("Backcountry");
  await ui.frames();
  assert.equal(await ui.$("#markers button:visible").count(), 1);
  await ui.click("Find");
  await ui.page.getByRole("searchbox").fill("Boundary gate");
  assert.equal(await ui.$("#results button").count(), 2);
});

test("a corrected grooming report changes near snow and working machines, never distant snow", async (t) => {
  const ui = await openPage(t, { width: 900, height: 600 });
  await ui.page.evaluate(async () => {
    const raw = resort();
    raw.trails.features[0].path = [
      [400, 300],
      [400, 700],
    ];
    Object.assign(raw.mountain.cameras[0], {
      target: [400, 444],
      eye: [42, 37, 24],
    });
    raw.mountain.cameras[1].eye = [1500, 2100, 2700];
    window.map = mountSkiMap(document.querySelector("#host"), raw);
    await map.ready;
    window.stamp = new Date().toISOString();
  });
  await groundOnly(ui.page);
  await ui.shaped();
  async function compare(time, far = false) {
    await ui.page.evaluate(
      ([time, far]) => {
        map.set({
          time,
          weather: "Clear",
          layers: { lifts: false, trees: false, trails: false, places: false },
        });
        if (far) map.camera(1);
      },
      [time, far],
    );
    const shot = async (list) => {
      assert.ok(
        await ui.page.evaluate(
          (groomedTrails) =>
            map.operations({
              fetchedAt: stamp,
              today: { lifts: {}, closedTrails: [], groomedTrails },
            }),
          list,
        ),
      );
      await ui.frames();
      await ui.frames();
      return ui.shot(
        time + (far ? " far" : " near") + (list.length ? " groomed" : " bare"),
      );
    };
    const a = await shot(["t1"]),
      b = await shot([]);
    // Ridges are up to 100 levels darker than snow, and a machine more.
    return [differing(a, b, 3), differing(a, b, 110)];
  }
  const [ribs, bright] = await compare("Midday");
  assert.ok(ribs > 250, "visible corduroy: " + ribs);
  assert.ok(bright < 100, "no machine: " + bright);
  for (const time of ["Night", "Morning"]) {
    const [, machine] = await compare(time);
    assert.ok(machine > 120, time + " machine pixels: " + machine);
  }
  assert.deepEqual(await compare("Midday", true), [0, 0]);
  assert.deepEqual(ui.errors, []);
});

/** Mounts a resort with a straight run and one camera for each distance to it. */
async function mountRun(
  ui,
  distances,
  { woods = false, track = false, low = false, stray = false, turns = [] } = {},
) {
  await ui.page.evaluate(
    async ([distances, woods, track, low, stray, turns]) => {
      const { encodeGrid } = await import("/engine/pack.js"),
        raw = resort(),
        path = [
          [400, 100],
          [400, 800],
        ];
      raw.trails.features = [{ ...raw.trails.features[0], path }];
      if (track)
        raw.backcountry.features = [
          { id: "road", name: "Work road", kind: "track", path },
        ];
      // Specks of canopy, 8 m wide, here and there.
      if (!woods)
        raw.grids.canopy = encodeGrid(
          new Uint8Array(1024 ** 2).map((_, k) =>
            stray && (k % 1024) % 7 < 2 && (k >> 10) % 7 < 2 ? 2 : 0,
          ),
          1024,
        );
      raw.mountain.cameras = distances.map((d, k) => {
        const turn = ((turns[k] ?? 0) * Math.PI) / 180,
          [x, z] = [0.75 * d, 0.28 * d];
        return {
          name: d + " m",
          target: [400, 444],
          eye: [
            x * Math.cos(turn) - z * Math.sin(turn),
            (low ? 0.3 : 0.6) * d,
            x * Math.sin(turn) + z * Math.cos(turn),
          ],
        };
      });
      window.map = mountSkiMap(document.querySelector("#host"), raw);
      await map.ready;
      map.set({
        time: "Midday",
        weather: "Clear",
        layers: { lifts: false, trees: false, trails: false, places: false },
      });
    },
    [distances, woods, track, low, stray, turns],
  );
  await groundOnly(ui.page);
  await ui.shaped();
  /** A picture from one of the distances, with or without a groomed run. */
  return async (camera, groomed) => {
    await ui.page.evaluate(
      ([camera, groomed]) => {
        map.camera(camera);
        map.operations({
          fetchedAt: new Date().toISOString(),
          today: {
            lifts: {},
            closedTrails: [],
            groomedTrails: groomed ? ["t1"] : [],
          },
        });
      },
      [camera, groomed],
    );
    await ui.frames();
    await ui.frames();
    return ui.shot(
      `run ${distances[camera]} m ${groomed ? "groomed" : "bare"}${woods ? " woods" : ""}${track ? " track" : ""}`,
    );
  };
}

test("corduroy covers a cleared run from close up to mid distance, and stays out of the woods", async (t) => {
  const size = { width: 900, height: 600 },
    distances = [150, 600, 900, 3000];
  const measure = async (options) => {
    const ui = await openPage(t, size),
      shot = await mountRun(ui, distances, options),
      seen = [];
    for (let i = 0; i < distances.length; i++)
      seen.push(differing(await shot(i, true), await shot(i, false), 7));
    assert.deepEqual(ui.errors, []);
    return seen;
  };
  const [close, mid, far, distant] = await measure();
  assert.ok(close > 100000, "at 150 m: " + close);
  assert.ok(mid > 25000, "at 600 m: " + mid);
  assert.ok(far > 10000, "at 900 m: " + far);
  assert.equal(distant, 0);
  // Trees leave a strip of 16 m here.
  const [narrow] = await measure({ woods: true });
  assert.ok(narrow > 5000, "in the woods: " + narrow);
  assert.ok(narrow < close * 0.6, `${narrow} in the woods, ${close} outside`);
  // Snowcats groom a work road that is a ski run in winter.
  assert.deepEqual(await measure({ track: true }), [close, mid, far, distant]);
});

test("a groomed run is skied out through the day, first in its middle, until machines come at night", async (t) => {
  const ui = await openPage(t, {
    width: 900,
    height: 600,
  });
  // Right above a run that goes straight down the picture.
  await ui.page.evaluate(async () => {
    const { encodeGrid } = await import("/engine/pack.js"),
      raw = resort({ operations: undefined });
    raw.trails.features = [
      {
        ...raw.trails.features[0],
        path: [
          [400, 100],
          [400, 800],
        ],
      },
    ];
    raw.grids.canopy = encodeGrid(new Uint8Array(1024 ** 2), 1024);
    raw.mountain.nightSkiing = { available: false, source: "fixture" };
    raw.mountain.cameras[0] = {
      ...raw.mountain.cameras[0],
      target: [400, 444],
      eye: [0, 150, 1],
      layers: [],
    };
    window.map = mountSkiMap(document.querySelector("#host"), raw);
    await map.ready;
    map.set({
      previous: true,
      weather: "Clear",
      layers: { lifts: false, trees: false, trails: false, places: false },
    });
    window.groom = (on) => {
      const day = {
        lifts: {},
        closedTrails: [],
        unreportedTrails: [],
        groomedTrails: on ? ["t1"] : [],
      };
      const at = new Date(Date.now() - 86400000);
      return map.operations({
        fetchedAt: new Date().toISOString(),
        source: "Testberg",
        today: day,
        previousDay: {
          date: new Intl.DateTimeFormat("en-CA", {
            timeZone: raw.mountain.timezone,
          }).format(at),
          snapshots: [{ ...day, at: at.toISOString() }],
        },
      });
    };
  });
  await groundOnly(ui.page);
  await ui.shaped();
  /** How much machines changed the snow, in the middle and along both edges. */
  const look = async (minutes) => {
    await ui.set({ minutes });
    const shots = [];
    for (const on of [true, false]) {
      assert.ok(await ui.page.evaluate((on) => groom(on), on));
      await ui.frames();
      await ui.frames();
      shots.push(await ui.shot(`worn ${minutes} ${on ? "groomed" : "bare"}`));
    }
    const [groomed, bare] = shots,
      strength = (from, to) => {
        let sum = 0,
          n = 0;
        for (let y = 100; y < 500; y++)
          for (let x = 0; x < 900; x++) {
            // 600 pixels show about 98 m.
            const aside = Math.abs(x - 450) / 6.1;
            if (aside < from || aside >= to) continue;
            const at = 4 * (y * 900 + x);
            sum += Math.abs(groomed.data[at] - bare.data[at]);
            n++;
          }
        return sum / n;
      };
    return { middle: strength(0, 8), edge: strength(17, 23) };
  };
  const opening = await look(510),
    midday = await look(750),
    end = await look(930),
    late = await look(1380);
  t.diagnostic(JSON.stringify({ opening, midday, end, late }));
  assert.ok(opening.middle > 10 && opening.edge > 10, "fresh over its width");
  assert.ok(midday.middle < 0.8 * opening.middle, "softer at midday");
  assert.ok(end.middle < 0.5 * opening.middle, "skied out at the end");
  assert.ok(end.middle < 0.8 * midday.middle, "and more than at midday");
  // Few people ski along the trees.
  for (const later of [midday, end])
    assert.ok(
      later.edge / opening.edge > 1.2 * (later.middle / opening.middle),
      "the edge lasts longer",
    );
  assert.ok(late.middle > 5 && late.edge > 5, "machines were there at night");
  assert.deepEqual(ui.errors, []);
});

test("corduroy has fine grooves close up", async (t) => {
  const ui = await openPage(t, { width: 900, height: 600 }),
    shot = await mountRun(ui, [35, 300]);
  await ui.set({ time: "Morning" });
  /** How often a line down the picture turns from brighter to darker or back. */
  const turns = ({ data, width }) => {
    let count = 0;
    for (let x = 300; x < 600; x += 10) {
      let [low, high, up] = [255, 0, null];
      for (let y = 150; y < 450; y++) {
        const v = data[4 * (y * width + x)];
        low = Math.min(low, v);
        high = Math.max(high, v);
        if (up !== true && v > low + 5)
          [up, high, count] = [true, v, count + 1];
        else if (up !== false && v < high - 5)
          [up, low, count] = [false, v, count + 1];
      }
    }
    return count / 30;
  };
  const [groomed, bare] = [turns(await shot(0, true)), turns(await shot(0, false))], // prettier-ignore
    far = await shot(1, true);
  t.diagnostic(JSON.stringify({ groomed, bare, far: turns(far) }));
  assert.ok(groomed > 1.4 * bare, `${groomed} edges, and ${bare} without`);
  assert.deepEqual(ui.errors, []);
});

test("a few stray trees leave corduroy whole", async (t) => {
  const seen = [];
  for (const stray of [false, true]) {
    const ui = await openPage(t, { width: 900, height: 600 }),
      shot = await mountRun(ui, [150], { stray });
    seen.push(differing(await shot(0, true), await shot(0, false), 7));
    assert.deepEqual(ui.errors, []);
  }
  const [clean, strewn] = seen;
  assert.ok(strewn > clean * 0.97, `${strewn} of ${clean} pixels`);
});

test("corduroy keeps to the ground along a flight and after a lost graphics context", async (t) => {
  const ui = await openPage(t, { width: 900, height: 600 }),
    { page } = ui;
  // One long run over the hill, with a stop every 500 m.
  const stops = [-1100, -600, -100, 400, 900, 400, -600];
  await page.evaluate(async (stops) => {
    const { encodeGrid } = await import("/engine/pack.js"),
      raw = resort();
    raw.trails.features = [
      {
        ...raw.trails.features[0],
        path: [
          [-1700, -1500],
          [0, -300],
          [1700, 700],
        ],
      },
    ];
    raw.grids.canopy = encodeGrid(new Uint8Array(1024 ** 2), 1024);
    raw.mountain.cameras = stops.map((x, i) => ({
      name: "Stop " + i,
      target: [x, -300 + (x < 0 ? 0.7059 : 0.5882) * x],
      eye: [-190, 150, 120],
    }));
    window.map = mountSkiMap(document.querySelector("#host"), raw);
    await map.ready;
    map.set({
      time: "Midday",
      weather: "Clear",
      layers: { lifts: false, trees: false, trails: false, places: false },
    });
    window.groom = (on) =>
      map.operations({
        fetchedAt: new Date().toISOString(),
        today: {
          lifts: {},
          closedTrails: [],
          groomedTrails: on ? ["t1"] : [],
        },
      });
    groom(true);
  }, stops);
  await groundOnly(page);
  await ui.shaped();
  const look = async (name) => {
    await ui.frames();
    await ui.frames();
    return ui.shot("flight " + name);
  };
  const flown = [];
  for (const i of stops.keys()) {
    await page.evaluate((i) => map.camera(i), i);
    flown.push(await look("stop " + i));
  }
  for (const i of stops.keys()) {
    await page.evaluate((i) => map.camera(i), i);
    await page.evaluate(() => groom(false));
    const bare = await look("bare " + i);
    // A new report paints everything again.
    await page.evaluate(() => groom(true));
    const fresh = await look("fresh " + i);
    assert.ok(differing(fresh, bare, 7) > 20000, "corduroy at stop " + i);
    assert.equal(differing(fresh, flown[i], 2), 0, "after flying to stop " + i);
  }
  await page.evaluate(async () => {
    const canvas = document
        .querySelector("#host")
        .firstElementChild.shadowRoot.querySelector("#map"),
      lose = canvas.getContext("webgl2").getExtension("WEBGL_lose_context"),
      event = (name) =>
        new Promise((r) => canvas.addEventListener(name, r, { once: true }));
    const lost = event("webglcontextlost");
    lose.loseContext();
    await lost;
    await new Promise((r) => setTimeout(r, 100));
    const back = event("webglcontextrestored");
    lose.restoreContext();
    await back;
  });
  await ui.frames();
  await ui.frames();
  assert.ok(
    differing(await look("restored"), flown.at(-1), 12) < 2700,
    "corduroy comes back",
  );
  assert.deepEqual(ui.errors, []);
});

test("corduroy fades with distance and sinks into fog", async (t) => {
  const ui = await openPage(t, { width: 900, height: 600 }),
    shot = await mountRun(ui, [600, 1900], { low: true });
  const count = async (camera, limit) =>
    differing(await shot(camera, true), await shot(camera, false), limit);
  const near = await count(0, 7);
  assert.ok(near > 5000, "at 600 m: " + near);
  assert.equal(await count(1, 2), 0);
  await ui.set({ weather: "Fog" });
  const strong = await count(0, 25);
  await ui.set({ weather: "Clear" });
  const clear = await count(0, 25);
  assert.ok(strong < clear * 0.3, `${strong} in fog, ${clear} in clear air`);
  assert.deepEqual(ui.errors, []);
});

test("bare snow has texture and no hard-edged blocks when seen close", async (t) => {
  const ui = await openPage(t, { width: 900, height: 600 }),
    distances = [60, 150],
    shot = await mountRun(ui, distances);
  // Moonlit snow is far from white, so its texture shows best.
  await ui.set({ time: "Night" });
  for (const [i, distance] of distances.entries()) {
    const { data, width } = await shot(i, false);
    let steps = 0,
      blocky = 0,
      low = 255,
      high = 0;
    // The middle of the picture, on open snow.
    for (let y = 200; y < 400; y++)
      for (let x = 300; x < 600; x++) {
        const at = 4 * (y * width + x) + 1;
        low = Math.min(low, data[at]);
        high = Math.max(high, data[at]);
        // Texels of the small shapes would be flat, with a step at their edge.
        if (
          data[at] === data[at + 4] &&
          Math.abs(data[at + 8] - data[at + 4]) > 3
        )
          blocky++;
        // An edge has other snow on both sides. A crystal that glints has not.
        for (const on of [4, 4 * width])
          if (
            Math.abs(data[at + on] - data[at]) > 20 &&
            Math.abs(data[at + 3 * on] - data[at - 2 * on]) > 20
          )
            steps++;
      }
    assert.ok(high - low >= 12, `texture at ${distance} m: ${high - low}`);
    assert.ok(blocky < 900, `${blocky} flat blocks at ${distance} m`);
    // Ridges have sharp crests, but nothing is as sharp as an edge of a block.
    assert.ok(steps < 60, `${steps} hard steps at ${distance} m`);
  }
  assert.deepEqual(ui.errors, []);
});

/**
 * Mounts open ground, seen from above. `ground` and `flags` give the height in
 * meters and the warning flags at a place, and `trees` its canopy class. `runs`
 * are trails, whose lines stay hidden. Without any, no feature is on the map.
 */
async function mountGround(
  ui,
  { ground, flags, trees, eye = [0, 420, 60], at = [500, 500], runs = [] },
) {
  await ui.page.evaluate(
    async ([ground, flags, trees, eye, at, runs]) => {
      const { encodeGrid } = await import("/engine/pack.js"),
        read = (code) => (code ? (0, eval)(`(${code})`) : () => 0),
        raw = resort({}, { ground: read(ground), trees: read(trees) }),
        size = 401,
        warned = read(flags);
      raw.grids.hazards = encodeGrid(
        new Uint8Array(2 * size * size).map((_, k) =>
          k < size * size
            ? warned((k % size) * 10 - 2000, Math.floor(k / size) * 10 - 2000)
            : 0,
        ),
        size,
      );
      for (const list of [raw.trails, raw.lifts, raw.roads, raw.streams])
        list.features = [];
      raw.trails.features = runs.map((run) => ({
        name: run.id,
        difficulty: "expert",
        length_m: 900,
        drop_m: 600,
        maxSlope_deg: 45,
        ...run,
      }));
      raw.lodges.lodges = raw.lodges.places = raw.lodges.buildings = [];
      // No real pack has a status of its own.
      if (runs.length) raw.operations = undefined;
      else raw.operations.today.closedTrails = [];
      raw.mountain.cameras[0] = {
        ...raw.mountain.cameras[0],
        target: at,
        eye,
        layers: [],
      };
      window.map = mountSkiMap(document.querySelector("#host"), raw);
      await map.ready;
      map.set({ time: "Midday", weather: "Clear", layers: { trails: false } });
    },
    [ground, flags, trees, eye, at, runs].map((v) =>
      typeof v === "function" ? v.toString() : v,
    ),
  );
  await groundOnly(ui.page);
  await ui.shaped();
}
/** The share of a picture that is much darker than snow. */
const darkness = ({ data }, limit = 150) => {
  let n = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i + 1] < limit) n++;
  return (n * 4) / data.length;
};
/** The same for its columns from `left` up to `right`. */
const darkColumns = ({ data, width }, left, right) => {
  const inside = data.filter((_, k) => {
    const x = (k >> 2) % width;
    return x >= left && x < right;
  });
  // Rock is darker than the ridges of corduroy.
  return darkness({ data: inside }, 120);
};
/** Shows a report from now. Depths are in inches, and `today` may name runs. */
async function reportSnow(ui, [base, top = base], today = {}) {
  const shown = await ui.page.evaluate(
    ([base, top, today]) =>
      map.operations({
        fetchedAt: new Date().toISOString(),
        source: "Testberg",
        today: { lifts: {}, closedTrails: [], unreportedTrails: [], ...today },
        snow: { baseDepth_cm: base * 2.54, baseMax_cm: top * 2.54 },
      }),
    [base, top, today],
  );
  assert.equal(shown, true);
  await ui.frames();
}

test("steepness flags mark the ground only while their layer shows", async (t) => {
  const shots = [];
  for (const flags of [
    undefined,
    // Lone cells, and a block of them, on an even and gentle slope.
    (x, z) => ((x + z) % 70 === 0 ? 2 : x % 90 === 0 ? 1 : x > 520 ? 8 : 0),
  ]) {
    const ui = await openPage(t, { width: 900, height: 600 });
    await mountGround(ui, { ground: (x) => 600 + 0.3 * x, flags });
    const plain = await ui.shot("flags off " + !!flags);
    await ui.set({ layers: { steepness: true } });
    await ui.frames();
    shots.push([plain, await ui.shot("flags on " + !!flags)]);
    assert.deepEqual(ui.errors, []);
  }
  const [[clean, cleanOn], [flagged, warned]] = shots;
  assert.equal(differing(clean, flagged, 3), 0, "snow without the layer");
  assert.equal(differing(clean, cleanOn, 3), 0);
  assert.ok(differing(flagged, warned, 40) > 50000, "the layer shows them");
});

test("rock breaks through snow on a cliff, and not on a slope to ski", async (t) => {
  const look = async (name, ground, flags) => {
    const ui = await openPage(t, { width: 900, height: 600 });
    await mountGround(ui, { ground, flags });
    assert.deepEqual(ui.errors, []);
    return darkness(await ui.shot("rock " + name));
  };
  // 30 and 55 degrees.
  const slope = await look("slope", (x) => 1200 + 0.577 * x);
  // Only contour lines are dark.
  assert.ok(slope < 0.01, "rock on a slope: " + slope);
  const cliff = await look("cliff", (x) => 2900 + 1.43 * x);
  assert.ok(cliff > 0.35, "rock on a cliff: " + cliff);
  // Snow stays on the ledges.
  assert.ok(cliff < 0.98, "snow on a cliff: " + (1 - cliff));
  // The grid is too coarse for small cliffs. Where lidar found one on a slope of
  // 35 degrees, there is more rock.
  const steep = (x) => 1600 + 0.7 * x,
    [plain, lidar] = [
      await look("steep", steep),
      await look("lidar", steep, () => 8),
    ];
  assert.ok(lidar > plain + 0.1, `${lidar} with a cliff, ${plain} without`);
});

test("thin snow bares a slope that usually holds it, and deep snow fills a steeper one", async (t) => {
  const look = async (name, ground) => {
    const ui = await openPage(t, { width: 900, height: 600 }),
      rock = {};
    await mountGround(ui, { ground });
    rock.usual = darkness(await ui.shot(name + " without a report"));
    for (const [kind, inches] of Object.entries({ thin: 8, deep: 130 })) {
      await reportSnow(ui, [inches]);
      rock[kind] = darkness(await ui.shot(`${name} with ${kind} snow`));
    }
    // A report that ends takes its snow with it.
    await ui.page.evaluate(() => map.operations(null));
    await ui.frames();
    assert.equal(darkness(await ui.shot(name + " after it")), rock.usual);
    assert.deepEqual(ui.errors, []);
    return rock;
  };
  // 33 degrees.
  const slope = await look("slope", (x) => 1300 + 0.649 * x);
  assert.ok(slope.usual < 0.15, "rock in a usual winter: " + slope.usual);
  assert.ok(slope.thin > 0.35, "rock in thin snow: " + slope.thin);
  assert.ok(slope.deep < 0.01, "rock in deep snow: " + slope.deep);
  // 45 degrees.
  const face = await look("face", (x) => 2200 + x);
  assert.ok(face.usual > 0.35, "rock in a usual winter: " + face.usual);
  assert.ok(face.thin >= face.usual, "rock in thin snow: " + face.thin);
  assert.ok(face.deep < 0.1, "rock in deep snow: " + face.deep);
  // 60 degrees. No amount of snow hides a cliff.
  const cliff = await look("wall", (x) => 3700 + 1.732 * x);
  assert.ok(cliff.deep > 0.35, "rock on a cliff in deep snow: " + cliff.deep);
});

test("the foot of a mountain is barer than its top when the report says so", async (t) => {
  const rock = [];
  // The same slope of 39 degrees, at the base of the resort and at its summit.
  for (const ground of [
    (x) => Math.max(0, 75 + 0.81 * x),
    (x) => Math.max(0, 445 + 0.81 * x),
  ]) {
    const ui = await openPage(t, { width: 900, height: 600 });
    await mountGround(ui, { ground });
    await reportSnow(ui, [15, 100]);
    rock.push(darkness(await ui.shot("height " + rock.length)));
    assert.deepEqual(ui.errors, []);
  }
  const [foot, top] = rock;
  assert.ok(foot > top + 0.3, `${foot} at the foot, ${top} at the top`);
});

test("a steep run holds a strip of snow between walls of rock", async (t) => {
  const ui = await openPage(t, { width: 900, height: 600 });
  // 43 degrees, seen from in front. The run goes straight down in the middle.
  await mountGround(ui, {
    ground: (x) => 2100 + 0.93 * x,
    eye: [-330, 220, 0],
    runs: [
      {
        id: "chute",
        path: [
          [1000, 500],
          [0, 500],
        ],
      },
    ],
  });
  const look = async (name) => {
    const shot = await ui.shot("chute " + name);
    return {
      run: darkColumns(shot, 430, 470),
      walls: (darkColumns(shot, 50, 350) + darkColumns(shot, 550, 850)) / 2,
    };
  };
  const plain = await look("without a report");
  assert.ok(plain.walls > 0.3, "rock beside the run: " + plain.walls);
  assert.ok(plain.run < 0.1, "rock on the run: " + plain.run);

  await reportSnow(ui, [40]);
  const open = await look("open");
  assert.ok(open.walls > 0.3 && open.run < 0.1, JSON.stringify(open));
  // A closed one is barer, and the walls stay as they are.
  await reportSnow(ui, [40], { closedTrails: ["chute"] });
  const closed = await look("closed");
  assert.ok(closed.run > open.run + 0.1, JSON.stringify(closed));
  assert.equal(closed.walls, open.walls);
  // One that the report leaves out lacks no snow.
  await reportSnow(ui, [40], { unreportedTrails: ["chute"] });
  assert.deepEqual(await look("not reported"), open);

  // In a dry spell, rock also breaks through an open run, but not where
  // machines hold the snow.
  await reportSnow(ui, [5]);
  const dry = await look("dry");
  assert.ok(dry.run > open.run + 0.1, JSON.stringify(dry));
  assert.ok(dry.run < dry.walls, JSON.stringify(dry));
  await reportSnow(ui, [5], { groomedTrails: ["chute"] });
  const groomed = await look("groomed");
  assert.ok(groomed.run < 0.02, "rock on corduroy: " + groomed.run);
  assert.ok(groomed.walls > 0.5, "rock beside corduroy: " + groomed.walls);
  assert.deepEqual(ui.errors, []);
});

test("an open bowl holds snow inside its outline, and its walls stay bare", async (t) => {
  const ui = await openPage(t, { width: 900, height: 600 });
  // 43 degrees, seen from in front. The bowl fills the right half.
  await mountGround(ui, {
    ground: (x) => 2100 + 0.93 * x,
    eye: [-330, 220, 0],
    runs: [
      {
        id: "bowl",
        area: true,
        path: [
          [0, 500],
          [1000, 500],
          [1000, 900],
          [0, 900],
          [0, 500],
        ],
      },
    ],
  });
  const shot = await ui.shot("bowl"),
    sides = [darkColumns(shot, 50, 410), darkColumns(shot, 490, 850)],
    [bowl, wall] = sides.toSorted((a, b) => a - b);
  assert.ok(bowl < 0.1, "rock in the bowl: " + bowl);
  assert.ok(wall > 0.3, "rock beside it: " + wall);
  assert.deepEqual(ui.errors, []);
});

test("close snow shows every height of the grid, also those between the corners of the mesh", async (t) => {
  const shots = [];
  for (const ground of [
    (x) => 600 + 0.3 * x,
    (x) => 600 + 0.3 * x + (Math.abs(x / 10) % 4 === 1 ? 1.5 : 0),
  ]) {
    const ui = await openPage(t, { width: 900, height: 600 });
    await mountGround(ui, { ground });
    await ui.set({ time: "Golden Hour" });
    await ui.frames();
    shots.push(await ui.shot("bumps " + shots.length));
    assert.deepEqual(ui.errors, []);
  }
  const bumpy = differing(...shots, 4);
  assert.ok(bumpy > 50000, bumpy + " pixels");
});

test("a patch of thin trees puts no dark block on open snow", async (t) => {
  const shots = [];
  for (const trees of [
    undefined,
    // 12 m wide, where no tree happens to grow.
    (x, z) => +(Math.abs(x - 506) < 6 && Math.abs(z - 506) < 6),
  ]) {
    const ui = await openPage(t, { width: 900, height: 600 });
    await mountGround(ui, { ground: (x) => 600 + 0.2 * x, trees });
    shots.push(await ui.shot("patch " + !!trees));
    assert.deepEqual(ui.errors, []);
  }
  assert.ok(differing(...shots, 4) < 50, differing(...shots, 4) + " pixels");
});

/** The green of each pixel in part of a picture, and how finely it changes. */
function patch({ data, width }, [left, top, wide, high]) {
  const at = (x, y) => data[4 * ((top + y) * width + left + x) + 1];
  /** The mean step between pixels `gap` apart, where `counts` likes the first. */
  const contrast = (gap, counts = () => true) => {
    let sum = 0,
      n = 0;
    for (let y = 0; y < high - gap; y++)
      for (let x = 0; x < wide - gap; x++) {
        const here = at(x, y),
          [right, below] = [at(x + gap, y), at(x, y + gap)];
        if (![here, right, below].every(counts)) continue;
        sum += Math.abs(right - here) + Math.abs(below - here);
        n += 2;
      }
    return n && sum / n;
  };
  return { at, contrast, wide, high };
}

test("close snow has wind-blown relief of its own, and distant snow is calm", async (t) => {
  const ui = await openPage(t, { width: 900, height: 600 }),
    distances = [60, 150, 400, 3000],
    shot = await mountRun(ui, distances);
  const seen = [];
  for (const i of distances.keys()) {
    // At midday, contour lines cross the overview.
    if (distances[i] === 3000) await ui.set({ time: "Golden Hour" });
    const { contrast } = patch(await shot(i, false), [300, 200, 300, 200]);
    seen.push(contrast(distances[i] === 3000 ? 1 : 3));
  }
  const [hand, close, mid, distant] = seen;
  for (const [range, contrast] of [
    ["60 m", hand],
    ["150 m", close],
    ["400 m", mid],
  ])
    assert.ok(contrast > 1.2, `snow at ${range} changes by ${contrast}`);
  // Relief smaller than a pixel would shimmer while the map moves.
  assert.ok(distant < 1, "distant snow changes by " + distant);
  assert.deepEqual(ui.errors, []);
});

test("snow is about as sharp as the rock that it lies between", async (t) => {
  const ui = await openPage(t, { width: 900, height: 600 });
  // 42 degrees, where snow and rock share the slope.
  await mountGround(ui, { ground: (x) => 2100 - 0.9 * x, eye: [90, 170, 40] });
  const view = patch(await ui.shot("snow beside rock"), [150, 100, 600, 400]),
    snow = view.contrast(2, (v) => v > 185),
    rock = view.contrast(2, (v) => v < 150);
  assert.ok(rock > 0, "some rock shows");
  assert.ok(snow > rock * 0.2, `snow changes by ${snow}, rock by ${rock}`);
  assert.deepEqual(ui.errors, []);
});

test("woods end in a natural edge on the snow in every texture format", async (t) => {
  const shots = [];
  for (const [name, textures] of Object.entries({
    computer: undefined,
    phone: phoneTextures,
    plain: plainTextures,
  })) {
    const ui = await openPage(t, { width: 900, height: 600, textures });
    // The map's own border is a straight line, seen from above.
    await mountGround(ui, {
      ground: (x) => 600 + 0.1 * x,
      trees: (x) => (x > 502 ? 2 : 0),
      eye: [0, 150, 15],
    });
    await ui.set({ layers: { trees: true } });
    const shot = await ui.shot("edge of the woods " + name),
      meter = 900 / 146,
      // Where the dark floor begins in each row, in meters.
      edge = Array.from({ length: 560 }, (_, row) => {
        for (let x = 0, dark = 0; x < 900; x++) {
          dark = shot.data[4 * ((row + 20) * 900 + x)] < 120 ? dark + 1 : 0;
          if (dark === 4) return (x - 3) / meter;
        }
        return Infinity;
      });
    assert.ok(Math.max(...edge) < 146, "woods in every row");
    const sorted = edge.toSorted((a, b) => a - b),
      spread = sorted[504] - sorted[56];
    // One that follows the texels of the mask varies by less than 4 m.
    assert.ok(spread > 5, `${name}: the edge varies by ${spread} m`);
    assert.ok(spread < 16, `${name}: the edge varies by ${spread} m`);
    let straight = 0;
    for (let from = 0, k = 1; k < edge.length; k++) {
      while (Math.abs(edge[k] - edge[from]) > 0.5) from++;
      straight = Math.max(straight, (k - from) / meter);
    }
    assert.ok(straight < 9, `${name}: ${straight} m of straight edge`);
    shots.push(shot);
    assert.deepEqual(ui.errors, []);
  }
  const [computer, phone, plain] = shots;
  for (const [name, other] of Object.entries({ phone, plain })) {
    const share = differing(computer, other, 24) / (900 * 600);
    assert.ok(share < 0.01, `${share} differs on ${name}`);
  }
});

test("the forest floor fades into the snow and is never black, in every texture format", async (t) => {
  for (const [name, textures] of Object.entries({
    computer: undefined,
    phone: phoneTextures,
    plain: plainTextures,
  })) {
    const ui = await openPage(t, { width: 900, height: 600, textures });
    await ui.page.evaluate(() => {
      window.scenes = [];
      window.__THREE_DEVTOOLS__ = new EventTarget();
      window.__THREE_DEVTOOLS__.addEventListener("observe", ({ detail }) => {
        if (detail.isScene) window.scenes.push(detail);
      });
    });
    await mountGround(ui, {
      ground: (x) => 600 + 0.1 * x,
      trees: (x) => (x > 502 ? 2 : 0),
      eye: [0, 150, 15],
    });
    await ui.set({ layers: { trees: true } });
    // The floor alone, without the trees that stand on it.
    await ui.page.evaluate(() => {
      for (const scene of window.scenes)
        scene.traverse((o) => {
          if (o.isInstancedMesh || o.geometry?.isInstancedBufferGeometry)
            if (!o.material.customProgramCacheKey().match(/^(near|far|fine)/))
              o.layers.disable(0);
        });
      map.set({ time: "Midday" });
    });
    await ui.frames();
    const { data } = await ui.shot("soft floor " + name),
      light = (x, y) => data[4 * (y * 900 + x) + 1];
    let hard = 0,
      black = 0,
      floor = 0;
    for (let y = 20; y < 580; y++)
      for (let x = 300; x < 700; x++) {
        // 2 pixels are about 30 cm of ground.
        if (Math.abs(light(x + 2, y) - light(x, y)) > 60) hard++;
        if (light(x, y) < 150) floor++;
        if (light(x, y) < 30) black++;
      }
    t.diagnostic(JSON.stringify({ name, hard, black, floor }));
    assert.ok(floor > 20000, `${name}: the floor is darker than snow`);
    assert.ok(hard < 3000, `${name}: ${hard} hard edges`);
    assert.ok(black < floor * 0.02, `${name}: ${black} black pixels`);
    assert.deepEqual(ui.errors, []);
  }
});

test("low sun warms backlit needles and high sun fills their shadows only by day", async (t) => {
  const ui = await openPage(t, { width: 480, height: 360 });
  await ui.page.evaluate(() => {
    window.scenes = [];
    window.__THREE_DEVTOOLS__ = new EventTarget();
    window.__THREE_DEVTOOLS__.addEventListener("observe", ({ detail }) => {
      if (detail.isScene) window.scenes.push(detail);
    });
  });
  await mountGround(ui, {
    ground: () => 600,
    trees: () => 1,
    eye: [90, 23, 36],
  });
  await ui.page.evaluate(() => {
    for (const scene of window.scenes) {
      scene.traverse((o) => {
        if (!o.isMesh && !o.isPoints && !o.isLine) return;
        if (o.name === "Snow boughs") {
          // Hold direct lighting, the palette and the shadow map fixed. Turn
          // only the sun direction supplied to the canopy material.
          o.onBeforeRender = (renderer) => {
            const uniforms = renderer.properties.get(o.material).uniforms;
            if (uniforms) {
              uniforms.toSun = {
                value: new THREE.Vector3(...window.sunDirection).normalize(),
              };
              window.lit = true;
            }
          };
        } else if (o.castShadow && o.geometry.isInstancedBufferGeometry)
          o.material.colorWrite = o.material.depthWrite = false;
        else o.layers.disable(0);
      });
    }
    window.sunDirection = [0, 1, 0];
  });
  const light = async (time, direction, weather = "Clear") => {
    await ui.page.evaluate((d) => {
      window.sunDirection = d;
      window.lit = false;
    }, direction);
    await ui.set({ time: "Morning" });
    await ui.set({ time, weather });
    await ui.frames();
    assert.ok(
      await ui.page.evaluate(() => window.lit),
      "rendered the close canopy",
    );
    return (await ui.shot(time + " " + direction)).data;
  };
  const compare = (a, b) => {
    let amber = 0,
      blue = 0,
      changed = 0;
    for (let i = 0; i < a.length; i += 4) {
      const r = a[i] - b[i],
        g = a[i + 1] - b[i + 1],
        sky = a[i + 2] - b[i + 2];
      if (r > 5 && r > sky + 4) amber++;
      if (sky > 3 && g > 1 && sky > r) blue++;
      if (Math.max(Math.abs(r), Math.abs(g), Math.abs(sky)) > 2) changed++;
    }
    return { amber, blue, changed };
  };
  const toward = [-90, 32, -36],
    away = [90, 32, 36];
  const warm = compare(
      await light("Golden Hour", toward),
      await light("Golden Hour", away),
    ),
    fill = compare(
      await light("Midday", [0, 1, 0]),
      await light("Midday", [1, 0, 0]),
    ),
    overcast = compare(
      await light("Golden Hour", toward, "Overcast"),
      await light("Golden Hour", away, "Overcast"),
    ),
    dark = compare(
      await light("Night", toward),
      await light("Night", [0, 1, 0]),
    );
  t.diagnostic(JSON.stringify({ warm, fill, dark, overcast }));
  assert.deepEqual(ui.errors, []);
  assert.ok(warm.amber > 10000, "needles transmit warm light toward the eye");
  assert.ok(fill.blue > 5000, "snow returns cool light into shade");
  assert.equal(dark.changed, 0, "no sunlight at night");
  assert.equal(overcast.amber, 0, "no direct glow under a closed cloud deck");
});

test("close trees show needles, snow or sky between their boughs, and no bare black side", async (t) => {
  const size = { width: 900, height: 600 };
  /** How much of `shot` differs from `empty`, and how much of that is bare and dark. */
  const bare = (shot, empty) => {
    const { width, height } = size,
      solid = new Uint32Array((width + 1) * (height + 1)),
      // Smooth light may still vary a little over a side without any picture.
      like = (a, b) =>
        [0, 1, 2].every(
          (k) => Math.abs(shot.data[a + k] - shot.data[b + k]) < 3,
        );
    let trees = 0;
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const at = 4 * (y * width + x),
          tree = [0, 1, 2].some(
            (k) => Math.abs(shot.data[at + k] - empty.data[at + k]) > 3,
          ),
          dark = shot.data[at + 1] < 60;
        if (tree) trees++;
        const plain =
          tree &&
          dark &&
          x > 0 &&
          y > 0 &&
          like(at, at - 4) &&
          like(at, at - 4 * width);
        const k = (y + 1) * (width + 1) + x + 1;
        solid[k] =
          plain + solid[k - 1] + solid[k - width - 1] - solid[k - width - 2];
      }
    // Needles leave dark specks. Only squares of 9 by 9 pixels count.
    let squares = 0;
    for (let y = 9; y <= height; y++)
      for (let x = 9; x <= width; x++) {
        const k = y * (width + 1) + x,
          up = k - 9 * (width + 1);
        if (solid[k] - solid[k - 9] - solid[up] + solid[up - 9] === 81)
          squares++;
      }
    return { trees, squares };
  };
  for (const eye of [
    [60, 46, -30],
    [-52, 38, -44],
    [8, 60, 62],
  ]) {
    const ui = await openPage(t, size);
    await ui.page.evaluate(() => {
      window.scenes = [];
      window.__THREE_DEVTOOLS__ = new EventTarget();
      window.__THREE_DEVTOOLS__.addEventListener("observe", ({ detail }) => {
        if (detail.isScene) window.scenes.push(detail);
      });
    });
    await mountGround(ui, {
      ground: (x) => 600 + 0.1 * x,
      trees: () => 1,
      eye,
    });
    /** A picture of one kind of close tree alone, or of nothing. */
    const only = async (kind) => {
      const kinds = await ui.page.evaluate((kind) => {
        let n = 0;
        for (const scene of window.scenes) {
          // Nothing on a tree has this color, so no side can hide before it.
          if (scene.getObjectByName("Snow boughs"))
            scene.background = new THREE.Color(1, 0, 1);
          scene.traverse((o) => {
            if (!o.isMesh && !o.isPoints && !o.isLine) return;
            const close = o.name === "Snow boughs" && n++ === kind;
            // The plain trees still cast the shade that the close ones stand in.
            if (o.castShadow && o.geometry.isInstancedBufferGeometry)
              o.material.colorWrite = o.material.depthWrite = false;
            else o.layers[close ? "enable" : "disable"](0);
          });
        }
        return n;
      }, kind);
      assert.equal(kinds, 2, "conifers and birches");
      // Any change draws the map again.
      for (const time of ["Golden Hour", "Midday"]) await ui.set({ time });
      await ui.frames();
      return ui.shot(`close trees ${kind} from ${eye}`);
    };
    const empty = await only(-1);
    for (const [kind, name] of ["conifers", "birches"].entries()) {
      const { trees, squares } = bare(await only(kind), empty);
      t.diagnostic(JSON.stringify({ name, eye, trees, squares }));
      assert.ok(trees > 10000, `${trees} pixels of ${name} from ${eye}`);
      assert.ok(
        squares < trees * 0.002,
        `${squares} of ${trees} pixels of ${name} from ${eye} lie on a bare dark side`,
      );
    }
    assert.deepEqual(ui.errors, []);
  }
});

test("snow glints from close by, rests with the eye and flashes from other sides", async (t) => {
  const ui = await openPage(t, { width: 900, height: 600 }),
    shot = await mountRun(ui, [60, 60, 900], { turns: [0, 3, 0] });
  // Moonlit snow is far from white, so crystals stand out most.
  await ui.set({ time: "Night" });
  /** Single pixels that are brighter than all snow around them, as [x, y]. */
  const glints = ({ data, width }) => {
    const found = [],
      light = (x, y) => {
        const at = 4 * (y * width + x);
        return data[at] + data[at + 1] + data[at + 2];
      };
    for (let y = 150; y < 450; y++)
      for (let x = 200; x < 700; x++) {
        const here = light(x, y) - 40;
        if (
          here > light(x - 3, y) &&
          here > light(x + 3, y) &&
          here > light(x, y - 3) &&
          here > light(x, y + 3)
        )
          found.push([x, y]);
      }
    return found;
  };
  const near = glints(await shot(0, false));
  assert.deepEqual(glints(await shot(0, false)), near, "they rest");
  assert.ok(near.length > 30, near.length + " glints");
  assert.ok(near.length < 9000, "single points, not a sheet of light");
  const far = glints(await shot(2, false));
  assert.ok(far.length < near.length * 0.2, far.length + " glints far away");
  // A few degrees around the middle of the picture move its snow by a few
  // pixels only, so what is gone there has stopped flashing.
  const turned = glints(await shot(1, false)),
    middle = near.filter(([x, y]) => Math.hypot(x - 450, y - 300) < 160),
    kept = middle.filter(([x, y]) =>
      turned.some(([a, b]) => Math.hypot(a - x, b - y) < 9),
    );
  t.diagnostic(
    JSON.stringify([near, far, turned, middle, kept].map((l) => l.length)),
  );
  assert.ok(middle.length > 8, middle.length + " glints in the middle");
  assert.ok(kept.length < middle.length * 0.76, kept.length + " still flash");
  assert.deepEqual(ui.errors, []);
});

test("machines wait until the last skiers under the lights are down", async (t) => {
  const ui = await openPage(t, {
    width: 900,
    height: 600,
  });
  /** How many pixels a machine lights up at a time of the day before. */
  const machines = async (lit) => {
    await ui.page.evaluate(async (lit) => {
      window.map?.destroy();
      const raw = resort({ operations: undefined });
      raw.trails.features = [
        {
          ...raw.trails.features[0],
          lit,
          grooming: "classic",
          path: [
            [400, 300],
            [400, 700],
          ],
        },
      ];
      raw.mountain.nightSkiing = { available: lit, source: "fixture" };
      Object.assign(raw.mountain.cameras[0], {
        target: [400, 444],
        eye: [42, 37, 24],
      });
      window.map = mountSkiMap(document.querySelector("#host"), raw);
      await map.ready;
      map.set({
        previous: true,
        weather: "Clear",
        layers: { lifts: false, trees: false, trails: false, places: false },
      });
    }, lit);
    await groundOnly(ui.page);
    const seen = [];
    for (const minutes of [1170, 1380]) {
      await ui.set({ minutes });
      await ui.frames();
      await ui.frames();
      const { data } = await ui.shot(`machines ${lit} ${minutes}`);
      let n = 0;
      // Their lamps and paint are the only warm colors on a snowy night.
      for (let i = 0; i < data.length; i += 4)
        if (data[i] > data[i + 2] + 30) n++;
      seen.push(n);
    }
    return seen;
  };
  const [evening, late] = await machines(true),
    [dark] = await machines(false);
  t.diagnostic(JSON.stringify({ evening, late, dark }));
  assert.ok(dark > 50, "they start early without lights: " + dark);
  assert.equal(evening, 0);
  assert.ok(late > 50, "and come after the lights: " + late);
  assert.deepEqual(ui.errors, []);
});

/** How many pixels have the warm light of a machine, which no snow has at night. */
const warmth = ({ data }, much = 30) => {
  let n = 0;
  for (let i = 0; i < data.length; i += 4)
    if (data[i] > 90 && data[i] > data[i + 2] + much) n++;
  return n;
};
/**
 * Mounts a slope with one groomed run down its middle, far from the middle of
 * the map, and nothing else. Each camera looks from that many meters away.
 */
async function mountMachine(ui, distances, { ground, time = "Night" } = {}) {
  await ui.page.evaluate(
    async ([distances, ground, time]) => {
      const raw = resort(
        { operations: undefined },
        {
          ground: (0, eval)(`(${ground ?? "(x) => 600 + 0.25 * x"})`),
          trees: () => 0,
        },
      );
      for (const list of [raw.lifts, raw.roads, raw.streams])
        list.features = [];
      raw.lodges.lodges = raw.lodges.places = raw.lodges.buildings = [];
      raw.trails.features = [
        {
          ...raw.trails.features[0],
          grooming: "classic",
          path: [
            [1000, 1400],
            [1700, 1400],
          ],
        },
      ];
      raw.mountain.nightSkiing = { available: false, source: "fixture" };
      // A machine starts at about a third of its run, and heads for larger x.
      raw.mountain.cameras = distances.map((d) => ({
        name: d + " m",
        target: [1265, 1400],
        eye: [0.5 * d, 0.5 * d, 0.7 * d],
      }));
      window.map = mountSkiMap(document.querySelector("#host"), raw);
      await map.ready;
      map.set({ time, weather: "Clear", layers: { trails: false } });
    },
    [distances, ground?.toString(), time],
  );
  await groundOnly(ui.page);
  await ui.shaped();
  return async (camera, name) => {
    await ui.page.evaluate((camera) => map.camera(camera), camera);
    await ui.frames();
    await ui.frames();
    return ui.shot(name);
  };
}

for (const [device, size] of Object.entries({
  desktop: { width: 1200, height: 800 },
  phone: { width: 390, height: 844, dpr: 2, touch: true },
}))
  test(`machines shine at night from close up to an overview, wherever the map has its middle, on ${device}`, async (t) => {
    for (const [time, date] of [
      ["Night", Date.UTC(2026, 11, 27, 17)],
      // Half past midnight at the resort.
      ["Live", Date.UTC(2026, 11, 28, 5, 30)],
    ]) {
      const ui = await openPage(t, { ...size, date }),
        shot = await mountMachine(ui, [90, 900, 4000], { time }),
        seen = [];
      for (const [i, name] of ["close", "medium", "overview"].entries())
        seen.push(warmth(await shot(i, `machine ${device} ${time} ${name}`)));
      t.diagnostic(JSON.stringify({ time, seen }));
      const [close, medium, overview] = seen,
        pixels = size.width * size.height * (size.dpr ?? 1) ** 2;
      assert.ok(close > 0.01 * pixels, `${time}: ${close} close up`);
      assert.ok(medium > 150, `${time}: ${medium} at 900 m`);
      assert.ok(overview > 25, `${time}: ${overview} at 4 km`);
      // It is a light on the mountain, and not a cloud over it.
      assert.ok(overview < 0.002 * pixels, `${time}: ${overview} at 4 km`);
      assert.deepEqual(ui.errors, []);
    }
  });

test("the light of a machine lies on uneven snow as on even snow", async (t) => {
  const size = { width: 900, height: 600 },
    lit = [];
  for (const [name, ground] of Object.entries({
    even: (x) => 600 + 0.25 * x,
    // The run lies in a trough, whose banks would bury a flat pool of light.
    trough: (x, z) => 600 + 0.25 * x - 1.5 * Math.cos((z - 1400) / 6),
  })) {
    const ui = await openPage(t, size),
      shot = await mountMachine(ui, [150], { ground });
    // Snow some way ahead of the machine, where no halo of a lamp reaches.
    const { data, width } = await shot(0, "light on " + name),
      ahead = data.filter((_, k) => (k >> 2) % width >= 470);
    // Snow under the moon is always blue.
    lit.push(warmth({ data: ahead }, 5));
    assert.deepEqual(ui.errors, []);
  }
  t.diagnostic(JSON.stringify(lit));
  const [even, trough] = lit;
  assert.ok(even > 1200, even + " lit pixels");
  assert.ok(trough > 0.6 * even, `${trough} of ${even} in a trough`);
});

test("a hill between the eye and a machine hides its lights", async (t) => {
  const ui = await openPage(t, { width: 900, height: 600 }),
    // A wall of 300 m stands beside the run, towards the eye.
    shot = await mountMachine(ui, [1600], {
      ground: (x, z) => 600 + 300 * Math.max(0, 1 - Math.abs(z - 1750) / 120),
    });
  assert.equal(warmth(await shot(0, "machine behind a hill")), 0);
  assert.deepEqual(ui.errors, []);
  const open = await openPage(t, { width: 900, height: 600 }),
    free = await mountMachine(open, [1600], { ground: () => 600 });
  assert.ok(warmth(await free(0, "machine without a hill")) > 100);
});

test("the beacon of a machine flashes while the map rests", async (t) => {
  const ui = await openPage(t, { width: 600, height: 400, motion: true }),
    shot = await mountMachine(ui, [300]),
    seen = [];
  const end = Date.now() + 60000;
  // Pictures come at any time, so wait for one of each kind.
  while (seen.length < 2 || Math.max(...seen) < 1.7 * Math.min(...seen) + 5) {
    assert.ok(Date.now() < end, "no flash: " + seen);
    const picture = await shot(0, "beacon " + seen.length);
    assert.ok(warmth(picture) > 50, "its lamps stay lit");
    // Lamps and the snow in their light are paler than a beacon.
    seen.push(warmth(picture, 190));
    await ui.page.waitForTimeout(170);
  }
  t.diagnostic(JSON.stringify(seen));
  assert.deepEqual(ui.errors, []);
});

/** How much darker than both its sides a line from top to bottom is, at most. */
async function darkestLine(ui, name) {
  const { data } = await ui.shot(name),
    columns = Array.from({ length: 700 }, (_, k) => {
      let sum = 0;
      for (let y = 100; y < 500; y++) sum += data[4 * (y * 900 + k + 100)];
      return sum / 400;
    });
  return Math.max(
    ...columns
      .slice(12, -12)
      .map((v, k) => (columns[k] + columns[k + 24]) / 2 - v),
  );
}

test("contour lines shape the overview and leave a close slope alone", async (t) => {
  const line = async (eye) => {
    const ui = await openPage(t, { width: 900, height: 600 });
    // They run from the top of the picture to its bottom here.
    await mountGround(ui, { ground: (x) => 600 + 0.3 * x, eye });
    const darkest = await darkestLine(ui, "contours " + eye);
    assert.deepEqual(ui.errors, []);
    return darkest;
  };
  const close = await line([0, 150, 15]),
    far = await line([0, 2400, 60]);
  assert.ok(far > 8, "in the overview: " + far);
  assert.ok(close < 4, "close up: " + close);
});

test("contour lines leave with their switch in Layers and come back with it", async (t) => {
  const ui = await openPage(t, { width: 900, height: 600 });
  await mountGround(ui, {
    ground: (x) => 600 + 0.3 * x,
    eye: [0, 2400, 60],
  });
  // `mountGround` hides the controls for the picture.
  const control = ui.page.getByLabel("Contour lines", { exact: true }),
    flip = async () => {
      await control.dispatchEvent("click");
      await ui.frames();
      return darkestLine(ui, "contours " + (await control.isChecked()));
    };
  assert.ok(await control.isChecked());
  const off = await flip(),
    on = await flip();
  assert.ok(off < 1, "switched off: " + off);
  assert.ok(on > 8, "switched on again: " + on);
  assert.deepEqual(ui.errors, []);
});

test("the flat relief has no contour lines, so it offers no switch for them", async (t) => {
  const ui = await openPage(t, sizes.relief);
  await ui.mount(null, sizes.relief.options);
  await ui.click("Layers");
  assert.ok(await ui.page.getByRole("switch", { name: "Lifts" }).isVisible());
  assert.equal(
    await ui.page.getByRole("switch", { name: "Contour lines" }).count(),
    0,
  );
  assert.deepEqual(ui.errors, []);
});

/** A host that keeps what the visitor chose in Layers, and opens each map with it. */
async function keeping(t) {
  const ui = await openPage(t, sizes.desktop);
  await ui.page.evaluate(() => (window.kept = {}));
  return Object.assign(ui, {
    /** Opens the next map, as `raw` or as the change that it makes to the invented resort. */
    async next(raw = null, layers) {
      await ui.page.evaluate(
        async ([raw, layers]) => {
          window.map?.destroy();
          window.map = mountSkiMap(
            document.querySelector("#host"),
            raw ?? resort(),
            {
              layers,
              savedLayers: window.kept,
              onLayers: (change) => Object.assign(window.kept, change),
            },
          );
          await map.ready;
        },
        [raw, layers],
      );
    },
    async isOn(name) {
      await ui.click("Layers");
      const on = await ui.page
        .getByRole("switch", { name, exact: true })
        .isChecked();
      await ui.click("Layers");
      return on;
    },
    backcountryIsOn: async () =>
      (await ui.$("#backcountry").getAttribute("aria-pressed")) === "true",
  });
}

test("the next map opens with the layers that the visitor chose on the last one", async (t) => {
  const ui = await keeping(t);
  await ui.next();
  await ui.toggle("Contour lines");
  await ui.toggle("Tree Cover");
  await ui.toggle("Steepness Warning");
  await ui.click("Hide weather");
  await ui.click("Backcountry");
  await ui.toggle("Logging roads & tracks");
  await ui.next();
  for (const [name, on] of [
    ["Contour lines", false],
    ["Tree Cover", false],
    ["Steepness Warning", true],
    ["Weather", false],
    ["Logging roads & tracks", true],
    // Nobody touched these.
    ["Trails", true],
    ["Lifts", true],
  ])
    assert.equal(await ui.isOn(name), on, name);
  assert.ok(await ui.backcountryIsOn());
  assert.ok(
    await ui.page.getByRole("button", { name: "Show weather" }).isVisible(),
  );
  // What the visitor takes back is taken back on the next map too.
  await ui.click("Show weather");
  await ui.toggle("Contour lines");
  await ui.click("Backcountry");
  await ui.next();
  assert.ok(await ui.isOn("Weather"));
  assert.ok(await ui.isOn("Contour lines"));
  assert.equal(await ui.backcountryIsOn(), false);
  assert.deepEqual(ui.errors, []);
});

test("only the visitor's own choices reach the next map", async (t) => {
  const ui = await keeping(t),
    raw = resort();
  // This view turns on a layer by itself.
  raw.mountain.cameras.push({
    ...raw.mountain.cameras[0],
    name: "Steep",
    layers: ["steepness"],
  });
  await ui.next(raw);
  await ui.page.evaluate(() => map.camera("Steep"));
  assert.ok(await ui.isOn("Steepness Warning"));
  await ui.set({ layers: { lifts: false } });
  await ui.toggle("Tree Cover");
  await ui.next();
  assert.equal(await ui.isOn("Steepness Warning"), false);
  assert.ok(await ui.isOn("Lifts"));
  assert.equal(await ui.isOn("Tree Cover"), false);
  // The host's own layers come before what the visitor chose elsewhere.
  await ui.next(null, { trees: true });
  assert.ok(await ui.isOn("Tree Cover"));
  await ui.next();
  assert.equal(await ui.isOn("Tree Cover"), false);
  assert.deepEqual(ui.errors, []);
});

test("a map that lacks a layer leaves the choice for the maps that have it", async (t) => {
  const ui = await keeping(t),
    bare = resort();
  bare.mountain.backcountry = { available: false, because: [] };
  for (const f of bare.trails.features) delete f.grooming;
  bare.operations = undefined;
  await ui.next();
  await ui.click("Backcountry");
  await ui.toggle("Highlight groomed runs");
  await ui.next(bare);
  assert.ok(await ui.$("#backcountry").isHidden());
  assert.ok(await ui.$("#terrain").isHidden());
  await ui.click("Layers");
  assert.ok(
    await ui.page
      .getByText("Highlight groomed runs", { exact: true })
      .isHidden(),
  );
  await ui.click("Layers");
  await ui.toggle("Tree Cover");
  await ui.next();
  assert.ok(await ui.backcountryIsOn());
  assert.ok(await ui.isOn("Highlight groomed runs"));
  assert.equal(await ui.isOn("Tree Cover"), false);
  assert.deepEqual(ui.errors, []);
});

test("a map with roads alone keeps to them and leaves the Backcountry view for other maps", async (t) => {
  const ui = await keeping(t),
    roads = resort();
  roads.backcountry.features = roads.backcountry.features.filter(
    (f) => f.kind === "track",
  );
  await ui.next();
  await ui.click("Backcountry");
  // Nothing but roads is no backcountry skiing, so this map has no button.
  await ui.next(roads);
  assert.ok(await ui.$("#backcountry").isHidden());
  assert.equal(await ui.backcountryIsOn(), false);
  await ui.toggle("Logging roads & tracks");
  await ui.next(roads);
  assert.ok(await ui.isOn("Logging roads & tracks"));
  await ui.toggle("Logging roads & tracks");
  await ui.next();
  assert.ok(await ui.backcountryIsOn());
  assert.equal(await ui.isOn("Logging roads & tracks"), false);
  assert.deepEqual(ui.errors, []);
});

test("the parts of Backcountry carry over, but never as an empty view", async (t) => {
  const ui = await keeping(t),
    full = computed(),
    roadless = computed(),
    isPressed = async (name) =>
      (await ui.page
        .getByRole("button", { name, exact: true })
        .getAttribute("aria-pressed")) === "true";
  roadless.backcountry.features = roadless.backcountry.features.filter(
    (f) => f.kind !== "track",
  );
  // This opens the view with the roads alone.
  await ui.next(full);
  await ui.toggle("Logging roads & tracks");
  await ui.next(full);
  assert.ok(await ui.backcountryIsOn());
  assert.ok(await isPressed("Logging roads"));
  assert.equal(await isPressed("Hike zones"), false);
  await ui.next(roadless);
  assert.ok(await ui.backcountryIsOn());
  assert.ok(await isPressed("Hike zones"));
  // What the visitor changes there counts.
  await ui.click("Tree density");
  await ui.next(roadless);
  assert.ok(await isPressed("Hike zones"));
  assert.equal(await isPressed("Tree density"), false);
  // The bar still offers more when the visitor has switched off every part.
  await ui.next(full);
  for (const part of [
    "Logging roads",
    "Hike zones",
    "Ski lines",
    "Mapped routes",
  ])
    await ui.click(part);
  await ui.next(full);
  assert.ok(await ui.backcountryIsOn());
  for (const part of ["Logging roads", "Hike zones", "Tree density"])
    assert.equal(await isPressed(part), false, part);
  assert.deepEqual(ui.errors, []);
});

test("a search result that opens Backcountry does not open it on the next map", async (t) => {
  const ui = await keeping(t);
  await ui.next();
  await ui.find("Far Traverse");
  assert.ok(await ui.backcountryIsOn());
  await ui.click("Dismiss");
  await ui.toggle("Logging roads & tracks");
  await ui.next();
  assert.equal(await ui.backcountryIsOn(), false);
  assert.deepEqual(ui.errors, []);
});

test("the shadow of a building falls on close snow with soft edges, not in blocks", async (t) => {
  const ui = await openPage(t, { width: 900, height: 600 });
  await ui.page.evaluate(async () => {
    const { encodeGrid } = await import("/engine/pack.js"),
      raw = resort();
    raw.grids.canopy = encodeGrid(new Uint8Array(1024 ** 2), 1024);
    raw.lodges.lodges = raw.lodges.places = [];
    raw.lodges.buildings = [
      {
        height_m: 22,
        path: [
          [400, 400],
          [440, 400],
          [440, 440],
          [400, 440],
          [400, 400],
        ],
      },
    ];
    // Straight down on the snow behind the building, seen from the moon.
    raw.mountain.cameras[0] = {
      name: "Shadow",
      target: [480, 425],
      eye: [0, 90, 1],
    };
    window.map = mountSkiMap(document.querySelector("#host"), raw);
    await map.ready;
    map.set({
      time: "Night",
      weather: "Clear",
      layers: { lifts: false, trees: false, trails: false },
    });
  });
  await groundOnly(ui.page);
  await ui.shaped();
  await ui.frames();
  const { data, width } = await ui.shot("building shadow");
  let steps = 0,
    dark = 0,
    count = 0;
  for (let y = 150; y < 450; y++)
    for (let x = 450; x < 750; x++) {
      const at = 4 * (y * width + x) + 1;
      count++;
      if (data[at] < 58) dark++;
      for (const next of [at + 4, at + 4 * width])
        if (Math.abs(data[next] - data[at]) > 20) steps++;
    }
  assert.ok(dark > count * 0.05 && dark < count * 0.98, "an edge: " + dark);
  assert.ok(steps < 10, steps + " hard steps");
  assert.deepEqual(ui.errors, []);
});

test("a lift throws its shadow on the snow, and turning the map draws none again", async (t) => {
  const ui = await openPage(t, { width: 900, height: 600 });
  await ui.page.evaluate(async () => {
    // Everything drawn into a square of this size is a shadow.
    const { viewport } = WebGL2RenderingContext.prototype;
    window.shadowPasses = 0;
    WebGL2RenderingContext.prototype.viewport = function (x, y, w, h) {
      if (w === 2048 && h === 2048) window.shadowPasses++;
      return viewport.call(this, x, y, w, h);
    };
    const raw = resort({}, { ground: () => 500, trees: () => 0 });
    raw.lodges.lodges = raw.lodges.places = raw.lodges.buildings = [];
    raw.trails.features = [];
    raw.streams.features = [];
    raw.roads.features = [];
    raw.lifts.features = [
      {
        ...raw.lifts.features[0],
        archetype: "quad",
        seats: 4,
        path: [
          [0, 0],
          [0, 160],
          [0, 320],
          [0, 480],
        ],
      },
    ];
    // Straight down on a tower.
    raw.mountain.cameras[0] = {
      name: "Tower",
      target: [0, 160],
      eye: [0, 210, 1],
    };
    window.map = mountSkiMap(document.querySelector("#host"), raw);
    await map.ready;
    map.set({ time: "Midday", weather: "Clear" });
  });
  await groundOnly(ui.page);
  await ui.shaped();
  await ui.frames();
  /** Dark snow on the side that lies away from the sun, and on the other. */
  const shade = async (what) => {
    await ui.frames();
    const { data, width, height } = await ui.shot(what);
    const dark = { west: 0, east: 0 };
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const at = 4 * (y * width + x),
          // Blue shade, and neither white snow nor the gray of steel.
          [r, g, b] = data.subarray(at, at + 3);
        if (b - r > 38 && g > 90) dark[x < width / 2 ? "west" : "east"]++;
      }
    return dark;
  };
  const shown = await shade("lift shadow");
  await ui.set({ layers: { lifts: false } });
  const hidden = await shade("no lift shadow");
  assert.ok(
    shown.west - hidden.west > 900,
    `a shadow in the west: ${shown.west} and ${hidden.west}`,
  );
  assert.ok(shown.west > 2 * shown.east, "none toward the sun: " + shown.east);
  await ui.set({ layers: { lifts: true } });
  await ui.frames();
  const passes = () => ui.page.evaluate(() => window.shadowPasses);
  const before = await passes();
  assert.ok(before > 0);
  const box = await ui.$("#map").boundingBox();
  await ui.page.mouse.move(box.x + 450, box.y + 300);
  await ui.page.mouse.down();
  for (let i = 1; i <= 8; i++)
    await ui.page.mouse.move(box.x + 450 + 30 * i, box.y + 300 + 4 * i);
  await ui.page.mouse.up();
  await ui.frames();
  assert.equal(await passes(), before);
  // Shadows come back with a graphics context that the browser dropped.
  await ui.page.evaluate(async () => {
    map.camera(0);
    const gl = document
        .querySelector("#host")
        .firstElementChild.shadowRoot.querySelector("#map")
        .getContext("webgl2"),
      drop = gl.getExtension("WEBGL_lose_context");
    drop.loseContext();
    await new Promise((r) => setTimeout(r, 300));
    drop.restoreContext();
    await new Promise((r) => setTimeout(r, 1500));
  });
  const again = await shade("lift shadow after a lost context");
  assert.ok(
    again.west > 0.8 * shown.west,
    `the shadow is back: ${again.west} of ${shown.west}`,
  );
  assert.deepEqual(ui.errors, []);
});

test("a park card separates reported counts from model placement and refreshes when closed", async (t) => {
  const ui = await openPage(t, sizes.phone);
  const { page, $, errors } = ui;
  await page.evaluate(async () => {
    const raw = resort();
    raw.trails.features[0].park = true;
    window.map = mountSkiMap(document.querySelector("#host"), raw);
    await map.ready;
    map.select("t1");
  });
  const live = (closed) =>
    page.evaluate(
      (closed) =>
        map.operations({
          fetchedAt: new Date().toISOString(),
          today: {
            lifts: {},
            closedTrails: closed ? ["t1"] : [],
            openParks: closed ? [] : ["t1"],
            unreportedTrails: [],
            ...(!closed && { parkCounts: { t1: { total: 8, rails: 0 } } }),
          },
        }),
      closed,
    );
  assert.ok(await live(false));
  const card = $("#feature");
  assert.match(await card.innerText(), /8 features/);
  assert.match(await card.innerText(), /0 rails/);
  assert.match(await card.innerText(), /illustrative/i);
  assert.ok(await live(true));
  assert.doesNotMatch(await card.innerText(), /8 features/);
  assert.match(await card.innerText(), /Closed/i);
  assert.deepEqual(errors, []);
});

/** Mounts the invented resort without a report, at 10:20 in the morning. */
async function mountGrooming(ui) {
  await ui.page.clock.setFixedTime("2026-12-27T15:20:00Z");
  await ui.page.evaluate(async () => {
    window.map = mountSkiMap(
      document.querySelector("#host"),
      resort({ operations: undefined }),
    );
    await map.ready;
    /** Shows a report from now, with changes. */
    window.report = (today, more) =>
      map.operations({
        fetchedAt: new Date().toISOString(),
        reportedOn: "2026-12-27",
        source: "Testberg",
        today: { lifts: {}, closedTrails: [], unreportedTrails: [], ...today },
        ...more,
      });
  });
  return {
    report: async (today, more) =>
      assert.ok(
        await ui.page.evaluate(([a, b]) => report(a, b), [today, more]),
      ),
    card: async (id) => {
      await ui.page.evaluate((id) => map.select(id), id);
      return (await ui.$("#feature").innerText()).replace(/\s+/g, " ");
    },
  };
}
for (const size of ["desktop", "phone"]) {
  test(`every trail card says what is known about grooming, and from whom, on ${size}`, async (t) => {
    const ui = await openPage(t, sizes[size]),
      { report, card } = await mountGrooming(ui);
    // Without a report, only the static map data has anything to say.
    assert.match(await card("t2"), /typically groomed \(OpenStreetMap\)/i);
    assert.match(await card("t2"), /map data, not a report for this day/i);
    assert.doesNotMatch(await card("t2"), /today/i);
    await ui.shot(`grooming card typical ${size}`);
    assert.match(await card("t1"), /grooming not reported/i);
    for (const id of ["t5", "tram"])
      assert.doesNotMatch(await card(id), /groom/i);

    await report({ groomedTrails: ["t1"], unreportedTrails: ["t3"] });
    assert.match(await card("t1"), /groomed today resort report/i);
    assert.doesNotMatch(await card("t1"), /not listed/i);
    const box = await ui.$("#feature").boundingBox(),
      { width, height } = sizes[size];
    assert.ok(box.x >= 0 && box.x + box.width <= width);
    assert.ok(box.y >= 0 && box.y + box.height <= height);
    await ui.shot(`grooming card reported ${size}`);
    assert.match(await card("t2"), /not listed as groomed today/i);
    assert.doesNotMatch(await card("t2"), /typically|ungroomed/i);
    assert.match(await card("t3"), /grooming not reported/i);

    // A report from the day before does not speak for today.
    await report({ groomedTrails: ["t1"] }, { reportedOn: "2026-12-26" });
    assert.match(await card("t1"), /groomed on Dec 26 resort report/i);
    assert.doesNotMatch(await card("t1"), /not listed/i);
    assert.match(await card("t2"), /grooming not reported/i);
    for (const id of ["t1", "t2"])
      assert.doesNotMatch(await card(id), /groomed today/i);

    // A report without a date says so.
    await report({ groomedTrails: ["t1"] }, { reportedOn: undefined });
    assert.match(await card("t1"), /groomed today resort report, undated/i);

    // Neither does today's report speak for the day before.
    const at = "2026-12-26T17:00:00Z",
      day = { lifts: {}, closedTrails: [], unreportedTrails: [] };
    await report(
      { groomedTrails: ["t1"] },
      {
        previousDay: {
          date: "2026-12-26",
          snapshots: [{ at, ...day, groomedTrails: ["t2"] }],
        },
      },
    );
    await ui.set({ previous: true });
    assert.match(
      await card("t2"),
      /groomed that day resort report read that day/i,
    );
    assert.doesNotMatch(await card("t2"), /not listed/i);
    assert.match(await card("t1"), /not listed as groomed that day/i);
    assert.deepEqual(ui.errors, []);
  });

  test(`one switch finds the groomed runs from the overview on ${size}`, async (t) => {
    const ui = await openPage(t, sizes[size]),
      { page } = ui,
      { report } = await mountGrooming(ui),
      control = page.getByRole("switch", { name: "Highlight groomed runs" });
    await ui.set({ weather: "Clear", time: "Midday" });
    // Chrome smooths edges in another way once a canvas was read a few times,
    // so a line does not keep its exact number of pixels.
    const blue = async () => {
      await ui.frames();
      return (await ui.trace())[ink.intermediate] ?? 0;
    };
    /** Of the two green runs, the report lists one. */
    const green = async () => {
      await ui.frames();
      return (await ui.trace())[ink.easy] ?? 0;
    };
    // Nothing about grooming covers the map until somebody looks into Layers.
    assert.ok(await control.isHidden());
    assert.match(await legend(ui), /typically groomed \(OpenStreetMap\)/i);
    await report({ groomedTrails: ["t1"] });
    assert.match(await legend(ui), /groomed today/i);
    assert.doesNotMatch(await legend(ui), /typically/i);
    await ui.shot(`grooming overview ${size}`);
    const before = await blue(),
      both = await green();
    assert.ok(before > 20, "the blue run shows");
    await ui.toggle("Highlight groomed runs");
    assert.equal(await blue(), 0);
    const one = await green();
    assert.ok(one > 20 && one < both * 0.8, "only the groomed run stays");
    await ui.shot(`grooming spotlight ${size}`);

    // Faint is not closed, and the legend tells one from the other.
    assert.match(await legend(ui), /faint = not marked as groomed/i);
    assert.doesNotMatch(await legend(ui), /faded/i);
    await report({ groomedTrails: ["t3"], closedTrails: ["t3"] });
    assert.match(await legend(ui), /faded = not fully open/i);

    // Static map data about a closed run leaves nothing to find either.
    await report({ closedTrails: ["t2"] });
    assert.ok((await blue()) > before / 2);
    assert.doesNotMatch(await legend(ui), /groomed|faint/i);

    // With no groomed run to find, nothing stays dim and no switch is left.
    await report({ groomedTrails: [] });
    assert.ok((await blue()) > before / 2);
    assert.doesNotMatch(await legend(ui), /groomed/i);
    await ui.click("Layers");
    assert.ok(await control.isHidden());
    await ui.click("Layers");

    // The choice holds for the next list, and a second tap ends it.
    await report({ groomedTrails: ["t1"] });
    assert.equal(await blue(), 0);
    await ui.toggle("Highlight groomed runs");
    assert.ok((await blue()) > before / 2);

    // Looking for groomed runs brings the trails back.
    await ui.toggle("Trails");
    assert.equal((await green()) + (await blue()), 0);
    await ui.toggle("Highlight groomed runs");
    assert.ok((await green()) > one / 2);
    assert.equal(await blue(), 0);
    assert.deepEqual(ui.errors, []);
  });

  test(`the panel counts the groomed runs of a report on ${size}`, async (t) => {
    const ui = await openPage(t, sizes[size]),
      { report } = await mountGrooming(ui);
    await expandReport(ui);
    const stats = async () =>
      (await ui.$("#stats").innerText()).replace(/\s+/g, " ");
    // Static map data is no count for today.
    assert.doesNotMatch(await stats(), /groomed/i);
    const acres = { openAcres: 13348, totalAcres: 13500 };
    await report({
      lifts: { cabin: { open: true } },
      groomedTrails: ["t1", "t2", "gone"],
      ...acres,
    });
    assert.match(await stats(), /\b2 groomed/i);
    const panel = await ui.$("#conditions").boundingBox(),
      fold = await ui.$("#fold").boundingBox();
    const numbers = await ui.$("#stats b").all();
    assert.equal(numbers.length, 4);
    for (const number of numbers) {
      const { x, y, width, height } = await number.boundingBox();
      assert.ok(x >= panel.x && x + width <= panel.x + panel.width);
      assert.ok(
        x + width <= fold.x ||
          y >= fold.y + fold.height ||
          y + height <= fold.y,
      );
    }
    await ui.shot(`grooming stats ${size}`);
    // Folded, a phone keeps its one line.
    await ui.$("#fold").click();
    assert.equal(await ui.$("#stats").isVisible(), size === "desktop");
    await expandReport(ui);
    await report({ groomedTrails: [], ...acres });
    assert.doesNotMatch(await stats(), /groomed/i);
    assert.deepEqual(ui.errors, []);
  });
}

/** The labels that a visitor can see now, as one line each. */
const labels = (ui) =>
  ui
    .$("#labels")
    .evaluate((el) =>
      [...el.children]
        .filter((label) => label.checkVisibility({ visibilityProperty: true }))
        .map((label) => label.textContent.trim()),
    );
const mountAlpine = (ui, options, limit) =>
  ui.page.evaluate(
    async ([options, limit]) => {
      window.map = mountSkiMap(
        document.querySelector("#host"),
        alpine(limit),
        options,
      );
      await map.ready;
    },
    [options, limit],
  );
const words = async (locator) =>
  (await locator.innerText()).replace(/\s+/g, " ").trim();

for (const size of ["desktop", "phone", "relief"])
  test(`the map gives the altitude of its summit and treeline on ${size}`, async (t) => {
    const ui = await openPage(t, sizes[size]),
      { page, $ } = ui;
    await mountAlpine(ui, sizes[size].options);
    // The label uses the shape of its text, so compare without case.
    const seen = await labels(ui);
    assert.ok(seen.includes("Testberg · 2,789 ft"), seen.join(" | "));

    await expandReport(ui);
    assert.match(
      await words($("#conditions")),
      /Peak 2,789 ft Treeline ≈ ?2,300 ft/i,
    );
    await ui.shot("altitude panel " + size);

    await ui.find("Testberg");
    const card = await words($("#feature"));
    assert.match(card, /summit ?\/ ?2,789 ft Testberg/i);
    assert.match(card, /highest/i);
    // On a phone the card takes the place of the readout.
    if (size !== "phone")
      assert.match(await words($("output")), /Elevation 2,789 ft/i);
    assert.deepEqual(ui.errors, []);
  });

test("the label of a summit at the edge of a phone moves aside to stay on the screen", async (t) => {
  const ui = await openPage(t, sizes.phone);
  await ui.page.evaluate(async () => {
    const raw = alpine();
    raw.mountain.name = "Testberg Mountain Resort";
    raw.mountain.cameras[0] = {
      name: "Overview",
      target: [900, 0],
      eye: [0, 2600, 2600],
    };
    window.map = mountSkiMap(document.querySelector("#host"), raw);
    await map.ready;
  });
  const name = "Testberg Mountain Resort · 2,789 ft";
  assert.ok((await labels(ui)).includes(name), "it shows");
  const box = await ui
      .$("#labels .peak")
      .filter({ hasText: name })
      .boundingBox(),
    // Its stem still stands on the summit, near the left edge.
    stem = await ui
      .$("#labels .peak")
      .filter({ hasText: name })
      .evaluate((el) => parseFloat(getComputedStyle(el, "::after").left));
  assert.ok(box.x >= 0 && box.x + box.width <= sizes.phone.width);
  assert.ok(stem < box.width / 2 - 10, `the stem is ${stem} px along it`);
  assert.deepEqual(ui.errors, []);
});

test("a hill with trees to its top says so and offers no treeline to draw", async (t) => {
  const ui = await openPage(t, sizes.desktop);
  await ui.page.clock.setFixedTime(NOON);
  await ui.mount(null);
  await expandReport(ui);
  assert.match(await words(ui.$("#conditions")), /Below treeline/i);
  await ui.click("Layers");
  assert.equal(
    await ui.page.getByRole("switch", { name: /treeline/i }).isVisible(),
    false,
  );
  // A host cannot switch on what is not there either.
  await ui.click("Layers");
  await ui.set({});
  await ui.frames();
  const plain = await ui.shot("no treeline");
  await ui.set({ layers: { treeline: true } });
  await ui.frames();
  assert.ok(changed(plain, await ui.shot("no treeline asked")) < 30);
  assert.deepEqual(ui.errors, []);
});

test("a map with too few trees claims no treeline", async (t) => {
  const ui = await openPage(t, sizes.desktop);
  await mountAlpine(ui, {}, 0);
  await expandReport(ui);
  const text = await words(ui.$("#conditions"));
  assert.match(text, /Peak 2,789 ft/i);
  assert.doesNotMatch(text, /treeline/i);
  assert.deepEqual(ui.errors, []);
});

for (const size of ["desktop", "phone", "relief"])
  test(`the treeline is drawn only when asked, at its own height, on ${size}`, async (t) => {
    const ui = await openPage(t, sizes[size]),
      { page, $ } = ui;
    await page.clock.setFixedTime(NOON);
    await mountAlpine(ui, {
      ...sizes[size].options,
      layers: { lifts: false, trails: false, places: false, water: false },
    });
    await ui.set({ time: "Midday", weather: "Clear" });
    // Straight down, no slope hides another and the whole ring is in view.
    await page.evaluate(() => map.camera("Top-Down"));
    await ui.frames();
    const choice = page.getByRole("switch", { name: /^Treeline/ });
    const layers = async (use) => {
      await ui.click("Layers");
      await use();
      await ui.click("Layers");
      // The button fades out of its pressed look.
      await page.waitForTimeout(300);
      await ui.frames();
    };
    const toggle = () => layers(() => choice.click());
    await layers(async () => assert.equal(await choice.isChecked(), false));
    const plain = await ui.shot("treeline off " + size);
    await toggle();
    const drawn = await ui.shot("treeline on " + size);
    await toggle();
    assert.ok(
      changed(plain, await ui.shot("treeline off again " + size)) < 30,
      "nothing of it stays",
    );
    await toggle();
    const ratio = plain.width / sizes[size].width,
      line = [];
    for (let i = 0; i < plain.data.length; i += 4)
      if (Math.abs(plain.data[i] - drawn.data[i]) > 40) {
        const k = i / 4;
        line.push([
          (k % plain.width) / ratio,
          Math.floor(k / plain.width) / ratio,
        ]);
      }
    assert.ok(line.length > 150, line.length + " pixels of line");
    assert.ok(line.length < 0.03 * plain.width * plain.height, "it is thin");

    // The readout under some of its points gives the height that the panel gives.
    const heights = [];
    for (let i = 1; i < 8; i++) {
      const [x, y] = line[Math.floor((line.length * i) / 8)];
      const clear = await page.evaluate(
        ([x, y]) =>
          document
            .querySelector("#host")
            .firstElementChild.shadowRoot.elementFromPoint(x, y)?.id === "map",
        [x, y],
      );
      if (!clear) continue;
      await page.mouse.click(x, y);
      const text = await words($("output"));
      heights.push(+text.match(/Elevation ([\d,]+) ft/i)[1].replace(",", ""));
      await page.keyboard.press("Escape");
      await $("#feature").waitFor({ state: "hidden" });
      // A second click soon after would count as a double click.
      await page.waitForTimeout(400);
    }
    assert.ok(heights.length >= 3, "the line is where a visitor can point");
    for (const feet of heights)
      assert.ok(Math.abs(feet - 2300) < 60, heights.join(", "));
    assert.deepEqual(ui.errors, []);
  });

for (const [width, height, least] of [
  [390, 844, 82],
  [360, 640, 75],
])
  test(`altitudes leave a ${width}×${height} phone its mountain`, async (t) => {
    const ui = await openPage(t, { width, height, touch: true, dpr: 3 });
    await mountAlpine(ui, { layers: { treeline: true } });
    await ui.frames();
    await ui.shot(`altitudes ${width}`);
    const { open, problems } = await layout(ui.page);
    assert.deepEqual(problems, []);
    assert.ok(open >= least, `${open}% is open`);
    assert.ok((await labels(ui)).includes("Testberg · 2,789 ft"));
    await expandReport(ui);
    assert.deepEqual((await layout(ui.page)).problems, []);
    assert.deepEqual(ui.errors, []);
  });

test("a dense stand draws each tree exactly once through bough transitions", async (t) => {
  const ui = await openPage(t, sizes.desktop);
  const views = await ui.page.evaluate(async () => {
    const { forest } = await import("/engine/forest.js");
    const { arrange } = await import("/engine/prepare.js");
    const T = window.THREE;
    const renderer = new T.WebGLRenderer({ alpha: true });
    // Each 10 m square holds one tree. Read each batch separately from above
    // to detect both gaps and overlapping crowns when the pool fills.
    const side = 65,
      span = side * 10,
      half = span / 2;
    const cellPixels = 30,
      size = side * cellPixels;
    renderer.setSize(size, size);
    const trees = Array.from({ length: side ** 2 }, (_, i) => [
      (i % side) * 10 - half + 5,
      0,
      Math.floor(i / side) * 10 - half + 5,
      8,
    ]);
    const gl = renderer.getContext();
    const { loadSprays } = await import("/engine/astra/boughs.js");
    const grove = forest({ ...arrange(trees), sprays: await loadSprays() }, gl);
    const camera = new T.OrthographicCamera(-half, half, half, -half, 1, 5000);
    camera.up.set(0, 0, -1);
    const scene = new T.Scene();
    scene.add(grove.group, grove.hero);
    const material = new T.MeshLambertMaterial();
    material.onBeforeCompile = (shader) => {
      // The forest expects its lights written out, as the map's material has them.
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <lights_fragment_begin>",
        T.ShaderChunk.lights_fragment_begin,
      );
      grove.shade(shader);
    };
    const close = material.clone();
    close.defines = { BOUGHS: 1 };
    close.onBeforeCompile = material.onBeforeCompile;
    const pixels = new Uint8Array(size * size * 4);
    function crowns(batch) {
      scene.overrideMaterial = batch === grove.hero ? close : material;
      const visible = grove.hero.visible;
      grove.group.visible = batch === grove.group;
      grove.hero.visible = batch === grove.hero;
      renderer.render(scene, camera);
      gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      grove.hero.visible = visible;
      grove.group.visible = true;
      const cells = new Set();
      for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++)
          if (pixels[(y * size + x) * 4 + 3])
            cells.add(
              Math.floor(y / cellPixels) * side + Math.floor(x / cellPixels),
            );
      return cells;
    }
    const result = [];
    for (const range of [350, 900, 2100, 500]) {
      camera.position.y = range;
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld();
      grove.thin(camera.position, new T.Vector3(), 0, camera);
      const detail = grove.hero.visible ? crowns(grove.hero) : new Set(),
        cones = crowns(grove.group);
      result.push({
        range,
        detail: detail.size,
        cones: cones.size,
        all: new Set([...detail, ...cones]).size,
        center: detail.has((trees.length - 1) / 2),
      });
    }
    grove.dispose();
    renderer.dispose();
    return result;
  });
  assert.deepEqual(ui.errors, []);
  for (const v of views) {
    assert.equal(v.all, 65 ** 2, "every tree remains visible");
    assert.equal(v.detail + v.cones, v.all, "each has just one crown");
    assert.equal(v.center, v.range < 2000);
    if (v.range === 2100) assert.equal(v.detail, 0);
    else assert.ok(v.detail >= 2500 && v.detail <= 4000, JSON.stringify(v));
  }
});

/** The part of a 900×600 picture that the mountain fills in both views below. */
const MOUNTAIN = [200, 230, 500, 320];
/**
 * The invented resort with stands of trees, from its overview and from close by.
 * Gives a function that takes a picture of the ground alone.
 */
async function mountWeather(ui, options = {}) {
  await ui.page.evaluate(async (options) => {
    const raw = resort({}, { trees: (x) => 2 * +(Math.sin(x / 70) > 0) });
    raw.mountain.cameras[1] = {
      name: "Close",
      target: [500, 500],
      eye: [330, 240, 420],
    };
    window.map = mountSkiMap(document.querySelector("#host"), raw, options);
    await map.ready;
    const style = document.createElement("style");
    style.textContent =
      ":host([bare]) * { visibility: hidden !important } :host([bare]) #map { visibility: visible !important }";
    document.querySelector("#host").firstElementChild.shadowRoot.append(style);
    map.set({ layers: { lifts: false, trails: false } });
  }, options);
  const bare = (on) =>
    ui.page.evaluate(
      (on) =>
        document
          .querySelector("#host")
          .firstElementChild.toggleAttribute("bare", on),
      on,
    );
  return async (name) => {
    await bare(true);
    await ui.frames();
    const shot = await ui.shot(name);
    await bare(false);
    return shot;
  };
}
const mountainDetail = (shot) => patch(shot, MOUNTAIN).contrast(3);
/** The share of the mountain whose green is below `limit`. */
function mountainShade(shot, limit) {
  const { at, wide, high } = patch(shot, MOUNTAIN);
  let n = 0;
  for (let y = 0; y < high; y++)
    for (let x = 0; x < wide; x++) n += +(at(x, y) < limit);
  return n / wide / high;
}
const mountainLight = (shot) => perceived(colorAt(shot, 450, 390, 100))[0];

test("no weather hides the mountain, and each kind has a look of its own", async (t) => {
  const ui = await openPage(t, { width: 900, height: 600 }),
    ground = await mountWeather(ui);
  await ui.shaped();
  // The share of the detail in clear air that has to stay.
  const least = {
    overview: { Overcast: 0.72, Snow: 0.7, Rain: 0.59, Fog: 0.41 },
    close: { Overcast: 0.8, Snow: 0.8, Rain: 0.67, Fog: 0.61 },
  };
  for (const [camera, view] of ["overview", "close"].entries()) {
    await ui.page.evaluate((i) => map.camera(i), camera);
    // Night is darkest from far away.
    for (const time of view === "close" ? ["Midday"] : ["Midday", "Night"]) {
      const detail = {},
        light = {};
      for (const weather of ["Clear", "Overcast", "Snow", "Rain", "Fog"]) {
        await ui.set({ time, weather });
        const shot = await ground(`${weather} ${time} ${view}`);
        detail[weather] = mountainDetail(shot);
        light[weather] = mountainLight(shot);
      }
      for (const [weather, share] of Object.entries(least[view])) {
        const kept = detail[weather] / detail.Clear;
        assert.ok(kept > share, `${weather}, ${time}, ${view}: ${kept}`);
        if (["Overcast", "Snow"].includes(weather))
          assert.ok(detail.Fog < 0.9 * detail[weather], `${weather} ${time}`);
      }
      assert.ok(light.Fog > light.Snow + 2, `pale fog, ${time}, ${view}`);
      assert.ok(light.Rain < light.Snow - 2, `dark rain, ${time}, ${view}`);
    }
  }
  assert.deepEqual(ui.errors, []);
});

for (const [size, setup] of Object.entries({
  desktop: { width: 1440, height: 900 },
  phone: { width: 390, height: 844, touch: true, dpr: 2 },
}))
  test(`falling snow and rain leave the map open on ${size}`, async (t) => {
    const ui = await openPage(t, setup);
    await ui.mount(null);
    /** How much of the map the flakes cover, and how many pixels they touch. */
    const cover = async (weather) => {
      await ui.set({ time: "Midday", weather });
      await ui.frames();
      return ui.$("#snow").evaluate((el) => {
        const { data } = el
          .getContext("2d")
          .getImageData(0, 0, el.width, el.height);
        let sum = 0,
          touched = 0;
        for (let i = 3; i < data.length; i += 4) {
          sum += data[i] / 255;
          touched += +(data[i] > 40);
        }
        return { share: (400 * sum) / data.length, touched };
      });
    };
    const snow = await cover("Snow"),
      rain = await cover("Rain");
    for (const [name, { share, touched }, most] of [
      ["snow", snow, 0.2],
      ["rain", rain, 0.2],
    ]) {
      assert.ok(share < most, `${name} covers ${share}%`);
      assert.ok(touched > 1000, `${name} shows on ${touched} pixels`);
    }
    assert.deepEqual(ui.errors, []);
  });

for (const renderer of ["3d", "2d"])
  test(`hiding the weather gives one soft light at any hour, in ${renderer}`, async (t) => {
    const ui = await openPage(t, { width: 900, height: 700 }),
      ground = await mountWeather(ui, {
        renderer: renderer === "2d" ? "2d" : undefined,
      });
    if (renderer === "3d") await ui.shaped();
    const clear = {},
      soft = {};
    for (const time of ["Midday", "Night"]) {
      await ui.set({ time, weather: "Clear" });
      clear[time] = await ground(`clear ${time} ${renderer}`);
    }
    // The button, and then the switch in Layers.
    await ui.set({ weather: "Snow" });
    const snowing = await ground("snow " + renderer);
    await ui.click("Hide weather");
    const hidden = await ground("hidden " + renderer);
    await ui.click("Show weather");
    const back = await ground("back " + renderer);
    assert.ok(differing(snowing, back) < 500, "the weather comes back");
    await ui.toggle("Weather");
    for (const time of [
      "Midday",
      "Night",
      "Golden Hour",
      "Alpenglow",
      "Morning",
    ]) {
      await ui.set({ time });
      soft[time] = await ground(`soft ${time} ${renderer}`);
      assert.ok(
        differing(soft[time], soft.Midday) < 900 * 700 * 0.01,
        time + " looks like midday",
      );
      // Nothing lies in the dark.
      const dark = mountainShade(soft[time], 60);
      assert.ok(dark < 0.045, `${dark} of the mountain is dark, ${time}`);
    }
    assert.ok(differing(soft.Night, hidden) < 500, "switch and button");
    const light = mountainLight(soft.Night);
    assert.ok(light > mountainLight(clear.Night) + 30, "night: " + light);
    // Shade is lighter than in the midday sun, and the relief stays.
    assert.ok(
      mountainShade(soft.Midday, 110) < 0.6 * mountainShade(clear.Midday, 110),
      `${mountainShade(soft.Midday, 110)} and ${mountainShade(clear.Midday, 110)}`,
    );
    const shape = mountainDetail(soft.Midday) / mountainDetail(clear.Midday);
    assert.ok(shape > 0.45 && shape < 0.95, "contrast: " + shape);
    assert.deepEqual(ui.errors, []);
  });

/** The mean red, green and blue in part of a picture. */
function tint({ data, width }, [left, top, wide, high]) {
  const sum = [0, 0, 0];
  for (let y = top; y < top + high; y++)
    for (let x = left; x < left + wide; x++)
      for (const c of [0, 1, 2]) sum[c] += data[4 * (y * width + x) + c];
  return sum.map((v) => v / wide / high);
}

test("a slope in the shade takes warm light from the sunlit snow across the valley", async (t) => {
  const seen = [];
  // Two places on one mountain. The evening sun stands in the west, and both lie in
  // the shade of a slope that falls to the east. Only the one in the south has
  // another slope across from it.
  for (const z of [-1200, 1000]) {
    const ui = await openPage(t, { width: 900, height: 600 });
    await mountGround(ui, {
      ground: (x, z) =>
        600 +
        0.6 * Math.max(0, 700 - x) +
        (z > 0 ? 0.6 * Math.max(0, x - 800) * Math.min(1, z / 200) : 0),
      trees: () => 0,
      at: [500, z],
      eye: [190, 160, 40],
    });
    await ui.set({ time: "Golden Hour" });
    await ui.frames();
    seen.push(tint(await ui.shot("slope at " + z), [350, 200, 200, 200]));
    assert.deepEqual(ui.errors, []);
  }
  t.diagnostic(JSON.stringify(seen));
  const [[red, , blue], [lit, , cool]] = seen;
  assert.ok(red < blue, "the slope lies in the shade");
  assert.ok(lit > red + 8, `red ${red} alone and ${lit} in the valley`);
  assert.ok(lit - red > 1.5 * (cool - blue), "the light is that of the sun");
});

test("snow shines toward a low sun and is dull on the other side", async (t) => {
  const seen = [];
  for (const side of [1, -1]) {
    const ui = await openPage(t, { width: 900, height: 600 });
    // Almost along flat snow, with the evening sun ahead and then behind.
    await mountGround(ui, { ground: () => 600, trees: () => 0, eye: [260 * side, 34, 105 * side] }); // prettier-ignore
    await ui.set({ time: "Golden Hour" });
    await ui.frames();
    seen.push(
      tint(await ui.shot("sheen " + seen.length), [150, 250, 600, 200]),
    );
    assert.deepEqual(ui.errors, []);
  }
  t.diagnostic(JSON.stringify(seen));
  const [ahead, behind] = seen.map(([r, g, b]) => (r + g + b) / 3);
  assert.ok(ahead > behind + 8, `${ahead} ahead and ${behind} behind`);
  // A sheen is not a mirror.
  assert.ok(seen[0][2] < 250, "blue is not clipped: " + seen[0][2]);
});

test("a cliff far away has beds of rock, and no pattern that repeats", async (t) => {
  const ui = await openPage(t, { width: 900, height: 600 });
  // 52 degrees, all of it rock, from 1.6 km away.
  await mountGround(ui, {
    ground: (x) => 600 + 1.28 * (x + 2000),
    eye: [-1250, 700, 0],
  });
  const { data, width } = await ui.shot("far cliff"),
    [left, top, wide, high] = [200, 150, 500, 300],
    at = (x, y) => data[4 * ((top + y) * width + left + x) + 1],
    mean = (list) => list.reduce((a, b) => a + b) / list.length,
    spread = (list) => {
      const middle = mean(list);
      return Math.sqrt(mean(list.map((v) => (v - middle) ** 2)));
    };
  const rows = Array.from({ length: high }, (_, y) =>
      Array.from({ length: wide }, (_, x) => at(x, y)),
    ),
    columns = Array.from({ length: wide }, (_, x) =>
      mean(rows.map((r) => r[x])),
    ),
    dark = mean(rows.flat());
  assert.ok(dark < 130, "it is rock: " + dark);
  /** How alike the picture is to itself so many pixels to the side. */
  const alike = (step) => {
    let both = 0,
      own = 0;
    for (const row of rows) {
      const middle = mean(row);
      for (let x = 0; x < wide - step; x++) {
        both += (row[x] - middle) * (row[x + step] - middle);
        own += (row[x] - middle) ** 2;
      }
    }
    return both / own;
  };
  // Beds are long, so a picture is like itself for a while. It repeats where it
  // becomes more alike again farther on.
  let most = 0,
    least = 1;
  for (let step = 1; step < 200; step++) {
    const now = alike(step);
    least = Math.min(least, now);
    most = Math.max(most, now - least);
  }
  const beds = spread(rows.map(mean)) / spread(columns);
  t.diagnostic(JSON.stringify({ most, beds, dark }));
  assert.ok(most < 0.25, "it repeats: " + most);
  assert.ok(beds > 1, "rows differ more than columns: " + beds);
  assert.deepEqual(ui.errors, []);
});

test("open snow keeps its relief in soft light", async (t) => {
  const ui = await openPage(t, { width: 900, height: 600 });
  await ui.page.evaluate(async () => {
    const raw = resort({}, { trees: () => 0 });
    window.map = mountSkiMap(document.querySelector("#host"), raw);
    await map.ready;
    map.set({
      time: "Night",
      weather: "Fog",
      layers: {
        lifts: false,
        trails: false,
        water: false,
        places: false,
        weather: false,
      },
    });
  });
  await groundOnly(ui.page);
  await ui.shaped();
  const shot = await ui.shot("open snow in soft light");
  let low = 100,
    high = 0;
  for (let x = 220; x < 700; x += 20)
    for (let y = 260; y < 540; y += 20) {
      const [light] = perceived(colorAt(shot, x, y, 6));
      low = Math.min(low, light);
      high = Math.max(high, light);
    }
  assert.ok(high - low > 8, `snow goes from ${low} to ${high}`);
  assert.ok(low > 60, "the darkest snow: " + low);
  assert.deepEqual(ui.errors, []);
});

test("zooming and panning never change the shadows of the forest", async (t) => {
  const ui = await openPage(t, sizes.desktop);
  const maps = await ui.page.evaluate(async () => {
    const { forest } = await import("/engine/forest.js");
    const { arrange } = await import("/engine/prepare.js");
    const T = window.THREE;
    const renderer = new T.WebGLRenderer();
    renderer.setSize(64, 64);
    renderer.shadowMap.enabled = true;
    const trees = [];
    for (let x = -600; x < 600; x += 21)
      for (let z = -600; z < 600; z += 21) trees.push([x, 0, z, 15]);
    const grove = forest(arrange(trees), renderer.getContext()),
      light = new T.DirectionalLight(),
      scene = new T.Scene(),
      camera = new T.PerspectiveCamera(36, 1, 4, 34000),
      size = 1024;
    light.position.set(500, 700, 300);
    light.castShadow = true;
    light.shadow.mapSize.setScalar(size);
    Object.assign(light.shadow.camera, {
      left: -900,
      right: 900,
      bottom: -900,
      top: 900,
      far: 3000,
    });
    scene.add(grove.group, grove.hero, light);
    const maps = [];
    for (const [range, x = 0] of [
      [9000],
      [6000],
      [4100],
      [3900],
      [2100],
      [1900],
      [900],
      [300],
      [300, 450],
    ]) {
      const focus = new T.Vector3(x, 0, 0);
      camera.position.set(x, range, 1);
      camera.lookAt(focus);
      camera.updateMatrixWorld();
      grove.thin(camera.position, focus, 0, camera);
      renderer.render(scene, camera);
      const pixels = new Uint8Array(size * size * 4);
      renderer.readRenderTargetPixels(
        light.shadow.map,
        0,
        0,
        size,
        size,
        pixels,
      );
      maps.push(pixels);
    }
    const result = maps.map((map) => {
      let changed = 0,
        trees = 0;
      for (let i = 0; i < map.length; i += 4) {
        // An empty texel is as far as it gets.
        if (map[i] < 255) trees++;
        if ([0, 1, 2, 3].some((k) => map[i + k] !== maps[0][i + k])) changed++;
      }
      return { trees, changed };
    });
    grove.dispose();
    renderer.dispose();
    return result;
  });
  assert.ok(maps[0].trees > 5000, "the trees cast shadows");
  for (const { changed } of maps) assert.equal(changed, 0);
  assert.deepEqual(ui.errors, []);
});

test("3D water traces a narrow creek and a concave pond across the snow", async (t) => {
  const ui = await openPage(t, { width: 800, height: 500 });
  await ui.page.evaluate(async () => {
    const raw = resort({}, { ground: () => 600, trees: () => 0 });
    raw.streams.features = [
      {
        path: [
          [-14, -110],
          [-14, 120],
        ],
      },
      {
        lake: true,
        path: [
          [4, -100],
          [100, -100],
          [100, 100],
          [4, 100],
          [4, 10],
          [18, 10],
          [18, -10],
          [4, -10],
        ],
      },
    ];
    // Some sources repeat a shoreline in the opposite order.
    raw.streams.features.push({
      lake: true,
      path: raw.streams.features[1].path.toReversed(),
    });
    raw.mountain.cameras = [
      { name: "Water", target: [0, 0], eye: [0, 100, 0.01], width_m: 110 },
    ];
    window.map = mountSkiMap(document.querySelector("#host"), raw);
    await map.ready;
  });
  await groundOnly(ui.page);
  await ui.shaped();
  const show = async (water) => {
    await ui.set({
      time: "Midday",
      weather: "Clear",
      layers: {
        water,
        trees: false,
        places: false,
        lifts: false,
        trails: false,
      },
    });
    await ui.frames();
    return ui.shot("water-" + water);
  };
  const clear = await show(false),
    wet = await show(true);
  const sample = (frame, x, z = 0) =>
    colorAt(frame, Math.round(400 + x * 7.7), Math.round(250 + z * 7.7), 3);
  for (const [x, z] of [
    [-14, 0],
    [10, 18],
    [36, 0],
  ]) {
    const [r, g, b] = sample(wet, x, z);
    assert.ok(
      b > r + 25 && g > r + 20 && g < 175,
      "cool dark water at " + [x, z] + " " + [r, g, b],
    );
    assert.ok(sample(clear, x, z)[0] > r + 60);
  }
  for (const x of [-4, 10])
    assert.deepEqual(sample(wet, x), sample(clear, x), "snow at " + x);
  // The pond is made of triangles. No snow shows through between them.
  for (let y = 80; y < 420; y++)
    for (let x = 620; x < 790; x++) {
      const at = (y * 800 + x) * 4;
      assert.ok(wet.data[at] < 200, "open water at " + [x, y]);
    }
  const off = await show(false);
  assert.ok(clear.data.equals(off.data));
  const frozen = await show(true);
  assert.ok(frozen.data.equals(wet.data));
  await ui.page.emulateMedia({ reducedMotion: "no-preference" });
  await ui.page.waitForTimeout(480);
  await ui.frames();
  const moving = await ui.shot("ripples");
  let glints = 0;
  for (let y = 50; y < 450; y++)
    for (let x = 280; x < 305; x++) {
      const at = (y * 800 + x) * 4 + 1;
      if (Math.abs(moving.data[at] - wet.data[at]) > 4) glints++;
    }
  assert.ok(glints > 50, "creek glints move");
  assert.deepEqual(ui.errors, []);
});

test("3D water has its own width, goes under runs and freezes on high ground", async (t) => {
  const ui = await openPage(t, { width: 800, height: 500 });
  const river = [
      [-60, -1900],
      [-60, 1900],
    ],
    pond = (x) => [
      [x, -30],
      [x + 50, -30],
      [x + 50, 30],
      [x, 30],
      [x, -30],
    ];
  const draw = async (name, height, features, trails = []) => {
    await ui.page.evaluate(
      async ({ height, features, trails }) => {
        window.map?.destroy();
        // The land falls sideways under the water, like a hillside.
        const raw = resort(
          {},
          { ground: (x, z) => height - 0.02 * z + 0.2 * x, trees: () => 0 },
        );
        raw.mountain.elevation = { summit_m: 1000, base_m: 500 };
        raw.streams.features = features;
        raw.trails.features = trails;
        raw.mountain.cameras = [
          { name: "Water", target: [0, 0], eye: [0, 150, 0.01], width_m: 160 },
        ];
        window.map = mountSkiMap(document.querySelector("#host"), raw);
        await map.ready;
      },
      { height, features, trails },
    );
    await groundOnly(ui.page);
    await ui.set({
      time: "Midday",
      weather: "Clear",
      layers: { trees: false, places: false, lifts: false, trails: false },
    });
    await ui.frames();
    return ui.shot("kinds-" + name);
  };
  // Open water is much bluer than snow or ice.
  const wet = ({ data }, x, y) => {
    const at = (y * 800 + x) * 4;
    return data[at + 2] > data[at] + 45 && data[at] < 110;
  };
  const count = (shot, [west, east], [north, south]) => {
    let n = 0;
    for (let y = north; y < south; y++)
      for (let x = west; x < east; x++) n += wet(shot, x, y);
    return n / (south - north);
  };
  const line = (extra) => ({ path: river, ...extra }),
    west = [0, 400],
    all = [60, 440];
  const wide = await draw("wide", 520, [line({ kind: "river", width_m: 20 })]),
    narrow = await draw("narrow", 520, [line({ kind: "river", width_m: 6 })]);
  const [broad, slim] = [wide, narrow].map((shot) => count(shot, west, all));
  assert.ok(slim > 15 && broad > 2.4 * slim, `${broad} px and ${slim} px wide`);
  const run = {
    id: "run",
    name: "Run",
    difficulty: "easy",
    path: [
      [-300, 0],
      [300, 0],
    ],
  };
  const creek = line({ kind: "canal", width_m: 7 }),
    under = await draw("run", 520, [creek], [run]);
  assert.ok(count(under, west, [235, 265]) < 1, "snow bridges it at the run");
  assert.ok(count(under, west, [60, 130]) > 8, "and it opens beside it");
  const buried = await draw("culvert", 520, [{ ...creek, underground: true }]);
  assert.equal(count(buried, west, all), 0);
  const lake = (x) => ({ kind: "lake", lake: true, path: pond(x) }),
    low = await draw("low", 520, [lake(-25)]),
    high = await draw("high", 900, [lake(-25)]);
  const middle = (shot) => colorAt(shot, 400, 250, 20);
  assert.ok(middle(low)[0] < 90, "open in the valley " + middle(low));
  assert.ok(middle(high)[0] > 110, "frozen high up " + middle(high));
  const dry = await draw("dry", 900, [{ ...creek, underground: true }]),
    [snow, ice] = [middle(dry), middle(high)];
  assert.ok(snow[0] - snow[2] > ice[0] - ice[2] + 8, `${snow} and ${ice}`);
  assert.deepEqual(ui.errors, []);
});

test("3D sky separates sunrise, daylight, evening, night and storm light", async (t) => {
  const ui = await openPage(t, { width: 800, height: 500 });
  await ui.page.evaluate(async () => {
    const raw = resort();
    // The colors differ most halfway up the sky, and this tilt brings that
    // part to the upper edge.
    raw.mountain.cameras[0].eye = [1000, 640, 2500];
    window.map = mountSkiMap(document.querySelector("#host"), raw);
    await map.ready;
  });
  await groundOnly(ui.page);
  const light = async (time, weather = "Clear") => {
    await ui.set({ time, weather, layers: { weather: true } });
    await ui.frames();
    return colorAt(await ui.shot(time + weather), 185, 48, 20);
  };
  const noon = await light("Midday"),
    morning = await light("Morning"),
    gold = await light("Golden Hour"),
    pink = await light("Alpenglow"),
    night = await light("Night");
  assert.ok(noon[2] > noon[0] + 45);
  assert.ok(morning[0] > noon[0] + 20);
  assert.ok(gold[0] > gold[2] + 30 && pink[0] > pink[1] + 30);
  assert.ok(night[1] < noon[1] - 40 && night[2] < noon[2] - 60);
  for (const weather of ["Overcast", "Snow", "Rain"]) {
    const storm = await light("Midday", weather);
    assert.ok(storm[2] - storm[0] < noon[2] - noon[0], weather);
  }
  assert.deepEqual(ui.errors, []);
});

test("roof snow changes from daylight to pink alpenglow and blue night", async (t) => {
  const ui = await openPage(t, { width: 640, height: 480 });
  await ui.page.evaluate(async () => {
    const raw = resort();
    raw.lodges.lodges = raw.lodges.places = [];
    raw.lodges.buildings = [
      {
        height_m: 12,
        path: [
          [400, 390],
          [440, 390],
          [440, 450],
          [400, 450],
          [400, 390],
        ],
      },
    ];
    raw.mountain.cameras[0] = {
      name: "Roof",
      target: [420, 420],
      eye: [0, 90, 1],
    };
    window.map = mountSkiMap(document.querySelector("#host"), raw);
    await map.ready;
    map.set({
      weather: "Clear",
      layers: { lifts: false, trees: false, trails: false },
    });
  });
  await groundOnly(ui.page);
  await ui.shaped();
  const tint = async (time) => {
    await ui.page.evaluate((time) => map.set({ time }), time);
    await ui.frames();
    const { data, width } = await ui.shot("roof " + time);
    // Look at the west pitch, facing the setting sun.
    let red = 0;
    for (let y = 210; y < 270; y++)
      for (let x = 220; x < 260; x++) {
        const at = 4 * (y * width + x);
        red += data[at] - data[at + 2];
      }
    return red / 2400;
  };
  const day = await tint("Midday"),
    dusk = await tint("Alpenglow"),
    night = await tint("Night");
  assert.deepEqual(ui.errors, []);
  assert.ok(
    night < 0 && dusk > day + 30 && night < dusk - 50,
    JSON.stringify({ day, dusk, night }),
  );
});

test("glacial water deepens away from the snow and reflects the sky at grazing angles", async (t) => {
  const ui = await openPage(t, { width: 800, height: 500 });
  await ui.page.evaluate(async () => {
    const raw = resort({}, { ground: () => 500, trees: () => 0 });
    raw.streams.features = [
      {
        lake: true,
        kind: "lake",
        path: [
          [-30, -700],
          [30, -700],
          [30, 700],
          [-30, 700],
        ],
      },
    ];
    raw.trails.features = [];
    raw.mountain.cameras = [
      [0, 100, 0.01],
      [0, 13, 195],
    ].map((eye, i) => ({
      name: "View " + i,
      target: [0, 0],
      eye,
      width_m: 120,
    }));
    window.map = mountSkiMap(document.querySelector("#host"), raw);
    await map.ready;
  });
  await groundOnly(ui.page);
  await ui.set({
    time: "Midday",
    weather: "Clear",
    layers: { trees: false, places: false, lifts: false, trails: false },
  });
  await ui.frames(6);
  const above = await ui.shot("glacial-banks"),
    deep = colorAt(above, 400, 250, 35),
    shallows = colorAt(above, 600, 250, 5);
  await ui.page.evaluate(() => map.camera(1));
  await ui.frames(6);
  const sky = colorAt(await ui.shot("glacial-horizon"), 400, 250, 20);
  t.diagnostic(JSON.stringify({ deep, shallows, sky }));
  assert.ok(deep[2] - deep[1] > 35, "deep blue below the eye");
  assert.ok(shallows[1] > deep[1] + 35, "turquoise in the shallows");
  assert.ok(sky[0] > deep[0] + 55, "reflected light grows towards the horizon");
  assert.deepEqual(ui.errors, []);
});

test("trees on the far shore reflect on their side of open water", async (t) => {
  const ui = await openPage(t, { width: 800, height: 500 });
  await ui.page.evaluate(async () => {
    const raw = resort(
      {},
      {
        ground: () => 500,
        trees: (x, z) => (z < -85 && z > -135 && x < 0 ? 2 : 0),
      },
    );
    raw.streams.features = [
      {
        lake: true,
        kind: "pond",
        path: [
          [-220, -80],
          [220, -80],
          [220, 260],
          [-220, 260],
        ],
      },
    ];
    raw.trails.features = [];
    raw.mountain.cameras = [
      { name: "Water", target: [0, 0], eye: [0, 22, 150], width_m: 200 },
    ];
    window.map = mountSkiMap(document.querySelector("#host"), raw);
    await map.ready;
  });
  await groundOnly(ui.page);
  await ui.set({
    time: "Midday",
    weather: "Clear",
    layers: { trees: true, places: false, lifts: false, trails: false },
  });
  await ui.shaped();
  const forest = await ui.shot("reflected-trees");
  await ui.set({ layers: { trees: false } });
  await ui.frames(5);
  const clear = await ui.shot("reflected-snow");
  // The shore is near row 211. Count only the water below it and away from the banks.
  const changed = (x0) => {
    let pixels = 0;
    for (let y = 240; y < 310; y++)
      for (let x = x0; x < x0 + 180; x++) {
        const i = 4 * (800 * y + x);
        if (Math.abs(forest.data[i + 1] - clear.data[i + 1]) > 12) pixels++;
      }
    return pixels;
  };
  const left = changed(140),
    right = changed(480);
  t.diagnostic(JSON.stringify({ left, right }));
  assert.ok(
    left > 200 && left > 3 * right,
    "only the wooded side reflects trees",
  );
  assert.deepEqual(ui.errors, []);
});

test("lift steel and ropes follow the sun, and soft daylight ignores the hour", async (t) => {
  const ui = await openPage(t, sizes.phone);
  const result = await ui.page.evaluate(async () => {
    const { createLifts } = await import("/engine/lifts.js");
    const T = window.THREE,
      renderer = new T.WebGLRenderer();
    renderer.setSize(320, 240);
    const target = new T.WebGLRenderTarget(320, 240);
    renderer.setRenderTarget(target);

    const scene = new T.Scene(),
      light = new T.DirectionalLight(0xffffff, 2.1),
      fill = new T.AmbientLight(0xffeed9, 1.9),
      feature = {
        name: "Test",
        archetype: "gondola",
        seats: 6,
        path: [
          [0, 0],
          [160, 0],
          [330, 0],
        ],
      },
      lifts = createLifts(scene, [feature], () => 0);
    scene.add(light, fill);
    function paint(
      part,
      center,
      { night = false, soft = false, along = false } = {},
    ) {
      const camera = new T.OrthographicCamera(-12, 12, 9, -9, 1, 200);
      camera.position.set(...center);
      camera.position.z += 40;
      camera.lookAt(...center);
      lifts.update({ night });
      light.position.set(along ? 5 : 0, 0.1, 1);
      fill.intensity = soft ? 2.5 : 1.9;
      lifts.sun(light.position, {
        dark: soft ? 0.3 : 0.52,
        color: night && !soft ? 0x0c1a48 : 0x1c6fce,
      });
      lifts.tick(0, camera);
      for (const mesh of lifts.group.children)
        mesh.visible = part.test(mesh.name);
      renderer.render(scene, camera);
      const data = new Uint8Array(320 * 240 * 4);
      renderer.readRenderTargetPixels(target, 0, 0, 320, 240, data);
      return data;
    }
    function change(part, center, from, to) {
      const a = paint(part, center, from),
        b = paint(part, center, to);
      return a.reduce(
        (sum, x, i) => sum + (from.along ? b[i] - x : Math.abs(x - b[i])),
        0,
      );
    }
    const rope = /Haul ropes/,
      all = /tower|Haul ropes|gondola|terminal/;
    const off = change(
      all,
      [160, 28, 0],
      { night: true, soft: true },
      { soft: true },
    );
    const glint = change(rope, [80, 23, 0], { along: true }, {});
    // Compare a band across the cylindrical mast, away from the number plate.
    const steel = paint(/^tower detail$/, [160, 17, 0]);
    let highlighted = 0;
    for (let y = 40; y < 200; y++)
      for (let x = 144; x < 176; x++)
        if (steel[4 * (y * 320 + x)] > 190) highlighted++;
    renderer.dispose();
    return { off, glint, highlighted };
  });
  assert.deepEqual(ui.errors, []);
  assert.equal(result.off, 0, "Weather off at night matches soft daylight");
  assert.ok(result.glint > 200, "the sun glints across the rope");
  assert.ok(result.highlighted > 140, "the mast catches a bright highlight");
});

test("only operating cabins and bubble hoods glow at night and golden hour", async (t) => {
  const ui = await openPage(t, sizes.phone);
  const changes = await ui.page.evaluate(async () => {
    const { createLifts } = await import("/engine/lifts.js");
    const T = window.THREE,
      renderer = new T.WebGLRenderer();
    renderer.setSize(256, 256);
    const target = new T.WebGLRenderTarget(256, 256);
    renderer.setRenderTarget(target);
    const results = [];
    for (const archetype of ["gondola", "bubble-6"]) {
      const scene = new T.Scene(),
        light = new T.DirectionalLight(0xffffff, 1.45),
        feature = {
          archetype,
          name: "Cabin",
          seats: 6,
          path: [
            [0, 0],
            [500, 0],
          ],
        },
        lifts = createLifts(scene, [feature], () => 0),
        camera = new T.OrthographicCamera(-12, 12, 12, -12, 1, 100);
      scene.add(light, new T.AmbientLight(0x93afff, 1.9));
      light.position.set(-5, 3, 1);
      camera.position.set(32, 14, 40);
      camera.lookAt(32, 14, 0);
      for (const color of [0x0c1a48, 0x6a5aa8, 0x1c6fce]) {
        function render(closed) {
          // Selection fixes the paint tint across the two operating states.
          lifts.update({
            night: color === 0x0c1a48,
            closed: () => closed,
            highlight: feature,
          });
          lifts.sun(light.position, { color, dark: 0.52 });
          lifts.tick(0, camera);
          for (const mesh of lifts.group.children)
            mesh.visible = mesh.name.startsWith(archetype);
          renderer.render(scene, camera);
          const pixels = new Uint8Array(256 * 256 * 4);
          renderer.readRenderTargetPixels(target, 0, 0, 256, 256, pixels);
          return pixels;
        }
        const running = render(false),
          stopped = render(true);
        let warm = 0;
        for (let i = 0; i < running.length; i += 4)
          if (running[i] - stopped[i] > 10 + running[i + 2] - stopped[i + 2])
            warm++;
        results.push({ archetype, color, warm });
      }
    }
    renderer.dispose();
    return results;
  });
  assert.deepEqual(ui.errors, []);
  for (const { archetype, color, warm } of changes)
    assert.ok(
      color === 0x1c6fce ? warm === 0 : warm > 100,
      archetype + " " + color.toString(16) + " warmed " + warm + " pixels",
    );
});
