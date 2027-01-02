// What the renderer costs, measured where it meets the browser: WebGL calls,
// memory and pixels.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { chromium } from "playwright";
import { PNG } from "pngjs";
import { after, before } from "./hooks.mjs";
import {
  installProbe,
  isError,
  claimCard,
  pinDate,
  pinMemory,
  hideUnsteadyText,
  phoneTextures,
  plainTextures,
  watchLines,
} from "../../bench/probe.js";
import { lodRig } from "../../bench/lod-rig.js";
import { bundle, launchOptions, serve } from "../../bench/serve.mjs";
import { load, slugs } from "../packs.mjs";
import { writePack } from "../../pipeline/lib/files.mjs";
import {
  alpine,
  bumps,
  computed,
  detailed,
  resort,
  village,
  wetland as allWater,
} from "../fixtures/resort.mjs";

// SMOOTH=1 runs all of them with smooth edges, as on a graphics card.
// The picture then gets smoother for 8 frames after a change, so tests that compare
// exact pictures right away fail with it.
// ONLY=stowe,burke limits these tests to some mountains, as in engine.test.mjs.
const chosen = process.env.ONLY?.split(",") ?? slugs;
/**
 * The mountain a test was written on, or a chosen one that also `suits` it.
 * The invented resort has everything a test can need, and is always there.
 */
const pick = (favorite, suits = () => true) =>
  chosen.includes(favorite)
    ? favorite
    : (chosen.find((slug) => suits(load(slug))) ?? "testberg");
const hasLights = (pack) =>
  pack.trails.some((t) => t.lit && !pack.ops.closed(t, false));

/** The most instructions in the shader of the ground, and in any other. */
const GROUND_STEPS = 3800,
  OTHER_STEPS = 1300;
/**
 * The most work of the page for opening a map, compared to a fixed amount of
 * arithmetic. A usual computer needs 1.3, and those of GitHub 1.9. An engine that
 * was too slow for phones needed half as much again.
 */
const OPENING_WORK = 2.4;

/**
 * What a fragment shader costs, from the SPIR-V that Chrome makes of it here:
 * its instructions, with every function counted where it is called, and loops.
 */
function weigh(listing) {
  const words = [...listing.matchAll(/0x([0-9A-F]{8})\b/g)].map(([, hex]) =>
      parseInt(hex, 16),
    ),
    functions = new Map();
  let inside, main;
  for (let at = 5; at < words.length; at += words[at] >>> 16) {
    const code = words[at] & 0xffff;
    if (code === 15) main = words[at + 2]; // OpEntryPoint
    if (code === 54)
      functions.set(
        words[at + 2],
        (inside = { steps: 0, loops: 0, calls: [] }),
      );
    else if (code === 56) inside = undefined;
    else if (inside) {
      inside.steps++;
      if (code === 246) inside.loops++; // OpLoopMerge
      if (code === 57) inside.calls.push(words[at + 3]);
    }
  }
  const whole = (id) => {
    const own = functions.get(id);
    return own.calls
      .map(whole)
      .reduce(
        (a, b) => ({ steps: a.steps + b.steps, loops: a.loops + b.loops }),
        own,
      );
  };
  const { steps, loops } = whole(main);
  return { steps, loops };
}

let browser, site;
const invented = mkdtempSync(tmpdir() + "/testberg-") + "/",
  wetland = mkdtempSync(tmpdir() + "/creek-") + "/",
  town = mkdtempSync(tmpdir() + "/village-") + "/";
before(async () => {
  writePack(invented, resort());
  // A creek and a pond lie in the middle of a close opening view.
  const wet = resort();
  wet.streams.features = [
    {
      path: [
        [-400, -330],
        [-15, 20],
        [380, 410],
      ],
    },
    {
      lake: true,
      path: [
        [40, -60],
        [120, -60],
        [120, 30],
        [40, 30],
      ],
    },
  ];
  wet.mountain.cameras = [
    { name: "Creek", target: [0, 0], eye: [90, 120, 130], width_m: 200 },
  ];
  writePack(wetland, wet);
  writePack(town, village());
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
  rmSync(invented, { recursive: true });
  rmSync(wetland, { recursive: true });
  rmSync(town, { recursive: true });
});

async function openPage(
  t,
  size = { width: 1050, height: 720 },
  { init, headers } = {},
) {
  const page = await browser.newPage({
      viewport: { width: size.width, height: size.height },
      deviceScaleFactor: size.dpr,
      reducedMotion: "reduce",
    }),
    cdp = await page.context().newCDPSession(page),
    errors = [];
  page.setDefaultTimeout(120000);
  const workers = [];
  page.on("worker", (w) => workers.push(w));
  page.on("pageerror", (e) => errors.push(e.stack));
  page.on("console", (m) => isError(m) && errors.push(m.text()));
  await page.addInitScript(pinDate, Date.UTC(2026, 11, 27, 17));
  await page.addInitScript(pinMemory, 8);
  if (process.env.SMOOTH) await page.addInitScript(claimCard);
  await page.addInitScript(installProbe);
  await page.addInitScript(watchLines);
  await page.addInitScript(() => {
    const proto = CanvasRenderingContext2D.prototype;
    const read = proto.getImageData;
    window.readPixels2D = 0;
    proto.getImageData = function (...args) {
      const image = read.apply(this, args);
      window.readPixels2D += image.width * image.height;
      return image;
    };
  });
  if (init) await page.addInitScript(init);
  if (headers)
    await page.route(site.base + "0/", async (route) => {
      const response = await route.fetch();
      await route.fulfill({
        response,
        headers: { ...response.headers(), ...headers },
      });
    });
  await page.addInitScript(() => {
    // three.js announces each renderer here. Hold it weakly, or the test
    // itself would keep closed maps alive.
    window.renderers = [];
    window.__THREE_DEVTOOLS__ ??= new EventTarget();
    window.__THREE_DEVTOOLS__.addEventListener("observe", (e) => {
      if (e.detail.isWebGLRenderer) renderers.push(new WeakRef(e.detail));
    });
  });
  for (const [slug, folder] of [
    ["testberg", invented],
    ["creek", wetland],
    ["village", town],
  ])
    await page.route(`**/mountains/${slug}/pack/*`, (route) =>
      route.fulfill({
        path:
          folder + new URL(route.request().url()).pathname.split("/").at(-1),
      }),
    );
  t.after(() => page.close());
  await page.goto(site.base + "0/");
  await page.waitForFunction(() => window.bench);
  return {
    page,
    errors,
    workers,
    open: (slug) => page.evaluate((s) => window.bench.open(s), slug),
    close: () => page.evaluate(() => window.bench.close()),
    set: (change) => page.evaluate((c) => window.map.set(c), change),
    frames: (n = 3) =>
      page.evaluate(async (n) => {
        for (let i = 0; i < n; i++) await new Promise(window.__probe.native);
      }, n),
    memory: () => page.evaluate(() => window.__probe.memory()),
    /** A name for the exact picture of the trail lines. */
    lines: () =>
      page.evaluate(async () => {
        const { data } = await window.trailLines(),
          sum = await crypto.subtle.digest("SHA-256", data);
        return new Uint8Array(sum).join();
      }),
    /**
     * Wait until the map stops preparing things in idle time, and draws nothing
     * more. A label that changes size late, such as with its font, takes a frame.
     */
    async quiet() {
      const end = Date.now() + 120000;
      for (let last, same = 0; same < 4;) {
        assert.ok(Date.now() < end, "the map comes to rest");
        const { buffers, programs } = await this.memory(),
          draws = await page.evaluate(() => window.__probe.draws),
          now = [buffers, programs, draws].join("/");
        same = now === last ? same + 1 : 0;
        last = now;
        await page.waitForTimeout(500);
        // A busy computer may draw nothing for seconds, which is no rest.
        await this.frames(2);
      }
    },
    /** How many workers are left. Chrome tells about a stopped one a while later, more so when it is busy. */
    async working() {
      for (let i = 0; i < 50 && page.workers().length; i++)
        await page.waitForTimeout(100);
      return page.workers().length;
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
  const route = ["killington", "bolton-valley", "whiteface", "stowe"].map((s) =>
    pick(s),
  );
  // What three.js itself still counts as uploaded.
  const counted = () =>
    ui.page.evaluate(() => {
      const { textures, geometries } = renderers.at(-1).deref().info.memory;
      return { textures, geometries };
    });
  for (const slug of [...route, route[0]]) {
    await ui.open(slug);
    await ui.quiet();
    const open = await counted();
    assert.ok(open.textures > 5 && open.geometries > 5, "the count is live");
    const closed = await ui.page.evaluate(() => {
      const renderer = renderers.at(-1).deref();
      window.bench.close();
      const { textures, geometries } = renderer.info.memory;
      return { textures, geometries };
    });
    assert.deepEqual(closed, { textures: 0, geometries: 0 }, slug);
    await ui.page.waitForTimeout(500);
    const now = await ui.held(),
      gpu = await ui.memory();
    first ??= now;
    assert.equal(gpu.buffers, 0, slug + " buffers");
    // three.js never deletes a few placeholders of one texel. They go with
    // the context.
    assert.ok(gpu.textureBytes < 1000, `${slug} ${gpu.textureBytes} B`);
    assert.equal(gpu.canvasBytes, 0, slug + " canvases");
    assert.ok(now.nodes <= first.nodes, slug + " DOM nodes");
    assert.ok(now.jsEventListeners <= first.jsEventListeners, slug);
    assert.ok(now.bytes < first.bytes + 2e6, slug + " heap " + now.bytes);
  }
  assert.deepEqual(ui.errors, []);
});

test("close-up riders move independently of lifts, pause and release their buffers", async (t) => {
  const ui = await openPage(t);
  await ui.open("testberg");
  await ui.set({ time: "Midday", weather: "Clear", layers: { lifts: false } });
  await ui.page.evaluate(() => window.map.camera(1));
  await ui.quiet();
  const draws = () => ui.page.evaluate(() => window.__probe.draws);
  const paused = await draws();
  await ui.frames(5);
  assert.equal(await draws(), paused);
  await ui.page.emulateMedia({ reducedMotion: "no-preference" });
  await ui.frames(6);
  assert.ok((await draws()) > paused, "riders animate on open trails");
  await ui.page.emulateMedia({ reducedMotion: "reduce" });
  await ui.frames();
  const stopped = await draws();
  await ui.frames(5);
  assert.equal(await draws(), stopped);
  await ui.page.emulateMedia({ reducedMotion: "no-preference" });
  await ui.set({ layers: { trails: false } });
  await ui.frames(12);
  const hidden = await draws();
  await ui.frames(5);
  assert.equal(await draws(), hidden);
  await ui.close();
  assert.equal((await ui.memory()).buffers, 0);
  assert.deepEqual(ui.errors, []);
});

test("machines at night cost a picture only where one can see them, and never one of the ground", async (t) => {
  const ui = await openPage(t);
  await ui.open("testberg");
  await ui.page.evaluate(() => {
    const { lifts, trails } = bench.pack;
    map.operations({
      fetchedAt: new Date().toISOString(),
      source: "Testberg",
      today: {
        lifts: Object.fromEntries(lifts.map((l) => [l.id, { open: false }])),
        closedTrails: trails.map((t) => t.id),
        groomedTrails: ["t1"],
      },
    });
    map.set({
      time: "Night",
      weather: "Clear",
      layers: { lifts: false, water: false },
    });
  });
  const settle = async () => {
      await ui.quiet();
      await ui.page.emulateMedia({ reducedMotion: "no-preference" });
      await ui.frames(6);
    },
    look = async (target, eye) => {
      await ui.page.emulateMedia({ reducedMotion: "reduce" });
      await ui.page.evaluate(
        ([target, eye]) => {
          Object.assign(bench.pack.mountain.cameras[0], {
            target,
            eye,
            elevation_m: undefined,
            narrow: { scale: 1 },
          });
          map.camera(0);
        },
        [target, eye],
      );
      await settle();
    },
    /** What two seconds at rest draw. */
    rest = async () => {
      const count = () =>
          ui.page.evaluate(() => {
            const { draws, cached } = window.__probe;
            return [draws, cached];
          }),
        before = await count();
      await ui.page.waitForTimeout(2000);
      const after = await count();
      return after.map((n, i) => n - before[i]);
    };
  await look([-1200, -900], [-300, 350, -400]);
  assert.deepEqual(await rest(), [0, 0]);
  await look([500, 560], [300, 300, 400]);
  const [draws, cached] = await rest();
  assert.ok(draws > 0, "a machine works");
  assert.equal(cached, 0, "the ground rests");
  await ui.page.emulateMedia({ reducedMotion: "reduce" });
  await ui.set({ time: "Midday" });
  await settle();
  assert.deepEqual(await rest(), [0, 0]);
  assert.deepEqual(ui.errors, []);
});

test("water ripples over a picture of the ground that is never drawn again", async (t) => {
  const ui = await openPage(t);
  await ui.open("creek");
  await ui.set({
    time: "Midday",
    weather: "Clear",
    layers: { lifts: false, trails: false },
  });
  await ui.quiet();
  await ui.page.emulateMedia({ reducedMotion: "no-preference" });
  await ui.frames(6);
  const count = () =>
    ui.page.evaluate(() => {
      const { draws, cached } = window.__probe;
      return { draws, cached };
    });
  const before = await count();
  await ui.page.waitForTimeout(1500);
  const after = await count();
  assert.ok(after.draws > before.draws, "the creek moves");
  assert.equal(after.cached, before.cached, "the ground rests");
  // The count sees a ground that is drawn again.
  await ui.page.evaluate(() => window.map.camera(0));
  await ui.frames(6);
  assert.ok((await count()).cached > after.cached + 1000);
  await ui.close();
  assert.equal((await ui.memory()).buffers, 0);
  assert.deepEqual(ui.errors, []);
});

test("shaders stay small enough for the compilers and registers of phones", async (t) => {
  // Zones and streamed ground add the most to the shader of the ground, and
  // channels with banks and ice the most to that of water.
  const raw = allWater(detailed(undefined, computed()));
  const ui = await streamedPage(
    t,
    { width: 390, height: 844, dpr: 3 },
    {
      raw,
      init: () => {
        const { prototype } = WebGL2RenderingContext,
          { shaderSource } = prototype;
        window.sources = new Set();
        prototype.shaderSource = function (shader, source) {
          if (this.getShaderParameter(shader, this.SHADER_TYPE) === 0x8b30)
            window.sources.add(source);
          return shaderSource.call(this, shader, source);
        };
      },
    },
  );
  await ui.look([100, -100], [160, 110, 200]);
  await ui.quiet();
  const shaders = await ui.page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2"),
      debug = gl.getExtension("WEBGL_debug_shaders");
    return [...window.sources].map((source) => {
      const shader = gl.createShader(gl.FRAGMENT_SHADER);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      return [
        source.includes("reliefMap"),
        source.includes("athwart"),
        debug.getTranslatedShaderSource(shader),
      ];
    });
  });
  const costs = shaders.map(([ground, banks, code]) => ({ ground, banks, ...weigh(code) })), // prettier-ignore
    ground = costs.filter((s) => s.ground);
  t.diagnostic(JSON.stringify(costs.map((s) => [s.steps, s.loops, s.ground])));
  assert.ok(ground.length >= 3, "found the near, streamed and steep ground");
  assert.ok(
    costs.some((s) => s.banks && s.steps > 800),
    "found the channels",
  );
  assert.ok(
    costs.every((s) => s.steps > 10),
    "every shader can be read",
  );
  // Every pixel of the ground pays for its shader, also where nothing special
  // shows. Loops over noise and streams made phones spill their registers and
  // compile for seconds.
  for (const { steps, loops } of ground) {
    assert.equal(loops, 0, "loops in the ground");
    assert.ok(steps < GROUND_STEPS, steps + " steps in the ground");
  }
  for (const { steps, ground } of costs)
    assert.ok(ground || steps < OTHER_STEPS, steps + " steps in a shader");
  assert.deepEqual(ui.errors, []);
});

test("opening a large map keeps the page busy only briefly", async (t) => {
  const ui = await openPage(t);
  await ui.page.evaluate(() => {
    // A fixed amount of plain arithmetic, which shows how fast this computer is.
    window.pace = () => {
      let sum = 0;
      for (let i = 1; i < 3e7; i++) sum += Math.sqrt(i) / (i % 7 || 1);
      return sum;
    };
    window.pace();
  });
  const cdp = await ui.page.context().newCDPSession(ui.page),
    busy = async () =>
      (await cdp.send("Performance.getMetrics")).metrics.find(
        (m) => m.name === "TaskDuration",
      ).value * 1000;
  // In time of the processor. The page works while the workers do, so on a computer
  // with few processors, its tasks also wait for them.
  await cdp.send("Performance.enable", { timeDomain: "threadTicks" });
  const shares = [];
  for (let i = 0; i < 5; i++) {
    const start = await busy();
    await ui.page.evaluate(() => window.pace());
    const before = await busy();
    await ui.open("village");
    shares.push(((await busy()) - before) / (before - start));
    await ui.close();
  }
  const best = Math.min(...shares);
  t.diagnostic("work for opening: " + best.toFixed(2));
  assert.ok(best < OPENING_WORK, "work " + best.toFixed(2));
});

/**
 * Open a map whose worker stops when it asks for the canvas to paint the forest,
 * which takes long on a phone. Resolves once the page did all that it can without
 * the worker. `go` lets that go on, and `opened` is the count of shaders by then.
 */
async function openSlowly(t) {
  let go,
    asked = false;
  const held = new Promise((r) => (go = r)),
    ui = await openPage(t, undefined, {
      init: () => {
        const Native = window.Blob,
          slow = `{
            const Plain = self.OffscreenCanvas;
            self.OffscreenCanvas = class extends Plain {
              constructor(...size) {
                super(...size);
                const ask = new XMLHttpRequest();
                ask.open("GET", "${location.origin}/hold", false);
                ask.send();
              }
            };
          }\n`;
        window.Blob = class extends Native {
          constructor(parts, options) {
            super(
              /javascript/.test(options?.type) ? [slow, ...parts] : parts,
              options,
            );
          }
        };
      },
    });
  t.after(() => go());
  await ui.page.addInitScript(phoneTextures);
  await ui.page.reload();
  await ui.page.waitForFunction(() => window.bench);
  await ui.page.route("**/hold", async (route) => {
    asked = true;
    await held;
    await route.fulfill({ body: "" });
  });
  await ui.page.evaluate((slug) => {
    window.opening = window.bench
      .open(slug)
      .then(() => window.__probe.programs);
    window.opening.then(
      () => (window.over = true),
      () => (window.over = true),
    );
  }, pick("bolton-valley"));
  let early = 0;
  for (let i = 0, same = 0; i < 120 && same < 6; i++) {
    await ui.page.waitForTimeout(250);
    const now = await ui.page.evaluate(() => window.__probe.programs);
    same = now && now === early ? same + 1 : 0;
    early = now;
  }
  assert.ok(asked, "the worker came to its canvas");
  assert.ok(!(await ui.page.evaluate(() => window.over)), "the map waits");
  return {
    ui,
    early,
    go,
    opened: () => ui.page.evaluate(() => window.opening),
  };
}

test("the page gets ahead while a worker still paints the ground", async (t) => {
  const { ui, early, go, opened } = await openSlowly(t);
  go();
  const all = await opened();
  t.diagnostic(`${early} of ${all} shaders`);
  // Phones need long for shaders, above all for those of the ground.
  // Those of shadows and lines are small, and come last.
  assert.ok(early >= 0.75 * all, `${early} of ${all} shaders on their way`);
  assert.deepEqual(ui.errors, []);
});

test("a graphics context that is lost while a worker paints only delays the map", async (t) => {
  const { ui, go, opened } = await openSlowly(t);
  await ui.page.evaluate(async () => {
    const gl = window.renderers.at(-1).deref().getContext(),
      lose = gl.getExtension("WEBGL_lose_context"),
      event = (name) =>
        new Promise((r) => gl.canvas.addEventListener(name, r, { once: true }));
    const gone = event("webglcontextlost"),
      back = event("webglcontextrestored");
    lose.loseContext();
    await gone;
    await new Promise((r) => setTimeout(r, 50));
    lose.restoreContext();
    await back;
  });
  go();
  await opened();
  await ui.quiet();
  const look = async () => {
    await ui.set({ time: "Midday", weather: "Clear" });
    await ui.page.evaluate(hideUnsteadyText);
    await ui.quiet();
    return ui.page.screenshot();
  };
  const delayed = await look();
  // Closing it then deletes things that went with the old context, which Chrome
  // remarks on.
  assert.deepEqual(ui.errors, []);
  await ui.close();
  await ui.open(pick("bolton-valley"));
  const changed = unlike(delayed, await look());
  assert.ok(changed < 0.05, changed + "% unlike a map that kept its context");
  await ui.close();
});

test("a map can leave while it waits for a worker", async (t) => {
  const { ui, go } = await openSlowly(t);
  await ui.page.evaluate(() => window.map.destroy());
  go();
  await assert.rejects(
    ui.page.evaluate(() => window.opening),
    /Abort/,
  );
  await ui.frames();
  assert.equal((await ui.memory()).buffers, 0);
  assert.equal(await ui.working(), 0);
  assert.deepEqual(ui.errors, []);
});

/**
 * Runs in the page before the map. Every displayed frame then seems to take 8 ms,
 * and `more` if all pixels of the ground were drawn, however long this computer
 * needs. Notes which share of its width the ground has, in `window.shares`.
 */
function paced(more) {
  const native = window.requestAnimationFrame.bind(window);
  let now = 1000;
  let share = 1;
  (function next() {
    now += 8 + more * share ** 2;
    native(next);
  })();
  window.requestAnimationFrame = (f) => native(() => f(now));
  const { prototype } = WebGL2RenderingContext,
    { viewport, drawElementsInstanced, bindFramebuffer } = prototype;
  let area = [1, 1],
    target = null;
  window.shares = [];
  prototype.viewport = function (x, y, w, h) {
    area = [w, h];
    return viewport.call(this, x, y, w, h);
  };
  prototype.bindFramebuffer = function (to, buffer) {
    target = buffer;
    return bindFramebuffer.call(this, to, buffer);
  };
  prototype.drawElementsInstanced = function (...args) {
    const { width, height } = this.canvas,
      [w, h] = area;
    // The map of shadows is square.
    if (target && Math.abs(w / h / (width / height) - 1) < 0.02)
      window.shares.push((share = w / width));
    return drawElementsInstanced.apply(this, args);
  };
}
/** Turn the map for some frames, and say how wide the ground was drawn. */
const sharesOfTurn = (page) =>
  page.evaluate(async () => {
    window.shares = [];
    await window.__probe.drag(24, 9, 4);
    return window.shares;
  });
const upright = { width: 390, height: 560, dpr: 2 };

test("a slow device draws the ground with fewer pixels in a turn, and sharp at rest", async (t) => {
  const views = {};
  for (const [device, more] of [
    ["fast", 0],
    ["slow", 60],
  ]) {
    const ui = await openPage(t, { width: 390, height: 560 });
    await ui.page.addInitScript(paced, more);
    await ui.page.reload();
    await ui.page.waitForFunction(() => window.bench);
    await ui.open(pick("bolton-valley"));
    await ui.set({ time: "Midday", weather: "Clear" });
    await ui.quiet();
    await sharesOfTurn(ui.page);
    await ui.quiet();
    const turning = await sharesOfTurn(ui.page);
    await ui.quiet();
    await ui.page.evaluate(() => (window.shares = []));
    const resting = await ui.page.screenshot();
    await ui.page.evaluate(() => window.dispatchEvent(new Event("blur")));
    await ui.quiet();
    views[device] = {
      turning,
      again: await ui.page.evaluate(() => window.shares),
      resting,
      later: await ui.page.screenshot(),
    };
    assert.deepEqual(ui.errors, []);
  }
  const { fast, slow } = views;
  assert.deepEqual(
    [...new Set(fast.turning)],
    [1],
    "a fast device stays sharp",
  );
  const least = Math.min(...slow.turning);
  t.diagnostic("least share of the width: " + least);
  assert.ok(least <= 0.8, `${least} of the width in a turn`);
  assert.ok(least >= 0.5, `${least} of the width is too coarse`);
  assert.ok(slow.again.length > 0);
  assert.deepEqual([...new Set(slow.again)], [1], "sharp at rest");
  assert.ok(slow.resting.equals(slow.later), "nothing was left coarse");
  // Both devices made the same turns, and now show the same.
  assert.equal(unlike(fast.resting, slow.resting), 0);
});

/** How many percent of the pixels of two screenshots differ by over 16 of 255. */
function unlike(...shots) {
  const [a, b] = shots.map((shot) => PNG.sync.read(shot).data);
  let over = 0;
  for (let i = 0; i < a.length; i += 4)
    if ([0, 1, 2].some((k) => Math.abs(a[i + k] - b[i + k]) > 16)) over++;
  return (400 * over) / a.length;
}

test("at rest, moving lifts do not draw the trail lines again", async (t) => {
  const ui = await openPage(t, upright);
  await ui.open(pick("killington"));
  await ui.set({ time: "Midday", weather: "Clear" });
  await ui.quiet();
  await ui.page.emulateMedia({ reducedMotion: "no-preference" });
  /** The triangles of a resting frame, with or without lines. */
  const cost = async (trails) => {
    await ui.set({ layers: { trails, closed: trails } });
    await ui.frames(20);
    return ui.page.evaluate(async () => {
      const frames = (await window.__probe.watch(1500)).filter((f) => f.draws);
      return frames.map((f) => f.triangles).sort((a, b) => a - b)[
        frames.length >> 1
      ];
    });
  };
  const bare = await cost(false),
    lined = await cost(true);
  assert.ok(bare > 1000, "lifts move");
  assert.ok(
    Math.abs(lined - bare) < 0.02 * bare,
    `${lined} triangles with lines, and ${bare} without`,
  );
  // The kept picture looks like one that was just drawn. Lifts move on a little.
  const kept = await ui.page.screenshot();
  await ui.page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await ui.frames(2);
  const fresh = await ui.page.screenshot(),
    changed = unlike(kept, fresh);
  t.diagnostic(changed + "% of the pixels");
  assert.ok(changed < 0.3, changed + "% of the pixels changed");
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
  await ui.open(pick("killington"));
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
  await ui.open(pick("bolton-valley", hasLights));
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

test("contour lines come and go without a shader, a texture, a buffer or a redraw at rest", async (t) => {
  const ui = await openPage(t);
  await ui.open("testberg");
  await ui.set({ time: "Midday", weather: "Clear" });
  await ui.quiet();
  const count = async () => {
      const { programs, buffers, textureBytes } = await ui.memory();
      return { programs, buffers, textureBytes };
    },
    draws = () => ui.page.evaluate(() => window.__probe.draws),
    before = await count();
  for (const contours of [false, true]) {
    const last = await ui.page.screenshot();
    await ui.set({ layers: { contours } });
    await ui.frames();
    const drawn = await draws();
    assert.ok(!last.equals(await ui.page.screenshot()), "the lines change");
    await ui.frames(5);
    assert.equal(await draws(), drawn, "and then rests");
    assert.deepEqual(await count(), before);
  }
  assert.deepEqual(ui.errors, []);
});

test("the weather button changes the light without a shader or a redraw at rest", async (t) => {
  const ui = await openPage(t);
  await ui.open("testberg");
  await ui.set({ time: "Midday", weather: "Overcast" });
  await ui.quiet();
  const drawn = () => ui.page.evaluate(() => window.__probe.cached),
    press = async (name) => {
      const before = await drawn();
      await ui.page.getByRole("button", { name, exact: true }).click();
      await ui.frames(4);
      const after = await drawn();
      assert.ok(after > before, `${name} draws the ground`);
      await ui.frames(5);
      assert.equal(await drawn(), after, `the ground rests after ${name}`);
    };
  const { programs } = await ui.memory();
  for (const [time, weather] of [
    ["Midday", "Overcast"],
    ["Night", "Fog"],
  ]) {
    await ui.set({ time, weather });
    await ui.frames();
    for (const name of ["Hide weather", "Show weather"]) {
      await press(name);
      assert.equal((await ui.memory()).programs, programs, name + time);
    }
  }
  await ui.close();
  assert.deepEqual(ui.errors, []);
});

test("corduroy wears through a day without a shader, a texture or a redraw at rest", async (t) => {
  const ui = await openPage(t);
  await ui.open("testberg");
  await ui.set({ previous: true, minutes: 510, weather: "Clear" });
  await ui.page.evaluate(() => {
    map.operations({
      fetchedAt: new Date().toISOString(),
      source: "Testberg",
      today: { lifts: {}, closedTrails: [] },
      previousDay: {
        date: "2026-12-26",
        snapshots: [
          {
            at: "2026-12-26T12:00:00Z",
            lifts: {},
            closedTrails: [],
            groomedTrails: ["t1"],
          },
        ],
      },
    });
    map.select("t1");
  });
  await ui.quiet();
  const before = await ui.memory(),
    draws = () => ui.page.evaluate(() => window.__probe.draws);
  for (const minutes of [510, 600, 750, 930]) {
    await ui.set({ minutes });
    await ui.frames();
    const drawn = await draws(),
      { programs, textureBytes } = await ui.memory();
    assert.deepEqual(
      { programs, textureBytes },
      { programs: before.programs, textureBytes: before.textureBytes },
      minutes + " minutes",
    );
    await ui.frames(5);
    assert.equal(await draws(), drawn, "the map rests at " + minutes);
  }
  assert.deepEqual(ui.errors, []);
});

test("another day or another report changes the snow on rock without a shader, a texture or a redraw at rest", async (t) => {
  const ui = await openPage(t),
    folder = mkdtempSync(tmpdir() + "/steep-") + "/";
  t.after(() => rmSync(folder, { recursive: true }));
  // A pyramid whose sides rise by 42 degrees.
  writePack(
    folder,
    resort(
      { operations: undefined },
      {
        ground: (x, z) => 2300 - 0.9 * Math.max(Math.abs(x), Math.abs(z)),
        trees: () => 0,
      },
    ),
  );
  await ui.page.route("**/mountains/testberg/pack/*", (route) =>
    route.fulfill({
      path: folder + new URL(route.request().url()).pathname.split("/").at(-1),
    }),
  );
  await ui.open("testberg");
  await ui.set({ time: "Midday", weather: "Clear" });
  await ui.quiet();
  const before = await ui.memory(),
    draws = () => ui.page.evaluate(() => window.__probe.draws);
  const look = async (change) => {
    await change();
    await ui.frames();
    const drawn = await draws(),
      { programs, textureBytes } = await ui.memory();
    assert.deepEqual(
      { programs, textureBytes },
      { programs: before.programs, textureBytes: before.textureBytes },
    );
    await ui.frames(5);
    assert.equal(await draws(), drawn, "the map rests");
    return PNG.sync.read(await ui.page.screenshot());
  };
  /** Depths in inches today and the day before. */
  const report = (now, before) => () =>
    ui.page.evaluate(
      ([now, before]) => {
        const day = (inches) => ({
          lifts: {},
          closedTrails: [],
          unreportedTrails: [],
          snow: { baseDepth_cm: inches * 2.54 },
        });
        return map.operations({
          fetchedAt: new Date().toISOString(),
          source: "Testberg",
          today: day(now),
          previousDay: {
            date: "2026-12-26",
            snapshots: [{ ...day(before), at: "2026-12-26T18:00:00Z" }],
          },
        });
      },
      [now, before],
    );
  /** How many pixels are rock in one picture and snow in another. */
  const bared = (thin, deep) => {
    let n = 0;
    for (let i = 0; i < thin.data.length; i += 4)
      if (thin.data[i + 1] < deep.data[i + 1] - 40) n++;
    return n;
  };
  const thin = await look(report(5, 5)),
    deep = await look(report(150, 5));
  assert.ok(bared(thin, deep) > 5000, bared(thin, deep) + " pixels");
  const earlier = await look(() =>
    ui.set({ previous: true, minutes: 720, time: "Midday", weather: "Clear" }),
  );
  assert.ok(bared(earlier, deep) > 5000, "the day before had less snow");
  const again = await look(() => ui.set({ previous: false }));
  assert.ok(bared(again, deep) < 200, "and today has as much as before");
  assert.deepEqual(ui.errors, []);
});

test("Backcountry costs one small texture, when it first opens, and no shader", async (t) => {
  const ui = await openPage(t),
    folder = mkdtempSync(tmpdir() + "/computed-") + "/";
  t.after(() => rmSync(folder, { recursive: true }));
  writePack(folder, computed());
  await ui.page.route("**/mountains/testberg/pack/*", (route) =>
    route.fulfill({
      path: folder + new URL(route.request().url()).pathname.split("/").at(-1),
    }),
  );
  await ui.open("testberg");
  await ui.quiet();
  const before = await ui.memory();
  await ui.set({ layers: { backcountry: true } });
  await ui.frames(6);
  const open = await ui.memory(),
    grid = 401 ** 2;
  assert.equal(open.programs, before.programs);
  const added = open.textureBytes - before.textureBytes;
  assert.ok(added >= 2 * grid, "the zones reached the GPU");
  assert.ok(added < 3 * grid, added + " B for " + grid + " cells");
  for (const layers of [
    { zones: false },
    { density: false, zones: true },
    { backcountry: false },
    { backcountry: true, density: true, steepness: true },
  ]) {
    await ui.set({ layers });
    await ui.frames();
  }
  const again = await ui.memory();
  assert.equal(again.programs, before.programs);
  assert.equal(again.textureBytes, open.textureBytes);
  const left = await ui.page.evaluate(() => {
    const renderer = renderers.at(-1).deref();
    window.bench.close();
    return { ...renderer.info.memory };
  });
  assert.deepEqual(left, { geometries: 0, textures: 0 });
  assert.deepEqual(ui.errors, []);
});

test("drawing the treeline costs no texture, buffer or shader", async (t) => {
  const ui = await openPage(t),
    folder = mkdtempSync(tmpdir() + "/alpine-") + "/";
  t.after(() => rmSync(folder, { recursive: true }));
  writePack(folder, alpine());
  await ui.page.route("**/mountains/testberg/pack/*", (route) =>
    route.fulfill({
      path: folder + new URL(route.request().url()).pathname.split("/").at(-1),
    }),
  );
  await ui.open("testberg");
  await ui.set({ time: "Midday", weather: "Clear" });
  await ui.quiet();
  const count = async () => {
      const { programs, buffers, textureBytes } = await ui.memory();
      return { programs, buffers, textureBytes };
    },
    before = await count(),
    picture = async () => PNG.sync.read(await ui.page.screenshot()).data,
    plain = await picture();
  await ui.set({ layers: { treeline: true } });
  await ui.frames(6);
  const drawn = await picture();
  let differ = 0;
  for (let i = 0; i < plain.length; i += 4)
    if (Math.abs(plain[i] - drawn[i]) > 40) differ++;
  assert.ok(differ > 300, differ + " pixels of line");
  assert.deepEqual(await count(), before);
  const left = await ui.page.evaluate(() => {
    const renderer = renderers.at(-1).deref();
    window.bench.close();
    return { ...renderer.info.memory };
  });
  assert.deepEqual(left, { geometries: 0, textures: 0 });
  assert.deepEqual(ui.errors, []);
});

test("flying to any lift terminal builds no new geometry", async (t) => {
  const ui = await openPage(t);
  await ui.open(pick("bolton-valley", ({ lifts }) => lifts.length > 2));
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

test("a full-size map keeps its GPU textures small in any light and weather", async (t) => {
  const ui = await openPage(t, { width: 1440, height: 900 });
  await ui.open(pick("killington"));
  const size = async (change) => {
    await ui.set({ layers: { weather: true, steepness: true }, ...change });
    await ui.frames(6);
    return (await ui.memory()).textureBytes / 1e6;
  };
  const clear = await size({ time: "Midday", weather: "Clear" });
  assert.ok(clear > 20, "the probe sees the textures");
  assert.ok(clear < 51, clear + " MB in clear daylight");
  const cloudy = await size({ time: "Midday", weather: "Overcast" });
  assert.ok(cloudy < 55.8, cloudy + " MB under clouds");
  const sunset = await size({ time: "Alpenglow", weather: "Overcast" });
  assert.ok(sunset - cloudy < 0.8, sunset - cloudy + " MB for bloom");
  // Glowing lights add bloom, and the stars have their own texture.
  const night = await size({ time: "Night", weather: "Snow" });
  assert.ok(night < 63, night + " MB on a snowy night");
  const again = await size({ time: "Midday", weather: "Clear" });
  assert.ok(again < clear + 4, "a night sky does not stay in memory");
  assert.deepEqual(ui.errors, []);
});

test("a close look at groomed snow stays small and leaves with its map", async (t) => {
  const ui = await openPage(t, { width: 1440, height: 900 });
  // Streamed ground brings textures of its own.
  const plain = (pack) => !pack.mountain.detail;
  for (const slug of [
    pick("stowe", plain),
    pick("whistler-blackcomb", plain),
  ]) {
    await ui.open(slug);
    await ui.set({ time: "Midday", weather: "Clear" });
    await ui.quiet();
    const before = (await ui.memory()).textureBytes;
    // Fly to the middle of a groomed run, and look at it from two sides.
    const found = await ui.page.evaluate(async () => {
      const { pack } = window.bench,
        run = pack.trails.find((f) => pack.ops.groomedPath(f, false));
      if (!run) return false;
      map.select(run.id);
      return true;
    });
    assert.ok(found || slug !== "stowe", "a groomed run");
    await ui.frames(3);
    for (let i = 0; i < 6; i++) {
      await ui.page.evaluate(() =>
        window.bench.root().querySelector("#zin").click(),
      );
      await ui.frames(3);
    }
    const added = ((await ui.memory()).textureBytes - before) / 1e6;
    if (found) assert.ok(added > 0.4, added + " MB, so the run was in view");
    assert.ok(added < 2.5, added + " MB for corduroy");
    const left = await ui.page.evaluate(() => {
      const renderer = renderers.at(-1).deref();
      window.bench.close();
      return { ...renderer.info.memory };
    });
    assert.deepEqual(left, { geometries: 0, textures: 0 }, slug);
  }
  assert.deepEqual(ui.errors, []);
});

for (const [screen, size, textures, samples] of [
  ["computer", { width: 1440, height: 900 }, 63, 42],
  ["phone", { width: 412, height: 915, dpr: 3 }, 70, 25],
])
  test(`smooth edges on a ${screen} stay within their share of graphics memory`, async (t) => {
    const ui = await openPage(t, size, { init: claimCard });
    await ui.open(pick("killington"));
    await ui.set({ time: "Night", weather: "Snow" });
    await ui.frames(6);
    const { textureBytes, sampleBytes } = await ui.memory();
    assert.ok(sampleBytes > 1e6, `${sampleBytes} B of samples`);
    assert.ok(sampleBytes < samples * 1e6, sampleBytes / 1e6 + " MB");
    assert.ok(textureBytes < textures * 1e6, textureBytes / 1e6 + " MB");
    await ui.close();
    await ui.frames();
    assert.equal((await ui.memory()).sampleBytes, 0);
    assert.deepEqual(ui.errors, []);
  });

// Every browser here asks for less motion, so nothing moves by itself.
const still = {
  time: "Alpenglow",
  weather: "Overcast",
  layers: { lifts: false },
};
/** The map in one light, with nothing moving. */
async function portrait(t, slug, options, size) {
  const ui = await openPage(t, size, options);
  await ui.open(slug);
  await ui.page.evaluate(hideUnsteadyText);
  await ui.set(still);
  await ui.quiet();
  await ui.frames(6);
  return { ui, pixels: PNG.sync.read(await ui.page.screenshot()).data };
}
const visible = (a, b) => {
  assert.equal(a.length, b.length);
  let n = 0;
  for (let j = 0; j < a.length; j += 4)
    if (Math.max(...[0, 1, 2].map((c) => Math.abs(a[j + c] - b[j + c]))) > 16)
      n++;
  return n / (a.length / 4);
};
// A strict page: no network but the pack, and workers only from blobs.
const strictPolicy =
  "sandbox allow-scripts; default-src 'none'; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; worker-src blob:; connect-src *";
/** Run `code` in every worker of the page before its own script. */
const inWorkers = (code) => ({
  content: `{
    const Native = window.Blob;
    window.Blob = class extends Native {
      constructor(parts, options) {
        super([${JSON.stringify(code)}, ...parts], options);
      }
    };
  }`,
});

test("a map opens the same way with and without workers", async (t) => {
  const slug = pick("bolton-valley"),
    normal = await portrait(t, slug);
  assert.deepEqual(normal.ui.errors, []);
  assert.ok(normal.ui.workers.length > 0, "workers did the heavy work");
  assert.equal(normal.ui.page.workers().length, 0, "and have left");
  const cases = {
    "workers blocked by the page's policy": {
      headers: { "content-security-policy": "worker-src 'none'" },
    },
    "a browser without workers": { init: () => delete window.Worker },
    // Older Safari has workers without OffscreenCanvas.
    "a worker without canvases": {
      init: inWorkers("delete self.OffscreenCanvas;"),
    },
    "a worker that fails halfway": {
      init: inWorkers("OffscreenCanvas.prototype.getContext = () => null;"),
    },
  };
  const read = (ui) => ui.page.evaluate(() => window.readPixels2D);
  const size = load(slug).mountain.terrain.canopy.size;
  for (const [name, options] of Object.entries(cases)) {
    const other = await portrait(t, slug, options);
    // A page that bakes the small shapes of the ground itself takes its time.
    let { pixels } = other;
    for (let i = 0; i < 60 && visible(normal.pixels, pixels); i++) {
      await other.ui.page.waitForTimeout(500);
      pixels = PNG.sync.read(await other.ui.page.screenshot()).data;
    }
    assert.equal(visible(normal.pixels, pixels), 0, name);
    // The page must now read at least the entire ground mask itself.
    assert.ok(
      (await read(other.ui)) - (await read(normal.ui)) >= size ** 2,
      name,
    );
    // On small maps shader compilation can outlast terrain preparation.
    // Compare long tasks on the full-size grids used in the benchmark.
    const longest = (ui) =>
      ui.page.evaluate(() => Math.max(...window.__probe.long.map((l) => l[1])));
    if (size >= 3072)
      assert.ok(
        (await longest(other.ui)) > 1.5 * (await longest(normal.ui)),
        name + " still had help",
      );
    assert.equal(other.ui.page.workers().length, 0, name);
  }
});

test("a map in a sandboxed frame uses its workers", async (t) => {
  const ui = await openPage(t);
  await ui.page.route(site.base + "0/?framed", async (route) => {
    const response = await route.fetch({ url: site.base + "0/" });
    await route.fulfill({
      response,
      headers: {
        ...response.headers(),
        "content-security-policy": strictPolicy,
      },
    });
  });
  await ui.page.route("**/mountains/**", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      headers: { ...response.headers(), "access-control-allow-origin": "*" },
    });
  });
  await ui.page.route("**/0/assets/**", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      headers: { ...response.headers(), "access-control-allow-origin": "*" },
    });
  });
  await ui.page.evaluate(() => {
    const frame = document.createElement("iframe");
    frame.src = "./?framed";
    frame.sandbox = "allow-scripts";
    frame.style.cssText = "position:fixed;inset:0;width:100%;height:100%";
    document.body.append(frame);
  });
  const frame = await (await ui.page.waitForSelector("iframe")).contentFrame();
  await frame.waitForFunction(() => window.bench);
  await frame.evaluate(
    (slug) => window.bench.open(slug),
    pick("bolton-valley"),
  );
  assert.equal(await frame.evaluate(() => origin), "null");
  assert.equal(ui.workers.length, 2);
  assert.equal(ui.page.workers().length, 0);
  assert.deepEqual(ui.errors, []);
});

test("the ground looks the same in every texture format a device may have", async (t) => {
  // Looking straight down shows the most ground, and the most thin lines. Roads
  // are lit at night.
  const large = { width: 1440, height: 900 };
  const slug = pick("bolton-valley");
  const size = load(slug).mountain.terrain.canopy.size;
  async function album(init) {
    const { ui, pixels } = await portrait(t, slug, { init }, large),
      shots = { opening: pixels };
    await ui.page.evaluate(() =>
      window.map.camera(
        Math.min(3, window.bench.pack.mountain.cameras.length - 1),
      ),
    );
    for (const time of ["Midday", "Night"]) {
      await ui.set({ time, weather: "Clear" });
      await ui.quiet();
      await ui.frames(6);
      shots[time] = PNG.sync.read(await ui.page.screenshot()).data;
    }
    assert.deepEqual(ui.errors, []);
    return { shots, bytes: (await ui.memory()).textureBytes };
  }
  const whole = await album(plainTextures);
  for (const [device, init] of [["a computer"], ["a phone", phoneTextures]]) {
    const { shots, bytes } = await album(init);
    for (const [view, pixels] of Object.entries(shots)) {
      const share = visible(whole.shots[view], pixels);
      // Mostly the rims of road lamps at night.
      assert.ok(share < 0.0008, `${device}, ${view}: ${share}`);
    }
    // The full-resolution mask saves one byte per texel. Smaller maps use
    // smaller masks, so the savings scale with their area.
    assert.ok(bytes <= whole.bytes - size ** 2, device + " needs less memory");
  }
});

test("a larger window gets a sky as sharp as a map opened at that size", async (t) => {
  const small = { width: 700, height: 380 },
    large = { width: 1280, height: 860 };
  const ui = await openPage(t, small);
  await ui.open(pick("bolton-valley"));
  await ui.set(still);
  await ui.frames(4);
  await ui.page.setViewportSize(large);
  await ui.page.evaluate(hideUnsteadyText);
  await ui.quiet();
  // The view keeps its place for the opening camera, so ask for it again.
  await ui.page.evaluate(() => window.map.camera(0));
  await ui.quiet();
  await ui.frames(6);
  const grown = PNG.sync.read(await ui.page.screenshot()).data,
    fresh = await portrait(t, pick("bolton-valley"), {}, large);
  assert.ok(visible(grown, fresh.pixels) < 0.0002);
});

test("leaving while the workers prepare the map stops them", async (t) => {
  const ui = await openPage(t);
  const outcome = await ui.page.evaluate(async (slug) => {
    const opening = window.bench.open(slug).then(
      () => "opened",
      (e) => e.name,
    );
    while (
      !performance.getEntriesByName(
        `${location.origin}/mountains/${slug}/pack/hazards.bin`,
      ).length
    )
      await new Promise((r) => setTimeout(r, 1));
    window.map.destroy();
    return opening;
  }, pick("killington"));
  assert.equal(outcome, "AbortError");
  assert.equal(ui.workers.length, 2, "there were workers to stop");
  assert.equal(await ui.working(), 0);
  await ui.page.waitForTimeout(1000);
  assert.equal((await ui.memory()).buffers, 0);
  assert.deepEqual(ui.errors, []);
});

// Include dense villages and terrain whose grid does not divide into 200-cell tiles.
const memoryMaps = [
  "hudson-bay-mountain",
  "powder-king",
  "troll-resort",
  "sasquatch",
  "shames-mountain",
  "bluewood",
  "northstar",
  "mt-hood-meadows",
  "timberline-lodge",
  "sugar-bowl",
  "kirkwood",
  "sierra-at-tahoe",
  "killington",
  "vail",
  "beaver-creek",
  "keystone",
  "steamboat",
  "telluride",
  "winter-park",
  "summit-at-snoqualmie",
];
for (const slug of new Set(memoryMaps.map((name) => pick(name))))
  test(`an open map holds no copy of what the GPU already has on ${slug}`, async (t) => {
    const ui = await openPage(t);
    const { bytes: empty } = await ui.held();
    await ui.open(slug);
    await ui.quiet();
    const { bytes } = await ui.held(),
      { buffers, bufferBytes } = await ui.memory(),
      geometry = bufferBytes / 1e6;
    assert.ok(buffers > 0 && bufferBytes > 0, "the probe sees live buffers");
    assert.ok(geometry < 16, geometry + " MB of geometry, with every model");
    // Terrain, trees and lifts stay in memory for questions about the map. The
    // 13 MB ground mask and the compressed files must not.
    assert.ok(bytes - empty < 50e6, ((bytes - empty) / 1e6).toFixed(1) + " MB");
    await ui.close();
    assert.equal((await ui.memory()).bufferBytes, 0);
    assert.deepEqual(ui.errors, []);
  });

test("a graphics context that is lost during loading only delays the map", async (t) => {
  const ui = await openPage(
    t,
    { width: 800, height: 600 },
    {
      init: () => {
        const native = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
          const context = native.call(this, kind, ...rest);
          if (kind === "webgl2") window.lost ??= context;
          return context;
        };
      },
    },
  );
  // A quick loss can be over before the map looks, and a slow one is not.
  for (const pause of [0, 3000]) {
    await ui.page.evaluate(
      async ([pause, slug]) => {
        window.lost = null;
        const { prototype } = WebGL2RenderingContext,
          { fenceSync } = prototype,
          later = window.setTimeout,
          lose = (canvas, extension) => {
            canvas.addEventListener("webglcontextlost", () =>
              later(() => extension.restoreContext(), pause),
            );
            extension.loseContext();
          };
        // Lose it once the map waits for the GPU, or while files still load. The
        // map can come to that in one go, so be there before it starts.
        if (!pause)
          prototype.fenceSync = function (...args) {
            prototype.fenceSync = fenceSync;
            const { canvas } = this,
              back = new Promise((r) =>
                canvas.addEventListener("webglcontextrestored", r),
              ),
              extension = this.getExtension("WEBGL_lose_context");
            // Let the map look again only when the context is back already.
            window.setTimeout = (f, ...rest) =>
              later(() => back.then(() => f()), ...rest);
            queueMicrotask(() => lose(canvas, extension));
            return fenceSync.apply(this, args);
          };
        const opening = window.bench.open(slug);
        if (pause) {
          while (!window.lost) await new Promise((r) => setTimeout(r, 1));
          lose(
            window.lost.canvas,
            window.lost.getExtension("WEBGL_lose_context"),
          );
        }
        await opening;
        window.setTimeout = later;
      },
      [pause, pick("bolton-valley")],
    );
    await ui.frames(6);
    assert.ok((await ui.memory()).textureBytes > 20e6);
    if (!pause) await ui.close();
  }
  assert.ok((await ui.page.evaluate(() => window.__probe.draws)) > 20);
  assert.deepEqual(ui.errors, []);
});

test("a damaged grid says what is wrong, also from a worker", async (t) => {
  const ui = await openPage(t);
  await ui.page.route("**/dem.bin", (route) =>
    route.fulfill({ body: Buffer.from("not a grid at all") }),
  );
  const { message, shown } = await ui.page.evaluate(async (slug) => {
    const message = await window.bench.open(slug).then(
      () => "opened",
      (e) => e.message,
    );
    const shown = window.bench.root().querySelector("[role=alert]").textContent;
    return { message, shown };
  }, pick("bolton-valley"));
  assert.match(message, /zlib/i);
  assert.ok(shown.includes(message));
  assert.equal(await ui.working(), 0);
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
const quiet = `#labels, #labels *, #markers, #cursor, #feature { visibility:hidden !important }`;

test("the forest keeps its density through a full turn", async (t) => {
  // OrbitControls turns 2π × rotateSpeed (0.54) per viewport height, so a
  // quarter turn is a whole number of pixels here.
  const ui = await openPage(t, { width: 1050, height: 756 });
  await ui.open(pick("killington"));
  await ui.set({ time: "Midday", weather: "Clear" });
  await ui.page.evaluate((css) => {
    const style = document.createElement("style");
    style.textContent = css;
    window.bench.root().append(style);
  }, quiet);
  // The small shapes of snow arrive in idle time, and late on a busy computer.
  await ui.quiet();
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
  // On Ascutney the ground lifts the camera on its way around.
  const ui = await openPage(t, { width: 1440, height: 900 });
  await ui.open(pick("ascutney-outdoors"));
  await ui.set({ time: "Midday", weather: "Clear" });
  // A drag that starts on a label would not turn the map.
  await ui.page.evaluate((css) => {
    const style = document.createElement("style");
    style.textContent = css;
    window.bench.root().append(style);
  }, quiet);
  await ui.frames(12);
  await ui.page.evaluate(() => {
    const { prototype } = WebGL2RenderingContext,
      { bindVertexArray, drawElementsInstanced } = prototype;
    // Every block of forest has its own vertex array. One instance is a
    // cluster of 16 trees: eight, ten or fifteen triangles per tree.
    const blocks = (window.blocks = new Map());
    let bound;
    prototype.bindVertexArray = function (array) {
      bound = array;
      return bindVertexArray.call(this, array);
    };
    prototype.drawElementsInstanced = function (...call) {
      if ([16 * 8 * 3, 16 * 10 * 3, 16 * 15 * 3].includes(call[1]))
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
  // Small or bare hills have fewer blocks of forest than Ascutney.
  assert.ok(seen.length > 20, seen.length + " blocks of forest came into view");
  assert.deepEqual(
    seen.filter((counts) => counts.length > 1),
    [],
  );
  assert.deepEqual(ui.errors, []);
});

test("trail lines are exact once a drag ends and after every change", async (t) => {
  const ui = await openPage(t);
  // Real maps hold no status, so the invented resort stands in for them.
  await ui.open("testberg");
  await ui.set({ time: "Midday", weather: "Clear" });
  // The small shapes of snow arrive in idle time and change the ground a little.
  await ui.quiet();
  // Reading the lines draws the map again. What was on the page before that has
  // to be the same picture, or the map would show lines of a moment ago.
  const lines = async () => {
    const shown = await ui.page.screenshot(),
      exact = await ui.lines();
    await ui.frames();
    assert.ok(shown.equals(await ui.page.screenshot()), "nothing is stale");
    return exact;
  };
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
    return lines();
  };
  for (const [dx, dy] of [
    [60, 0],
    [-140, 90],
    [25, -60],
  ]) {
    const start = await lines(),
      { during, settled } = await turn(ui, dx, dy);
    assert.notEqual(settled.lines, start);
    assert.equal(during.lines, settled.lines, "also while the drag is held");
    assert.equal(settled.lines, await redrawn());
  }
  // The camera stays put, but what the lines show changes.
  const open = await lines();
  await ui.set({ layers: { closed: true } });
  await ui.frames();
  assert.notEqual(await lines(), open, "closed runs appear");
  await ui.set({ layers: { closed: false } });
  await ui.frames();
  assert.equal(await lines(), open, "closed runs leave");
  await ui.set({ previous: true });
  await ui.frames();
  assert.notEqual(await lines(), open, "yesterday had other closures");
  await ui.set({ previous: false });
  await ui.frames();
  assert.equal(await lines(), open);
  assert.deepEqual(ui.errors, []);
});

for (const [device, init] of [["a computer"], ["a phone", phoneTextures]])
  test(`the map comes back after the browser drops its graphics context on ${device}`, async (t) => {
    const ui = await openPage(t, undefined, { init });
    await ui.open(pick("bolton-valley", hasLights));
    await ui.set({
      time: "Night",
      weather: "Clear",
      layers: { steepness: true },
    });
    await ui.quiet();
    const before = PNG.sync.read(await ui.page.screenshot()).data,
      lines = await ui.lines();
    await ui.quiet();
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
    assert.ok(
      (await ui.page.evaluate(() => window.__probe.draws)) > draws + 20,
    );
    const now = PNG.sync.read(await ui.page.screenshot()).data;
    let changed = 0;
    for (let j = 0; j < now.length; j += 4)
      if (Math.abs(before[j + 1] - now[j + 1]) > 12) changed++;
    assert.ok(changed < (now.length / 4) * 0.005, changed + " pixels changed");
    assert.equal(await ui.lines(), lines, "the same trail lines");
    assert.deepEqual(ui.errors, []);
  });

test("a map opened in daylight has a daylight sky", async (t) => {
  const ui = await openPage(t);
  // Not every opening view shows the sky, but these two do. The page's clock
  // says midday, so Live and Midday share one sky.
  // Changing the weather here would repaint it and hide a wrong first sky.
  await ui.open(pick("killington", () => false));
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

/**
 * The invented resort with nothing but ground and sky, and ways to look at it.
 * The camera starts on the side that faces the sun and the moon.
 */
async function skyPage(t, size = { width: 960, height: 600 }) {
  const ui = await openPage(t, size);
  await ui.open("testberg");
  await ui.set({
    layers: { trails: false, trees: false, lifts: false, places: false },
  });
  await ui.page.evaluate(() => {
    const renderer = renderers.at(-1).deref(),
      { render } = renderer;
    for (const el of bench.root().querySelectorAll("*"))
      el.style.visibility = el === renderer.domElement ? "visible" : "hidden";
    renderer.render = function (scene, camera) {
      // How steeply the camera of the map looks down as drawn, the direction
      // to its right, and where the horizon and the middle of its view are on
      // the screen, as shares from the top and from the left.
      if (camera.isPerspectiveCamera) {
        const e = camera.matrixWorld.elements,
          p = camera.projectionMatrix.elements,
          slope = e[9] / Math.hypot(e[8], e[10]);
        window.drawn = {
          slope,
          right: [e[0], e[2]],
          horizon: (1 - slope * p[5] + p[9]) / 2,
          middle: (1 - p[8]) / 2,
        };
      }
      return render.call(this, scene, camera);
    };
  });
  const [ex, , ez] = resort().mountain.cameras[0].eye,
    side = [ex / Math.hypot(ex, ez), ez / Math.hypot(ex, ez)];
  return {
    ...ui,
    side,
    /** Look along `side`, and return the picture with the slope of the camera. */
    async view({ target, eye, elevation_m }) {
      await ui.page.evaluate(
        ([target, eye, elevation_m]) => {
          Object.assign(bench.pack.mountain.cameras[0], {
            target,
            eye,
            elevation_m,
            narrow: { scale: 1 },
          });
          map.camera(0);
        },
        [target, eye, elevation_m],
      );
      return this.picture();
    },
    /** What shows once the map rests, with the camera that drew it. */
    async picture() {
      await ui.quiet();
      const { data, width, height } = PNG.sync.read(await ui.page.screenshot()),
        level = (x, y) => {
          const i = (y * width + x) * 4;
          return (data[i] + data[i + 1] + data[i + 2]) / 3;
        };
      const drawn = await ui.page.evaluate(() => window.drawn);
      return { level, width, height, ...drawn };
    },
    /**
     * Look past the mountain at this many degrees, so that only sky shows, after
     * a walk around it by `turn` degrees.
     */
    over(degrees, turn = 0) {
      const a = (degrees * Math.PI) / 180,
        b = Math.atan2(...side) + (turn * Math.PI) / 180;
      return this.view({
        target: [0, 0],
        elevation_m: 9000,
        eye: [
          1500 * Math.sin(b) * Math.cos(a),
          1500 * Math.sin(a),
          1500 * Math.cos(b) * Math.cos(a),
        ],
      });
    },
  };
}
/** The widest bright disc of a picture: its middle, width and height. */
function disc({ level, width, height }, bright) {
  let best = { across: 0 };
  for (let y = 0; y < height; y++)
    for (let x = 0, run = 0; x <= width; x++)
      if (x < width && level(x, y) > bright) run++;
      else {
        if (run > best.across)
          best = { across: run, x: x - Math.ceil(run / 2), row: y };
        run = 0;
      }
  let top = best.row,
    bottom = best.row;
  while (top > 0 && level(best.x, top - 1) > bright) top--;
  while (bottom < height - 1 && level(best.x, bottom + 1) > bright) bottom++;
  return { ...best, down: bottom - top + 1, y: (top + bottom) / 2 };
}
/** How far something at the horizon moves on a screen between two pictures. */
const risen = (from, to) => (from.horizon - to.horizon) * to.height;

for (const [time, bright, device, size, tilts] of [
  ["Night", 215, "a laptop", { width: 960, height: 600 }, [3, 10, 17, 18]],
  ["Midday", 236, "a phone", { width: 390, height: 844 }, [3, 10, 17, 23]],
])
  test(`the sky keeps its size and follows the horizon when the view tilts on ${device} at ${time}`, async (t) => {
    const ui = await skyPage(t, size);
    await ui.set({ time, weather: "Clear" });
    const seen = [];
    for (const degrees of tilts) {
      const picture = await ui.over(degrees);
      seen.push({ ...picture, ...disc(picture, bright) });
    }
    t.diagnostic(
      JSON.stringify(seen.map((s) => [s.across, s.down, s.x, s.y, s.slope])),
    );
    const [low] = seen;
    assert.ok(low.across > 20, "a disc in the sky");
    for (const now of seen) {
      const { across, down, x, y } = now;
      assert.ok(Math.abs(across / low.across - 1) < 0.07, `${across} px wide`);
      assert.ok(Math.abs(down / low.down - 1) < 0.07, `${down} px high`);
      assert.ok(Math.abs(across / down - 1) < 0.07, "it is round");
      assert.ok(Math.abs(x - low.x) < 2, "it stays on its side");
      const rose = risen(low, now);
      assert.ok(Math.abs(low.y - y - rose) < 2, `${low.y - y} is not ${rose}`);
    }
    // It leaves over the top edge, and does not wait there.
    const steep = disc(await ui.over(32), bright);
    assert.ok(steep.across < low.across / 2, `${steep.across} px are left`);
    assert.deepEqual(ui.errors, []);
  });

test("the sky follows the horizon when the ground lifts the eye", async (t) => {
  const ui = await skyPage(t),
    [x, z] = ui.side;
  await ui.set({ time: "Night", weather: "Clear" });
  const level = await ui.over(5),
    before = disc(level, 215);
  // The eye would be deep inside the summit. It ends up on top, and looks
  // further down at the valley.
  const lifted = await ui.view({
      target: [-1700 * x, -1700 * z],
      elevation_m: 620,
      eye: [1700 * x, 80, 1700 * z],
    }),
    after = disc(lifted, 215);
  t.diagnostic(JSON.stringify([before, level.slope, after, lifted.slope]));
  assert.ok(lifted.slope > 0.15, "the ground lifted the eye");
  assert.ok(Math.abs(after.across / before.across - 1) < 0.07);
  assert.ok(Math.abs(after.down / before.down - 1) < 0.07, "nothing covers it");
  const rose = risen(level, lifted);
  assert.ok(
    Math.abs(before.y - after.y - rose) < 2,
    `${before.y - after.y} is not ${rose}`,
  );
  assert.deepEqual(ui.errors, []);
});

test("the sky stays with the horizon when the view makes room for a card", async (t) => {
  for (const [device, size] of [
    ["a phone", { width: 390, height: 844 }],
    ["a laptop", { width: 960, height: 600 }],
  ]) {
    const ui = await skyPage(t, size);
    await ui.set({ time: "Night", weather: "Clear" });
    const plain = await ui.over(12),
      before = disc(plain, 215);
    // Look at the same sky again with the card of a lift open. Its buttons move
    // the view to the side or up.
    await ui.page.evaluate(() => {
      map.select(bench.features.lift);
      const press = (button) => bench.root().querySelector(button).click();
      press('#feature [aria-keyshortcuts="T"]');
      press("#home");
    });
    const card = await ui.picture(),
      after = disc(card, 215),
      aside = (card.middle - plain.middle) * card.width;
    t.diagnostic(JSON.stringify([device, before, after, aside]));
    assert.ok(Math.abs(card.slope - plain.slope) < 1e-6, "the same view");
    assert.ok(
      Math.abs(aside) > 50 || Math.abs(risen(plain, card)) > 50,
      "the view made room",
    );
    assert.ok(Math.abs(after.across / before.across - 1) < 0.07);
    assert.ok(Math.abs(after.x - before.x - aside) < 2, device + " aside");
    assert.ok(Math.abs(before.y - after.y - risen(plain, card)) < 2, device);
    assert.deepEqual(ui.errors, []);
  }
});

test("a map that opens without a size shows its sky once it has one", async (t) => {
  const ui = await openPage(t, { width: 960, height: 600 });
  await ui.page.evaluate(() => {
    document.querySelector("#host").style.display = "none";
  });
  await ui.open("testberg");
  await ui.frames(4);
  await ui.page.evaluate(() => {
    document.querySelector("#host").style.display = "";
  });
  await ui.set({ time: "Night", weather: "Overcast" });
  await ui.quiet();
  assert.ok((await ui.memory()).textureBytes > 5e6, "the sky is painted");
  assert.deepEqual(ui.errors, []);
});

test("the sky moves aside when the view turns, and keeps its size", async (t) => {
  const ui = await skyPage(t);
  await ui.set({ time: "Night", weather: "Clear" });
  const middle = await ui.over(8),
    moon = disc(middle, 215),
    moved = [];
  for (const turn of [-25, 25]) {
    const view = await ui.over(8, turn),
      { across, x, y } = disc(view, 215),
      // Which way something far ahead of the first view went.
      ahead = middle.right[1] * view.right[0] - middle.right[0] * view.right[1];
    t.diagnostic(JSON.stringify([turn, across, x - moon.x, y - moon.y, ahead]));
    assert.ok(Math.abs(across / moon.across - 1) < 0.07);
    assert.ok(Math.abs(y - moon.y) < 2);
    assert.ok((x - moon.x) * ahead > 0, "it moves with what is far away");
    assert.ok(Math.abs(x - moon.x) > 20, "it moves");
    moved.push(x - moon.x);
  }
  assert.ok(Math.abs(moved[0] + moved[1]) < 3, "both ways alike");
  assert.deepEqual(ui.errors, []);
});

test("the sky has no streaks above the clouds or below the horizon", async (t) => {
  const ui = await skyPage(t),
    block = 6;
  /** How much blocks differ along rows and along columns. Blocks even out the dither. */
  const grain = ({ level, width }, from, to) => {
    const rows = [];
    for (let y = from; y + block <= to; y += block) {
      const row = [];
      for (let x = 0; x + block <= width; x += block) {
        let sum = 0;
        for (let i = 0; i < block ** 2; i++)
          sum += level(x + (i % block), y + Math.floor(i / block));
        row.push(sum / block ** 2);
      }
      rows.push(row);
    }
    let along = 0,
      down = 0;
    const n = (rows.length - 1) * (rows[0].length - 1);
    for (let j = 1; j < rows.length; j++)
      for (let i = 1; i < rows[0].length; i++) {
        along += Math.abs(rows[j][i] - rows[j][i - 1]) / n;
        down += Math.abs(rows[j][i] - rows[j - 1][i]) / n;
      }
    return { along, down };
  };
  for (const time of ["Midday", "Night"]) {
    await ui.set({ time, weather: "Overcast" });
    const low = grain(await ui.over(3), 0, 120),
      steep = await ui.over(32),
      haze = grain(steep, 0, steep.height);
    t.diagnostic(JSON.stringify([time, low, haze]));
    assert.ok(low.along > 1, time + " has clouds high up");
    assert.ok(low.along < 2 * low.down, time + " smears them");
    assert.ok(haze.along < 0.2, time + " shows clouds below the horizon");
  }
  assert.deepEqual(ui.errors, []);
});

test("stars are dots up to the upper edge of the flattest view", async (t) => {
  const ui = await skyPage(t);
  await ui.set({ time: "Night", weather: "Clear" });
  const { level, width } = await ui.over(3);
  let lit = 0,
    tails = 0;
  for (let y = 20; y < 120; y++)
    for (let x = 2; x < width - 2; x++) {
      const here = level(x, y);
      if (here < 30 + (level(x - 2, y) + level(x + 2, y)) / 2) continue;
      lit++;
      if (level(x, y - 14) > here - 20 && level(x, y + 14) > here - 20) tails++;
    }
  t.diagnostic(lit + " pixels of stars, " + tails + " in tails");
  assert.ok(lit > 40, lit + " pixels of stars");
  assert.ok(tails < lit / 20, tails + " of them in streaks");
  assert.deepEqual(ui.errors, []);
});

test("a first frame that fails is reported, and nothing keeps loading", async (t) => {
  const ui = await openPage(t);
  const { message, left } = await ui.page.evaluate(async (slug) => {
    WebGL2RenderingContext.prototype.drawElements = () => {
      throw new Error("driver trouble");
    };
    const message = await window.bench.open(slug).then(
      () => "opened",
      (e) => e.message,
    );
    const alert = window.bench.root().querySelector("[role=alert]");
    return { message, left: alert?.textContent };
  }, pick("bolton-valley"));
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
  const opened = await ui.page.evaluate(
    (slug) =>
      Promise.race([
        window.bench.open(slug).then(() => "ready"),
        new Promise((r) => setTimeout(r, 40000, "still waiting")),
      ]),
    pick("bolton-valley"),
  );
  assert.equal(opened, "ready");
  assert.deepEqual(ui.errors, []);
});

test("a map can leave before its first frame", async (t) => {
  const ui = await openPage(t);
  const outcome = await ui.page.evaluate(async (slug) => {
    // Shaders that never finish keep the map in its last wait before it shows.
    const { prototype } = WebGL2RenderingContext,
      { getExtension, getProgramParameter } = prototype,
      COMPLETION_STATUS_KHR = 0x91b1;
    prototype.getExtension = function (name) {
      return name === "KHR_parallel_shader_compile"
        ? { COMPLETION_STATUS_KHR }
        : getExtension.call(this, name);
    };
    prototype.getProgramParameter = function (program, name) {
      return name === COMPLETION_STATUS_KHR
        ? false
        : getProgramParameter.call(this, program, name);
    };
    const opening = window.bench.open(slug).then(
      () => "opened",
      (e) => e.name,
    );
    while (!window.__probe.programs) await new Promise((r) => setTimeout(r, 1));
    await new Promise((r) => setTimeout(r, 500));
    window.map.destroy();
    return opening;
  }, pick("bolton-valley"));
  assert.equal(outcome, "AbortError");
  await ui.page.waitForTimeout(1500);
  assert.equal((await ui.memory()).buffers, 0);
  assert.deepEqual(ui.errors, []);
});

test("opening a mountain sends a single copy of each grid to workers", async (t) => {
  const ui = await openPage(t, undefined, {
    init: () => {
      const send = Worker.prototype.postMessage;
      window.copied = [];
      Worker.prototype.postMessage = function (message, ...args) {
        for (const grid of Object.values(message.raw?.grids ?? {}))
          window.copied.push(grid.byteLength);
        return send.call(this, message, ...args);
      };
    },
  });
  await ui.open("testberg");
  const { sent, received } = await ui.page.evaluate(() => ({
    sent: window.copied,
    received: performance
      .getEntriesByType("resource")
      .filter((r) => r.name.endsWith(".bin"))
      .map((r) => r.decodedBodySize),
  }));
  assert.ok(received.length > 0);
  assert.deepEqual(sent.sort(), received.sort());
  assert.deepEqual(ui.errors, []);
});

test("close lift trips pause, resume and leave no graphics objects after switching", async (t) => {
  const ui = await openPage(t, { width: 390, height: 844, dpr: 2 });
  for (const slug of [
    "testberg",
    "killington",
    "whistler-blackcomb",
    "testberg",
  ]) {
    await ui.open(slug);
    await ui.set({ time: "Midday", weather: "Clear" });
    await ui.page.evaluate(() => {
      const p = bench.pack,
        l =
          p.lifts.find((f) => f.id === "bubble") ??
          p.lifts.find((f) => f.archetype === "quad") ??
          p.lifts[0];
      const view = p.mountain.cameras[0];
      const r = renderers.at(-1).deref();
      const render = r.render;
      window.foliage = window.carvers = 0;
      window.trip = { frame: 0, positions: [] };
      r.render = function (scene, ...args) {
        if (scene.getObjectByName("Lifts")) {
          trip.frame++;
          trip.positions = [];
        }
        scene.traverseVisible((o) => {
          if (o.name.startsWith("Passenger torso"))
            for (let i = 0; i < o.count; i++) {
              const at = 16 * i + 12;
              trip.positions.push(
                ...o.instanceMatrix.array.subarray(at, at + 3),
              );
            }
          if (o.name === "Snow boughs")
            foliage = Math.max(foliage, o.geometry.instanceCount);
          if (o.name.startsWith("Carver torso"))
            carvers = Math.max(carvers, o.count);
        });
        return render.call(this, scene, ...args);
      };
      Object.assign(view, {
        target: l.path[0],
        elevation_m: undefined,
        eye: [50, 50, 82],
        narrow: { scale: 1 },
      });
      map.camera(0);
    });
    await ui.quiet();
    await ui.frames(10);
    const m = await ui.memory();
    assert.ok(
      m.bufferBytes > 0 && m.bufferBytes < 16e6,
      slug + " " + m.bufferBytes,
    );
    if (slug === "whistler-blackcomb") {
      await ui.page.evaluate(() => {
        const p = bench.pack;
        p.mountain.cameras[0].target = p.lifts
          .find((l) => l.archetype === "quad")
          .path.at(-1);
        map.camera(0);
      });
      await ui.frames(6);
      const [trees, riders] = await ui.page.evaluate(() => [foliage, carvers]);
      assert.ok(
        trees > 0 && riders > 0 && riders <= 32,
        JSON.stringify({ trees, riders }),
      );
    }
    if (slug === "testberg") {
      // Idle preparation and shadow updates can redraw a paused scene.
      // Force a redraw and compare the passengers across actual renders.
      const snapshot = () => ui.page.evaluate(() => trip);
      const frozen = await snapshot();
      assert.ok(frozen.positions.length > 0);
      await ui.set({ layers: { trails: false } });
      await ui.frames(5);
      const paused = await snapshot();
      assert.ok(paused.frame > frozen.frame);
      assert.deepEqual(paused.positions, frozen.positions);
      await ui.page.emulateMedia({ reducedMotion: "no-preference" });
      await ui.frames(6);
      assert.notDeepEqual((await snapshot()).positions, paused.positions);
      await ui.page.emulateMedia({ reducedMotion: "reduce" });
    }
    const counts = await ui.page.evaluate(() => {
      const r = renderers.at(-1).deref(),
        gl = r.getContext();
      bench.close();
      return { ...r.info.memory, lost: gl.isContextLost() };
    });
    assert.deepEqual(counts, { textures: 0, geometries: 0, lost: true });
    const left = await ui.memory();
    assert.equal(left.buffers, 0);
    assert.equal(left.sampleBytes, 0);
    assert.ok(left.textureBytes < 1000);
  }
  assert.deepEqual(ui.errors, []);
});

test("an open lift shows moving passengers and ambient visitors without a reported wait", async (t) => {
  const ui = await openPage(t, undefined, {
    init: () => {
      window.traffic = [];
      window.addEventListener("DOMContentLoaded", () => {
        __THREE_DEVTOOLS__.addEventListener("observe", ({ detail: r }) => {
          if (!r.isWebGLRenderer) return;
          const render = r.render;
          r.render = function (scene, ...args) {
            const group = scene.getObjectByName("Lifts");
            if (group) {
              let visitors = 0,
                up = 0,
                boarding = 0,
                exit = 0;
              group.traverseVisible((o) => {
                if (o.name === "Corral jackets") visitors += o.count;
                if (!o.name.startsWith("Passenger torso")) return;
                for (let i = 0; i < o.count; i++) {
                  const z = o.instanceMatrix.array[i * 16 + 14];
                  if (z > 1201) boarding++;
                  else if (z < 29) exit++;
                  else up++;
                }
              });
              traffic.push({ visitors, up, boarding, exit });
            }
            return render.call(this, scene, ...args);
          };
        });
      });
    },
  });
  await ui.open("testberg");
  const report = async (open, wait_min) =>
    ui.page.evaluate(
      ([open, wait_min]) => {
        const p = bench.pack;
        Object.assign(p.mountain.cameras[0], {
          target: [0, 1200],
          eye: [45, 45, 70],
        });
        map.camera(0);
        map.set({ time: "Midday", weather: "Clear" });
        return map.operations({
          fetchedAt: new Date().toISOString(),
          today: { lifts: { bubble: { open, wait_min } }, closedTrails: [] },
        });
      },
      [open, wait_min],
    );
  assert.ok(await report(true));
  await ui.frames(6);
  const latest = () => ui.page.evaluate(() => traffic.at(-1));
  assert.ok((await latest()).visitors > 0);
  assert.ok((await latest()).up > 0);
  assert.equal(
    await ui.page.evaluate(() =>
      bench.pack.ops.wait(
        bench.pack.lifts.find((l) => l.id === "bubble"),
        false,
      ),
    ),
    null,
  );
  await report(true, 0);
  await ui.frames();
  assert.equal((await latest()).visitors, 0);
  await ui.page.emulateMedia({ reducedMotion: "no-preference" });
  await ui.page.evaluate(() => (traffic.length = 0));
  await ui.page.waitForFunction(() => traffic.some((f) => f.boarding > 0));
  await ui.page.evaluate(() => {
    Object.assign(bench.pack.mountain.cameras[0], {
      target: [0, 30],
      eye: [45, 45, 70],
    });
    map.camera(0);
  });
  await ui.page.evaluate(() => (traffic.length = 0));
  await ui.page.waitForFunction(() => traffic.some((f) => f.exit > 0));
  await ui.page.emulateMedia({ reducedMotion: "reduce" });
  await report(false);
  await ui.frames(6);
  assert.deepEqual(await latest(), {
    visitors: 0,
    up: 0,
    boarding: 0,
    exit: 0,
  });
  assert.deepEqual(ui.errors, []);
});

// Zoom from far to near, but keep drawing each step through the camera of the
// one before. What changes on the screen is then a change of detail.
for (const [subject, name, most, phone = false] of [
  ["trees", "the forest", { over: 8 }],
  ["lift", "a lift station", { middle: 0.9 }],
  ["lift", "a busy lift station on a phone", { middle: 0.9 }, true],
])
  test(`zooming in on ${name} never swaps its detail all at once`, async (t) => {
    const ui = await openPage(
      t,
      phone ? { width: 390, height: 844 } : { width: 720, height: 450 },
    );
    // Streamed ground changes the picture too. Without it, only models do.
    await ui.page.route("**/pack/detail/**", (route) =>
      route.fulfill({ contentType: "text/html", body: "" }),
    );
    await ui.open(pick(phone ? "whistler-blackcomb" : "killington"));
    await ui.set({
      time: "Midday",
      weather: "Clear",
      layers: { trails: false },
    });
    await ui.quiet();
    await ui.page.evaluate(() => {
      window.nextFrames = async (n) => {
        while (n--) await new Promise(window.__probe.native);
      };
    });
    await ui.page.evaluate(lodRig, subject);
    // On the phone, cover the overlap of the station, deck and carrier fades.
    const steps = await ui.page.evaluate(
      async ([from, to]) => {
        const steps = [];
        for (let d = from; d > to; d *= 0.95)
          steps.push({ d, ...(await window.sweep(d, d * 0.95)) });
        return steps;
      },
      phone ? [1120, 500] : [4700, 160],
    );
    assert.ok(
      steps.some(({ over }) => over > 0),
      "detail does change with distance",
    );
    for (const { d, ...step } of steps)
      for (const [key, limit] of Object.entries(most))
        assert.ok(
          step[key] < limit,
          `${step[key].toFixed(2)}% changed at once at ${Math.round(d)} m`,
        );
    assert.deepEqual(ui.errors, []);
  });

test("lifts stay in the picture when the ground lifts the eye", async (t) => {
  const ui = await openPage(t, { width: 720, height: 450 });
  await ui.open(pick("killington"));
  await ui.set({
    time: "Midday",
    weather: "Clear",
    layers: { trails: false, trees: false },
  });
  await ui.quiet();
  // How many lift models are drawn for an eye that starts inside the mountain,
  // right after the move and once it is drawn again from where it ended up.
  const drawn = await ui.page.evaluate(async () => {
    const { pack } = window.bench,
      [view] = pack.mountain.cameras,
      renderer = window.renderers.at(-1).deref(),
      { render } = renderer;
    let count = 0;
    renderer.render = function (scene, camera) {
      if (scene.getObjectByName("Lifts")) {
        count = 0;
        scene.traverseVisible(
          (o) => (count += o.isInstancedMesh ? o.count : 0),
        );
      }
      return render.call(this, scene, camera);
    };
    const frames = async (n) => {
      while (n--) await new Promise(window.__probe.native);
    };
    const results = [];
    for (const lift of pack.lifts.slice(0, 8)) {
      Object.assign(view, {
        target: lift.path[0],
        elevation_m: undefined,
        eye: [0, -260, 220],
        narrow: { scale: 1 },
      });
      window.map.camera(0);
      await frames(4);
      const first = count;
      // A change of the lifts places them all once more.
      window.map.set({ layers: { lifts: false } });
      await frames(2);
      window.map.set({ layers: { lifts: true } });
      await frames(4);
      results.push([first, count]);
    }
    return results;
  });
  assert.ok(drawn.some(([first]) => first > 20));
  for (const [first, again] of drawn) assert.equal(first, again);
  assert.deepEqual(ui.errors, []);
});

/** Opens the invented resort with streamed ground. `asked` holds the tiles that the map wants. */
async function streamedPage(t, size, { answer, init, raw = detailed() } = {}) {
  const ui = await openPage(t, size, { init }),
    folder = mkdtempSync(tmpdir() + "/detailed-") + "/",
    asked = [];
  t.after(() => rmSync(folder, { recursive: true }));
  writePack(folder, raw);
  await ui.page.route("**/mountains/testberg/pack/**", (route) => {
    const path = new URL(route.request().url()).pathname.split("/pack/")[1];
    if (!path.startsWith("detail/"))
      return route.fulfill({ path: folder + path });
    asked.push(path);
    return answer ? answer(route) : route.fulfill({ path: folder + path });
  });
  await ui.open("testberg");
  await ui.set({ time: "Midday", weather: "Clear" });
  const look = (target, eye) =>
    ui.page.evaluate(
      ([target, eye]) => {
        Object.assign(bench.pack.mountain.cameras[0], {
          target,
          eye,
          elevation_m: undefined,
          narrow: { scale: 1 },
        });
        map.camera(0);
      },
      [target, eye],
    );
  /** The page once it holds still. A busy processor draws the last frame late. */
  const picture = async () => {
    for (let last; ;) {
      const now = await ui.page.locator("#host").screenshot();
      if (last?.equals(now)) return PNG.sync.read(now);
      last = now;
      await ui.page.waitForTimeout(500);
    }
  };
  return { ...ui, asked, folder, look, picture };
}
test("a trail line stays whole on the map's ground and on surveyed ground, from near to far", async (t) => {
  // One straight run across bumps of up to 4.5 m, seen from down the slope.
  const raw = detailed(),
    z = -420;
  raw.trails.features = [
    {
      ...raw.trails.features[1],
      path: [
        [-900, z],
        [500, z],
      ],
    },
  ];
  delete raw.trails.features[0].grooming;
  for (const [device, size] of [
    ["desktop", undefined],
    ["phone", { width: 390, height: 844, dpr: 2 }],
  ]) {
    const ui = await streamedPage(t, size, { raw });
    await ui.set({ layers: { trees: false, lifts: false, places: false } });
    for (const range of [8000, 3000, 1400, 1000, 600, 250, 100]) {
      await ui.look([-200, z], [0, 0.5 * range, -0.87 * range]);
      await ui.quiet();
      const { columns, scale } = await ui.page.evaluate(async () => {
        const { data, width, height } = await window.trailLines(),
          columns = [];
        for (let x = 0; x < width; x++) {
          let n = 0;
          for (let y = 0; y < height; y++)
            n += data[(y * width + x) * 4 + 3] / 255;
          columns.push(n);
        }
        return { columns, scale: width / innerWidth };
      });
      // How far the run reaches to each side, in pixels of the page.
      const { width, height } = size ?? { width: 1050, height: 720 },
        fov = width / height < 0.86 ? 53 : 36,
        reach = Math.min(
          width / 2,
          (700 / range / Math.tan((fov * Math.PI) / 360)) * (height / 2),
        );
      // Ends nearer to the eye or farther from it move a little.
      const thick = columns.slice(
          Math.ceil((width / 2 - reach * 0.88) * scale),
          Math.floor((width / 2 + reach * 0.88) * scale),
        ),
        name = `${device} at ${range} m`,
        usual = thick.toSorted((a, b) => a - b)[thick.length >> 1] / scale;
      assert.ok(usual > 3.8 && usual < 6, `${name}: ${usual} px wide`);
      const thin = thick.filter((n) => n / scale < usual * 0.7).length;
      assert.ok(
        thin <= Math.ceil(thick.length * 0.01),
        `${name}: ${thin} of ${thick.length} columns are broken`,
      );
    }
    assert.ok(ui.asked.length > 0, "the survey was there close up");
    assert.deepEqual(ui.errors, []);
  }
});

/** The share of pixels that differ clearly. */
function changed(a, b) {
  let n = 0;
  for (let i = 0; i < a.data.length; i += 4)
    if (Math.abs(a.data[i] - b.data[i]) > 12) n++;
  return n / (a.data.length / 4);
}

test("fine ground streams in close up, stays within its memory and leaves with the map", async (t) => {
  for (const [size, init, most] of [
    [undefined, undefined, 27e6],
    [
      { width: 390, height: 844, dpr: 2 },
      () =>
        Object.defineProperty(Navigator.prototype, "deviceMemory", {
          get: () => 2,
        }),
      15e6,
    ],
  ]) {
    const ui = await streamedPage(t, size, { init });
    await ui.quiet();
    assert.deepEqual(ui.asked, [], "the overview asks for nothing");
    const far = await ui.memory();
    await ui.look([100, -100], [160, 110, 200]);
    await ui.quiet();
    assert.ok(ui.asked.length > 0 && ui.asked.length <= 6, ui.asked.join());
    assert.equal(new Set(ui.asked).size, ui.asked.length, "each only once");
    const close = await ui.memory(),
      added = close.textureBytes - far.textureBytes;
    assert.ok(added > 5e6 && added < most, added + " B of textures");
    assert.ok(close.bufferBytes < 16e6);
    // Looking around and coming back costs no further memory.
    await ui.look([-300, 200], [160, 110, 200]);
    await ui.quiet();
    await ui.look([100, -100], [1500, 900, 1900]);
    await ui.quiet();
    await ui.look([100, -100], [160, 110, 200]);
    await ui.quiet();
    assert.equal(new Set(ui.asked).size, ui.asked.length, "kept tiles");
    assert.equal((await ui.memory()).textureBytes, close.textureBytes);
    const left = await ui.page.evaluate(() => {
      const renderer = renderers.at(-1).deref();
      window.bench.close();
      return { ...renderer.info.memory };
    });
    assert.deepEqual(left, { geometries: 0, textures: 0 });
    assert.equal((await ui.memory()).buffers, 0);
    assert.equal(await ui.working(), 0);
    assert.deepEqual(ui.errors, []);
    await ui.page.close();
  }
});

test("fine ground shows the survey's bumps, and the far view stays as it was", async (t) => {
  const fine = await streamedPage(t),
    plain = await streamedPage(t, undefined, {
      // A connection that brings nothing useful, such as a sign-in page.
      answer: (route) =>
        route.fulfill({ contentType: "text/html", body: "<p>Hello</p>" }),
    });
  const both = async (target, eye) => {
    const pictures = [];
    for (const ui of [fine, plain]) {
      await ui.set({ layers: { trees: false, trails: false, lifts: false } });
      await ui.look(target, eye);
      await ui.quiet();
      pictures.push(await ui.picture());
    }
    return changed(...pictures);
  };
  const near = await both([-200, -450], [120, 90, 150]),
    // Back where the visit began, the fine ground has to be gone.
    far = await both([0, 0], [1500, 900, 1900]);
  // Just close enough for a first bit of fine ground. It has to cover the place
  // that the map's own ground leaves to it.
  for (const range of [1184, 1182, 1180, 1178]) {
    const first = await both([-200, -450], [0, range / 1.015, 1]);
    assert.ok(first < 0.0001, `${first} changed at ${range} m`);
  }
  assert.ok(far < 0.001, far + " of the far view changed");
  assert.ok(near > 0.1, near + " of the close view changed");
  assert.deepEqual(fine.errors, []);
  assert.deepEqual(plain.errors, []);
});

test("fine ground comes in bit by bit on the way closer", async (t) => {
  const ui = await streamedPage(t, { width: 720, height: 450 }),
    spot = [100, -100];
  await ui.set({ layers: { trails: false, trees: false } });
  // Have the tiles ready, so that only the range decides how much shows.
  await ui.look(spot, [160, 110, 200]);
  await ui.quiet();
  await ui.page.evaluate(() => {
    window.nextFrames = async (n) => {
      while (n--) await new Promise(window.__probe.native);
    };
  });
  await ui.page.evaluate(lodRig, spot);
  const steps = await ui.page.evaluate(async () => {
    const steps = [];
    for (let d = 2200; d > 250; d *= 0.96)
      steps.push({ d, ...(await window.sweep(d, d * 0.96)) });
    return steps;
  });
  const total = steps.reduce((sum, { over }) => sum + over, 0),
    worst = steps.reduce((a, b) => (b.over > a.over ? b : a));
  assert.ok(total > 1, total + "% in all steps: the survey does come in");
  assert.ok(
    worst.over < 3.3,
    `${worst.over.toFixed(2)}% changed at once at ${Math.round(worst.d)} m`,
  );
  assert.deepEqual(ui.errors, []);
});

test("fine ground that arrives late grows out of the map's own ground", async (t) => {
  const held = [],
    ui = await streamedPage(
      t,
      { width: 720, height: 450 },
      { answer: (route) => void held.push(route) },
    );
  await ui.set({ layers: { trails: false, trees: false } });
  await ui.look([100, -100], [160, 110, 200]);
  for (let i = 0; i < 100 && !held.length; i++)
    await ui.page.waitForTimeout(100);
  await ui.quiet();
  // How much of the picture changes from each frame to the next.
  await ui.page.evaluate(() => {
    const renderer = renderers.at(-1).deref(),
      gl = renderer.getContext(),
      draw = renderer.render;
    window.steps = [];
    let first = null,
      last = null;
    const share = (a, b) => {
      let n = 0;
      for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) > 16) n++;
      return (400 * n) / a.length;
    };
    window.overall = () => share(first, last);
    renderer.render = function (scene, camera) {
      draw.call(this, scene, camera);
      if (!scene.getObjectByName("Lifts")) return;
      const [w, h] = [gl.drawingBufferWidth, gl.drawingBufferHeight],
        now = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, now);
      if (last) window.steps.push(share(last, now));
      first ??= now;
      last = now;
    };
  });
  // Motion only from here on, because a map that holds still shows it at once.
  await ui.page.emulateMedia({ reducedMotion: "no-preference" });
  while (held.length) {
    const route = held.shift();
    await route.fulfill({
      path:
        ui.folder + new URL(route.request().url()).pathname.split("/pack/")[1],
    });
    await ui.page.waitForTimeout(1500);
  }
  // A slow processor draws few frames, and every one of them opens it a little.
  for (let last = -1, same = 0; same < 6;) {
    const overall = await ui.page.evaluate(() => window.overall());
    same = overall > 10 && Math.abs(overall - last) < 0.5 ? same + 1 : 0;
    last = overall;
    await ui.page.waitForTimeout(500);
  }
  const { steps, overall } = await ui.page.evaluate(() => ({
    steps: window.steps,
    overall: window.overall(),
  }));
  assert.ok(overall > 15, overall + "% in the end: the survey does come in");
  // Change may be fast, but it has to begin and end gradually. Ground that swaps
  // takes 18% of the picture from one frame to the next.
  const sudden = Math.max(
    ...steps.slice(1).map((now, k) => Math.abs(now - steps[k])),
  );
  assert.ok(sudden < 7, sudden + "% more than in the frame before");
  assert.deepEqual(ui.errors, []);
});

test("where nothing was surveyed, a close look shows the map's own ground", async (t) => {
  const pictures = [];
  // The only tile is in the far corner, so the disc opens over bare ground.
  for (const raw of [detailed(["0-0"]), resort()]) {
    const ui = await streamedPage(t, undefined, { raw });
    await ui.look([1300, -900], [160, 110, 200]);
    await ui.quiet();
    assert.deepEqual(ui.asked, []);
    // Steep ground is rock there, which has to stay.
    await ui.look([1850, 1000], [-160, 110, 200]);
    await ui.quiet();
    pictures.push(await ui.picture());
    assert.deepEqual(ui.errors, []);
  }
  const share = changed(...pictures);
  assert.ok(share < 0.001, share + " of the picture changed");
});

test("leaving while fine ground is on its way stops the downloads", async (t) => {
  const held = [];
  const ui = await streamedPage(t, undefined, {
    answer: (route) => void held.push(route),
  });
  const ended = [];
  ui.page.on("requestfailed", (r) => ended.push(r.url()));
  await ui.look([100, -100], [160, 110, 200]);
  for (let i = 0; i < 100 && !held.length; i++)
    await ui.page.waitForTimeout(100);
  assert.ok(held.length > 0);
  await ui.close();
  await ui.page.waitForTimeout(500);
  assert.equal(ended.length, held.length);
  assert.equal((await ui.memory()).buffers, 0);
  assert.deepEqual(ui.errors, []);
});

test("streetlights stand on surveyed ground, each with its light on the road beside it", async (t) => {
  const raw = detailed(),
    z = -100;
  // One street of two roads that run against each other.
  raw.roads.features = [-400, 400].map((x) => ({
    ...raw.roads.features[0],
    path: [
      [x, z],
      [10, z],
    ],
  }));
  raw.streams.features = [];
  const ui = await streamedPage(t, undefined, { raw });
  await ui.set({
    layers: { trees: false, lifts: false, places: false, trails: false },
  });
  /** Draw without some of the models, and return the camera and the posts. */
  const hide = (...names) =>
    ui.page.evaluate((names) => {
      const r = renderers.at(-1).deref();
      window.whole ??= r.render;
      r.render = function (scene, camera) {
        const gone = [];
        scene.traverseVisible((o) => names.includes(o.name) && gone.push(o));
        if (scene.getObjectByName("Lampposts")) window.seen = { scene, camera };
        for (const o of gone) o.layers.disable(0);
        window.whole.call(this, scene, camera);
        for (const o of gone) o.layers.enable(0);
      };
      map.camera(0);
    }, names);
  /** Look at a place, and say where places near it show on the page. */
  const aim = async (x) => {
    await ui.look([x, z], [20, 95, 75]);
    await ui.quiet();
    const view = await ui.page.evaluate(() => {
      const { camera } = window.seen;
      return camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse)
        .elements;
    });
    return (x, y, z) => {
      const at = (k) =>
        view[k] * x + view[4 + k] * y + view[8 + k] * z + view[12 + k];
      return [
        (0.5 + at(0) / at(3) / 2) * 1050,
        (0.5 - at(1) / at(3) / 2) * 720,
      ];
    };
  };
  const without = async (...names) => {
    await hide(...names);
    await ui.frames(4);
    return (await ui.picture()).data;
  };
  await hide();
  await aim(0);
  const posts = await ui.page.evaluate(() => {
    const posts = [];
    window.seen.scene.traverse((o) => {
      if (o.name !== "Lampposts") return;
      const own = o.matrix.clone();
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, own);
        const [x, , z] = own.premultiply(o.matrixWorld).elements.slice(12);
        if (Math.abs(x) < 60)
          posts.push({ x, z, level: bench.pack.height(x, z) });
      }
    });
    return posts;
  });
  assert.equal(posts.length, 3);
  const surveyed = (x, z) => 1.55 * bumps(x, z);
  assert.ok(
    posts.some(({ x, z }) => Math.abs(surveyed(x, z)) > 2),
    "the survey moves some of them by more than 2 m",
  );
  for (const { x, z: aside, level } of posts) {
    const pixel = await aim(x),
      all = await without(),
      bare = await without("Lampposts"),
      ground = level + surveyed(x, aside),
      [column, foot] = pixel(x, ground, aside),
      [tip, top] = pixel(x, ground + 5, aside),
      meter = (foot - top) / 5,
      rows = [];
    // Only the pole, and not the lamp beside it.
    for (
      let row = Math.round(foot - 9 * meter);
      row < foot + 5 * meter;
      row++
    ) {
      const on = column + ((tip - column) * (foot - row)) / (foot - top);
      for (const dx of [-1, 0, 1]) {
        const k = 4 * (row * 1050 + Math.round(on) + dx);
        if (Math.abs(all[k] - bare[k]) > 12) rows.push(row);
      }
    }
    assert.ok(rows.length > 3 * meter, "a pole at " + x.toFixed());
    const over = (foot - Math.max(...rows)) / meter,
      high = (foot - Math.min(...rows)) / meter;
    assert.ok(Math.abs(over) < 1, `the foot at ${x.toFixed()} is ${over} m up`);
    assert.ok(high > 5 && high < 7.5, `${high} m high at ${x.toFixed()}`);
  }

  await ui.set({ time: "Night" });
  let lean = 0;
  for (const { x, z: aside, level } of posts) {
    const pixel = await aim(x),
      night = await without("Lampposts", "Streetlights"),
      side = Math.sign(aside - z);
    /** How warm the asphalt is at a place on the road. */
    const [near, far, between] = [
      [x, z + 2.5 * side],
      [x, z - 2.5 * side],
      [x + 29, z],
    ].map(([x, z]) => {
      const [column, row] = pixel(x, level + surveyed(x, z), z).map(Math.round);
      let sum = 0;
      for (let j = -2; j <= 2; j++)
        for (let i = -2; i <= 2; i++) {
          const k = 4 * ((row + j) * 1050 + column + i);
          sum += night[k] - night[k + 2];
        }
      return sum / 25;
    });
    assert.ok(near > between + 40, `${near} by the lamp, ${between} between`);
    lean += near - far;
  }
  // The moon lights the slopes of both lanes differently, so look at all of them.
  assert.ok(lean > 40, `${lean} warmer on the sides of the lamps`);
  assert.deepEqual(ui.errors, []);
});

test("fine ground comes back after the graphics context was lost", async (t) => {
  const ui = await streamedPage(t);
  await ui.look([100, -100], [160, 110, 200]);
  await ui.quiet();
  const before = await ui.picture();
  await ui.page.evaluate(async () => {
    const gl = renderers.at(-1).deref().getContext(),
      lose = gl.getExtension("WEBGL_lose_context");
    lose.loseContext();
    await new Promise((r) => setTimeout(r, 300));
    lose.restoreContext();
    await new Promise((r) => setTimeout(r, 300));
  });
  await ui.quiet();
  assert.ok(changed(before, await ui.picture()) < 0.01);
  assert.deepEqual(ui.errors, []);
});

for (const slug of ["breckenridge", "whistler-blackcomb", "vail", "killington"])
  test(
    "plowed roads and crossings draw in daylight and at night on " + slug,
    async (t) => {
      const ui = await openPage(t, { width: 390, height: 844, dpr: 2 });
      await ui.open(slug);
      await ui.page.evaluate(() => {
        const r = renderers.at(-1).deref(),
          render = r.render;
        window.surfaces = new Map();
        window.roadTriangles = new Map();
        r.render = function (scene, ...args) {
          for (const name of ["Plowed roads", "Road bridges", "Ski bridges"]) {
            const o = scene.getObjectByName(name);
            if (!o?.receiveShadow || surfaces.has(name)) continue;
            if (name !== "Plowed roads" && !o.castShadow) continue;
            surfaces.set(name, o);
            const start = o.onBeforeRender;
            let before;
            o.onBeforeRender = function (...args) {
              start.apply(this, args);
              before = __probe.triangles;
            };
            o.onAfterRender = function () {
              roadTriangles.set(name, __probe.triangles - before);
            };
          }
          return render.call(this, scene, ...args);
        };
      });
      for (const time of ["Midday", "Night"]) {
        await ui.set({ time, weather: "Clear" });
        await ui.frames(4);
        const seen = await ui.page.evaluate(() => [...surfaces.keys()]);
        for (const name of [
          "Plowed roads",
          "Road bridges",
          ...(slug === "breckenridge" ? [] : ["Ski bridges"]),
        ])
          assert.ok(seen.includes(name), time + " " + name);
        if (time === "Midday" && slug === "killington") {
          const n = await ui.page.evaluate(() =>
            [...roadTriangles.values()].reduce((sum, count) => sum + count, 0),
          );
          assert.ok(
            n > 0 && n < 8000,
            n + " asphalt and span triangles in the overview",
          );
        }
        // A submitted batch can be entirely under the snow. Compare the
        // same view with and without each surface, keeping the bulbs.
        if (slug === "whistler-blackcomb") {
          const names =
            time === "Night"
              ? ["Plowed roads"]
              : ["Road bridges", "Ski bridges"];
          for (const name of names) {
            const picture = async (visible) => {
              await ui.page.evaluate(
                ([name, visible]) => {
                  const ski = name === "Ski bridges",
                    village = name === "Plowed roads";
                  surfaces.get(name).visible = visible;
                  Object.assign(bench.pack.mountain.cameras[0], {
                    target: ski
                      ? [-1807, -3493]
                      : village
                        ? [-1860, -3750]
                        : [-1784, -3635],
                    eye: ski
                      ? [32, 24, -17]
                      : village
                        ? [90, 210, 220]
                        : [13, 23, 35],
                    elevation_m: undefined,
                    narrow: { scale: 1 },
                  });
                  map.set({ layers: { trails: false } });
                  map.camera(0);
                },
                [name, visible],
              );
              await ui.quiet();
              return PNG.sync.read(await ui.page.locator("#map").screenshot());
            };
            const difference = changed(
              await picture(false),
              await picture(true),
            );
            assert.ok(difference > 0.003, name + " changed " + difference);
          }
        }
      }
      await ui.quiet();
      const calls = await ui.page.evaluate(() => __probe.draws);
      await ui.frames(10);
      assert.equal(await ui.page.evaluate(() => __probe.draws), calls);
      await ui.close();
      assert.equal((await ui.memory()).bufferBytes, 0);
      assert.deepEqual(ui.errors, []);
    },
  );

test("lodge models arrive after first paint, settle and leave other mountains alone", async (t) => {
  const ui = await openPage(t, { width: 720, height: 480 });
  const { page } = ui;
  const pending = Promise.withResolvers();
  let requests = 0;
  await page.route("**/lodges.glb", (route) => {
    requests++;
    pending.resolve(route);
  });
  await ui.open("whistler-blackcomb");
  await ui.quiet();
  assert.equal(requests, 0);
  const whistler = (await ui.memory()).bufferBytes;
  t.diagnostic("Whistler geometry bytes " + whistler);
  assert.ok(whistler < 16e6);
  await ui.close();
  await ui.open("killington");
  await page.evaluate(() => {
    const { mountain, lodges } = bench.pack;
    Object.assign(mountain.cameras[0], {
      target: lodges[0].point,
      eye: [-80, 50, 65],
      elevation_m: undefined,
    });
    map.camera(0);
    map.set({ time: "Midday", weather: "Clear", layers: { lifts: false } });
  });
  await ui.quiet();
  assert.equal(requests, 1);
  const shot = () =>
    page.screenshot({ clip: { x: 240, y: 180, width: 240, height: 130 } });
  const before = await shot();
  const buffers = await page.evaluate(() => Array.from(__probe.buffers.keys()));
  const bytes = (await ui.memory()).bufferBytes;
  await (await pending.promise).continue();
  await page.waitForFunction((n) => __probe.memory().bufferBytes !== n, bytes);
  await ui.quiet();
  const added = await page.evaluate(
    (ids) =>
      Array.from(__probe.buffers).reduce(
        (n, [id, size]) => n + (ids.includes(id) ? 0 : size),
        0,
      ),
    buffers,
  );
  t.diagnostic("Lodge geometry bytes " + added);
  assert.ok(added > 0 && added < 1e6);
  assert.ok(!before.equals(await shot()));
  const draws = await page.evaluate(() => __probe.draws);
  await ui.frames(12);
  assert.equal(await page.evaluate(() => __probe.draws), draws);
  await ui.close();
  assert.equal((await ui.memory()).buffers, 0);
  assert.deepEqual(ui.errors, []);
});

test("unreadable lodge models leave the first picture intact", async (t) => {
  const ui = await openPage(t, { width: 640, height: 420 });
  const pending = Promise.withResolvers();
  await ui.page.route("**/lodges.glb", (route) => pending.resolve(route));
  await ui.open("snowbird");
  await ui.page.evaluate(() => {
    const { mountain, lodges } = bench.pack;
    Object.assign(mountain.cameras[0], {
      target: lodges[0].point,
      eye: [80, 60, 95],
      elevation_m: undefined,
    });
    map.camera(0);
    map.set({ time: "Midday", weather: "Clear", layers: { lifts: false } });
  });
  await ui.quiet();
  const before = await ui.memory();
  const shot = () =>
    ui.page.screenshot({ clip: { x: 200, y: 108, width: 220, height: 158 } });
  const image = await shot();
  const done = ui.page.waitForResponse("**/lodges.glb");
  await (await pending.promise).fulfill({ body: "damaged", status: 200 });
  await (await done).finished();
  await ui.frames(8);
  assert.equal((await ui.memory()).bufferBytes, before.bufferBytes);
  assert.ok(image.equals(await shot()));
  assert.deepEqual(ui.errors, []);
  await ui.close();
});
