// What the renderer costs, measured where it meets the browser: WebGL calls,
// memory and pixels.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { PNG } from "pngjs";
import { installProbe, pinDate } from "../../bench/probe.js";
import { bundle, launchOptions, serve } from "../../bench/serve.mjs";
import { slugs } from "../packs.mjs";

let browser, site;
before(async () => {
  site = await serve([
    await bundle(
      process.env.ENGINE ?? new URL("../..", import.meta.url).pathname,
    ),
  ]);
  browser = await chromium.launch(launchOptions);
});
after(async () => {
  await browser?.close();
  site?.close();
});

async function openPage(t, size = { width: 1050, height: 720 }) {
  const page = await browser.newPage({
      viewport: size,
      reducedMotion: "reduce",
    }),
    cdp = await page.context().newCDPSession(page),
    errors = [];
  page.setDefaultTimeout(120000);
  page.on("pageerror", (e) => errors.push(e.stack));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.addInitScript(pinDate, Date.UTC(2026, 11, 27, 17));
  await page.addInitScript(installProbe);
  t.after(() => page.close());
  await page.goto(site.base + "0/");
  await page.waitForFunction(() => window.bench);
  return {
    page,
    errors,
    open: (slug) => page.evaluate((s) => window.bench.open(s), slug),
    close: () => page.evaluate(() => window.bench.close()),
    set: (change) => page.evaluate((c) => window.map.set(c), change),
    frames: (n = 3) =>
      page.evaluate(async (n) => {
        for (let i = 0; i < n; i++) await new Promise(window.__probe.native);
      }, n),
    memory: () => page.evaluate(() => window.__probe.memory()),
    // The trail lines, which only the map's own overlay draws.
    lines: () =>
      page.evaluate(() => {
        const c = window.bench.root().querySelector("#trace");
        return c.toDataURL();
      }),
    /** Wait until the map stops preparing things in idle time. */
    async quiet() {
      for (let last, same = 0; same < 4;) {
        const { buffers, programs } = await this.memory(),
          now = buffers + "/" + programs;
        same = now === last ? same + 1 : 0;
        last = now;
        await page.waitForTimeout(500);
      }
    },
    async held() {
      for (let i = 0; i < 3; i++) await cdp.send("HeapProfiler.collectGarbage");
      const { usedSize, backingStorageSize } = await cdp.send(
          "Runtime.getHeapUsage",
        ),
        { nodes, jsEventListeners } = await cdp.send("Memory.getDOMCounters");
      return { bytes: usedSize + backingStorageSize, nodes, jsEventListeners };
    },
  };
}

test("five mountains in a row leave nothing behind", async (t) => {
  const ui = await openPage(t);
  let first;
  const others = ["bolton-valley", "whiteface", "stowe"].map((s) =>
    slugs.includes(s) ? s : "bolton-valley",
  );
  for (const slug of ["killington", ...others, "killington"]) {
    await ui.open(slug);
    await ui.quiet();
    await ui.close();
    await ui.page.waitForTimeout(500);
    const now = await ui.held(),
      gpu = await ui.memory();
    first ??= now;
    assert.equal(gpu.buffers, 0, slug + " buffers");
    assert.equal(gpu.canvasBytes, 0, slug + " canvases");
    assert.ok(now.nodes <= first.nodes, slug + " DOM nodes");
    assert.ok(now.jsEventListeners <= first.jsEventListeners, slug);
    assert.ok(now.bytes < first.bytes + 2e6, slug + " heap " + now.bytes);
  }
  assert.deepEqual(ui.errors, []);
});

test("leaving while the map still prepares things in idle time stops the work", async (t) => {
  const ui = await openPage(t);
  // A lost context records nothing, so watch the calls themselves.
  const count = () =>
    ui.page.evaluate(() => {
      const { draws, uploaded, programs } = window.__probe;
      return { draws, uploaded, programs };
    });
  await ui.open("killington");
  await ui.close();
  const left = await count();
  assert.ok(left.uploaded > 0);
  await ui.page.waitForTimeout(3000);
  assert.deepEqual(await count(), left);
  await ui.held();
  const { buffers, canvasBytes } = await ui.memory();
  assert.deepEqual({ buffers, canvasBytes }, { buffers: 0, canvasBytes: 0 });
  assert.deepEqual(ui.errors, []);
});

test("time, weather and layers change without compiling another shader", async (t) => {
  const ui = await openPage(t);
  // This mountain has runs that light up at night.
  await ui.open("bolton-valley");
  await ui.quiet();
  const { programs } = await ui.memory();
  for (const time of ["Midday", "Night", "Morning"])
    for (const weather of ["Clear", "Snow", "Fog"]) {
      await ui.set({ time, weather, layers: { weather: true } });
      await ui.frames();
      await ui.set({ layers: { weather: false, steepness: true } });
      await ui.frames();
      await ui.set({ layers: { steepness: false, lifts: false } });
      await ui.frames();
      await ui.set({ layers: { lifts: true } });
      await ui.frames();
      assert.equal((await ui.memory()).programs, programs, time + weather);
    }
  assert.deepEqual(ui.errors, []);
});

test("flying to any lift terminal builds no new geometry", async (t) => {
  const ui = await openPage(t);
  await ui.open("bolton-valley");
  const tour = () =>
    ui.page.evaluate(async () => {
      const { map, bench, __probe: p } = window,
        counts = [];
      for (const { id } of bench.pack.lifts)
        for (const key of ["B", "T"]) {
          map.select(id);
          bench
            .root()
            .querySelector(`#feature [aria-keyshortcuts="${key}"]`)
            .click();
          for (let i = 0; i < 3; i++) await new Promise(p.native);
          counts.push(p.memory().buffers);
        }
      return counts;
    });
  // Ground and trees reach the GPU when they first come into view. See them all
  // without lifts, so only lift models can be new on the second tour.
  await ui.set({ layers: { lifts: false } });
  await tour();
  await ui.set({ layers: { lifts: true } });
  await ui.page.evaluate(() => window.map.camera(0));
  await ui.frames();
  await ui.quiet();
  const { buffers } = await ui.memory();
  const seen = await tour();
  assert.ok(seen.length > 4);
  assert.deepEqual([...new Set(seen)], [buffers]);
  assert.deepEqual(ui.errors, []);
});

test("a full-size map keeps its GPU textures under 100 MB", async (t) => {
  const ui = await openPage(t, { width: 1440, height: 900 });
  await ui.open("bolton-valley");
  await ui.set({ time: "Night", layers: { steepness: true } });
  await ui.frames(6);
  const { textureBytes } = await ui.memory();
  assert.ok(textureBytes > 20e6, "the probe sees the textures");
  assert.ok(textureBytes < 100e6, (textureBytes / 1e6).toFixed(1) + " MB");
});

/** Press on the map and turn it, then look before and after letting go. */
async function turn(ui, dx, dy) {
  const { page } = ui,
    center = { x: 330, y: 358 };
  const look = async () => {
    await ui.frames(4);
    const shot = await page.screenshot({
      clip: { x: 235, y: 210, width: 600, height: 330 },
    });
    return { shot: PNG.sync.read(shot).data, lines: await ui.lines() };
  };
  await page.mouse.move(center.x, center.y);
  await page.mouse.down();
  await ui.frames();
  await page.mouse.move(center.x + dx, center.y + dy);
  const during = await look();
  await page.mouse.up();
  return { during, settled: await look() };
}
const quiet = `#labels, #markers, #cursor, #feature { visibility:hidden !important }`;

test("the forest keeps its density through a full turn", async (t) => {
  // OrbitControls turns 2π × rotateSpeed (0.54) per viewport height, so a
  // quarter turn is a whole number of pixels here.
  const ui = await openPage(t, { width: 1050, height: 756 });
  await ui.open("killington");
  await ui.set({ time: "Midday", weather: "Clear", paused: true });
  await ui.page.evaluate((css) => {
    const style = document.createElement("style");
    style.textContent = css;
    window.bench.root().append(style);
  }, quiet);
  await ui.frames(6);
  const before = await ui.page.screenshot();
  const differs = (a, b) => {
    let n = 0;
    for (let j = 0; j < a.length; j += 4)
      if (Math.abs(a[j + 1] - b[j + 1]) > 12) n++;
    return n;
  };
  let last;
  for (let i = 0; i < 4; i++) {
    const { during, settled } = await turn(ui, 350, 0);
    const changed = differs(during.shot, settled.shot);
    assert.ok(changed < 600 * 330 * 0.01, `turn ${i}: ${changed} pixels`);
    if (last)
      assert.ok(differs(last, settled.shot) > 600 * 330 * 0.1, "turned");
    last = settled.shot;
  }
  // Four quarter turns come back to the same trees.
  const [a, b] = [before, await ui.page.screenshot()].map(
    (s) => PNG.sync.read(s).data,
  );
  const moved = differs(a, b);
  assert.ok(moved < (a.length / 4) * 0.02, moved + " pixels moved");
  await ui.set({ layers: { trees: false } });
  await ui.frames(6);
  const bare = PNG.sync.read(await ui.page.screenshot()).data;
  assert.ok(differs(b, bare) > (a.length / 4) * 0.1, "there were trees");
  assert.deepEqual(ui.errors, []);
});

test("a turn that skims a hillside keeps every tree", async (t) => {
  // On this map the ground lifts the camera on its way around.
  const ui = await openPage(t, { width: 1440, height: 900 });
  await ui.open("ascutney-outdoors");
  await ui.set({ time: "Midday", weather: "Clear", paused: true });
  await ui.frames(12);
  await ui.page.evaluate(() => {
    const { prototype } = WebGL2RenderingContext,
      { bindVertexArray, drawElementsInstanced } = prototype;
    // Every block of forest has its own vertex array. One instance is a
    // cluster of 16 trees: two cones each, with five triangles.
    const blocks = (window.blocks = new Map());
    let bound;
    prototype.bindVertexArray = function (array) {
      bound = array;
      return bindVertexArray.call(this, array);
    };
    prototype.drawElementsInstanced = function (...call) {
      if (call[1] === 16 * 2 * 5 * 3)
        blocks.set(bound, (blocks.get(bound) ?? new Set()).add(call[4]));
      return drawElementsInstanced.apply(this, call);
    };
  });
  // Four quarter turns of 900 / 0.54 / 4 pixels, in steps.
  for (let quarter = 0; quarter < 4; quarter++) {
    await ui.page.mouse.move(446, 423);
    await ui.page.mouse.down();
    for (let step = 1; step <= 6; step++) {
      await ui.page.mouse.move(446 + (step * 900) / 0.54 / 24, 423);
      await ui.frames(2);
    }
    await ui.page.mouse.up();
  }
  const seen = await ui.page.evaluate(() =>
    [...window.blocks.values()].map((counts) => [...counts]),
  );
  assert.ok(seen.length > 100, "most of the forest came into view");
  assert.deepEqual(
    seen.filter((counts) => counts.length > 1),
    [],
  );
  assert.deepEqual(ui.errors, []);
});

test("trail lines are exact once a drag ends and after every change", async (t) => {
  const ui = await openPage(t);
  await ui.open("killington");
  await ui.set({ time: "Midday", weather: "Clear", paused: true });
  await ui.frames(6);
  // Another size and the layer switch both draw every line again.
  const redrawn = async () => {
    for (const right of ["40px", "0"]) {
      await ui.page.evaluate((right) => {
        document.querySelector("#host").style.right = right;
      }, right);
      await ui.frames();
    }
    await ui.set({ layers: { trails: false } });
    await ui.frames();
    await ui.set({ layers: { trails: true } });
    await ui.frames();
    return ui.lines();
  };
  for (const [dx, dy] of [
    [60, 0],
    [-140, 90],
    [25, -60],
  ]) {
    const start = await ui.lines(),
      { during, settled } = await turn(ui, dx, dy);
    assert.notEqual(settled.lines, start);
    assert.equal(during.lines, settled.lines, "also while the drag is held");
    assert.equal(settled.lines, await redrawn());
  }
  // The camera stays put, but what the lines show changes.
  const open = await ui.lines();
  await ui.set({ layers: { closed: true } });
  await ui.frames();
  assert.notEqual(await ui.lines(), open, "closed runs appear");
  await ui.set({ layers: { closed: false } });
  await ui.frames();
  assert.equal(await ui.lines(), open, "closed runs leave");
  await ui.set({ previous: true });
  await ui.frames();
  assert.notEqual(await ui.lines(), open, "yesterday had other closures");
  await ui.set({ previous: false });
  await ui.frames();
  assert.equal(await ui.lines(), open);
  assert.deepEqual(ui.errors, []);
});

test("the map comes back after the browser drops its graphics context", async (t) => {
  const ui = await openPage(t);
  await ui.open("bolton-valley");
  await ui.set({ time: "Night", weather: "Clear", paused: true });
  await ui.quiet();
  const before = PNG.sync.read(await ui.page.screenshot()).data;
  const draws = await ui.page.evaluate(async () => {
    const canvas = window.bench.root().querySelector("#map"),
      lose = canvas.getContext("webgl2").getExtension("WEBGL_lose_context");
    const event = (name) =>
      new Promise((r) => canvas.addEventListener(name, r, { once: true }));
    const lost = event("webglcontextlost");
    lose.loseContext();
    await lost;
    await new Promise((r) => setTimeout(r, 100));
    const before = window.__probe.draws;
    const back = event("webglcontextrestored");
    lose.restoreContext();
    await back;
    return before;
  });
  await ui.frames(10);
  await ui.quiet();
  assert.ok((await ui.page.evaluate(() => window.__probe.draws)) > draws + 20);
  const now = PNG.sync.read(await ui.page.screenshot()).data;
  let changed = 0;
  for (let j = 0; j < now.length; j += 4)
    if (Math.abs(before[j + 1] - now[j + 1]) > 12) changed++;
  assert.ok(changed < (now.length / 4) * 0.005, changed + " pixels changed");
  assert.deepEqual(ui.errors, []);
});

test("a map opened in daylight has a daylight sky", async (t) => {
  const ui = await openPage(t);
  // The page's clock says midday, so Live and Midday share one sky.
  // Changing the weather here would repaint it and hide a wrong first sky.
  await ui.open("killington");
  await ui.set({ paused: true });
  const sky = async () => {
    await ui.frames(6);
    const shot = PNG.sync.read(
      await ui.page.screenshot({
        clip: { x: 420, y: 0, width: 200, height: 30 },
      }),
    ).data;
    const mean = [0, 0, 0];
    for (let i = 0; i < shot.length; i++)
      if (i % 4 < 3) mean[i % 4] += shot[i] / (shot.length / 4);
    return mean;
  };
  const opened = await sky();
  // Going through the night repaints the sky.
  await ui.set({ time: "Night" });
  const night = await sky();
  await ui.set({ time: "Midday" });
  const midday = await sky();
  const apart = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
  assert.ok(apart(night, midday) > 20, "the times look different");
  assert.ok(apart(opened, midday) < 8, `${opened} is not ${midday}`);
});

test("a first frame that fails is reported, and nothing keeps loading", async (t) => {
  const ui = await openPage(t);
  const { message, left } = await ui.page.evaluate(async () => {
    WebGL2RenderingContext.prototype.drawElements = () => {
      throw new Error("driver trouble");
    };
    const message = await window.bench.open("bolton-valley").then(
      () => "opened",
      (e) => e.message,
    );
    const alert = window.bench.root().querySelector("[role=alert]");
    return { message, left: alert?.textContent };
  });
  assert.equal(message, "driver trouble");
  assert.match(left, /could not load.*driver trouble/);
});

test("a map opened in a background tab is ready before anyone looks", async (t) => {
  const ui = await openPage(t);
  await ui.page.evaluate(() => {
    Object.defineProperty(document, "hidden", { get: () => true });
    // Browsers hold these back until the tab is seen.
    window.requestAnimationFrame = () => 0;
  });
  const opened = await ui.page.evaluate(() =>
    Promise.race([
      window.bench.open("bolton-valley").then(() => "ready"),
      new Promise((r) => setTimeout(r, 40000, "still waiting")),
    ]),
  );
  assert.equal(opened, "ready");
  assert.deepEqual(ui.errors, []);
});

test("a map can leave before its first frame", async (t) => {
  const ui = await openPage(t);
  const outcome = await ui.page.evaluate(async () => {
    // Frames that never come keep the map in its last wait before it shows.
    window.requestAnimationFrame = () => 0;
    const opening = window.bench.open("bolton-valley").then(
      () => "opened",
      (e) => e.name,
    );
    while (!window.__probe.programs) await new Promise((r) => setTimeout(r, 1));
    await new Promise((r) => setTimeout(r, 500));
    window.map.destroy();
    return opening;
  });
  assert.equal(outcome, "AbortError");
  await ui.page.waitForTimeout(1500);
  assert.equal((await ui.memory()).buffers, 0);
  assert.deepEqual(ui.errors, []);
});
