// Engine performance benchmark. Two engine checkouts share one host page.
//
//   node bench/perf-bench.mjs --engines ../base,. --labels v1,pass2
//   node bench/perf-bench.mjs --engines . --labels now --profile
//   node bench/perf-bench.mjs --compare .bench/v1.json .bench/pass2.json
//
// Runs of the two engines alternate, so changes in machine load reach both.
//
// Options: --devices desktop,mobile  --runs 3  --mountain killington
//          --stages load,frames,switch
//          --backcountry    start in Backcountry
//          --stages orbit   load and a single full turn per visit
//          --switch a,b,c     mountains to open and close, one after another
//          --profile          CPU profile of the frame scenarios, unminified
//
// Frame intervals depend on the machine. Without a GPU, Chrome rasterizes on
// the CPU, so compare intervals only between engines measured together. Set
// GPU=1 to use a real one. Script time, draws, triangles and bytes hold
// everywhere.
import fs from "node:fs";
import { chromium } from "playwright";
import {
  installProbe,
  isError,
  pinDate,
  pinMemory,
  slowWorkers,
} from "./probe.js";
import { compare, percentile, summarize } from "./report.mjs";
import { built, bundle, launchOptions, serve } from "./serve.mjs";

const argv = process.argv.slice(2);
const option = (name, fallback) => {
  const i = argv.indexOf("--" + name);
  return i < 0 ? fallback : argv[i + 1];
};
if (argv[0] === "--compare") {
  const [a, b] = argv.slice(1).map((f) => JSON.parse(fs.readFileSync(f)));
  console.log(compare(a, b));
  process.exit();
}
const list = (name, fallback) => option(name, fallback).split(",");
const engines = list("engines", "."),
  labels = list("labels", "run"),
  runs = Number(option("runs", 3)),
  wanted = list("devices", "desktop,mobile"),
  stages = list("stages", "load,frames,switch"),
  mountain = option("mountain", "killington"),
  route = built(
    option("switch", "killington,bolton-valley,whiteface,stowe,killington"),
  ),
  backcountry = argv.includes("--backcountry"),
  profiling = argv.includes("--profile");
const devices = {
  desktop: {
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    cpu: 1,
  },
  // Everything 4x slower, also workers, and a typical 4G link.
  mobile: {
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    hasTouch: true,
    cpu: 4,
    network: { latency: 85, down: 9e6 / 8, up: 1.5e6 / 8 },
  },
};

const bundles = await Promise.all(
  engines.map((dir) => bundle(dir, { minify: !profiling })),
);
const site = await serve(bundles);
const builds = engines.map((_, i) => ({
  url: site.base + i + "/",
  label: labels[i] ?? "run" + i,
  out: `.bench/${labels[i] ?? "run" + i}.json`,
  results: Object.fromEntries(wanted.map((id) => [id, []])),
  code: [...bundles[i].values()].reduce((sum, b) => sum + b.length, 0),
}));

async function open(browser, device) {
  const { cpu, network, ...shape } = device;
  const context = await browser.newContext(shape),
    page = await context.newPage(),
    cdp = await context.newCDPSession(page);
  page.setDefaultTimeout(240000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => isError(m) && errors.push(m.text()));
  // Fixed daylight keeps scenes identical between runs.
  await page.addInitScript(pinDate, Date.UTC(2026, 11, 27, 17));
  await page.addInitScript(pinMemory, 8);
  await page.addInitScript(installProbe);
  if (cpu > 1) await page.addInitScript(slowWorkers, cpu);
  await cdp.send("Performance.enable");
  await cdp.send("Network.enable");
  if (network)
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: network.latency,
      downloadThroughput: network.down,
      uploadThroughput: network.up,
    });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpu });
  return { page, cdp, errors };
}
const metrics = async (cdp) =>
  Object.fromEntries(
    (await cdp.send("Performance.getMetrics")).metrics.map((m) => [
      m.name,
      m.value,
    ]),
  );

// A map counts as ready once it says so and a frame with the terrain is done.
const shown = (page) =>
  page.evaluate(async () => {
    const p = window.__probe;
    const from = p.triangles;
    while (!p.gl || p.triangles - from < 1000) await new Promise(p.native);
    // A readback returns only after the GPU has finished the frame.
    p.gl.readPixels(
      0,
      0,
      1,
      1,
      p.gl.RGBA,
      p.gl.UNSIGNED_BYTE,
      new Uint8Array(4),
    );
    return performance.now();
  });
async function load(browser, device, url) {
  const tab = await open(browser, device),
    { page, cdp } = tab;
  await page.addInitScript(() => {
    // Start watching as soon as the page has a map, not after a round trip.
    const p = window.__probe;
    const wait = () => {
      if (!window.bench?.ready || !p.gl || p.triangles < 1000)
        return p.native(wait);
      p.answered = performance.now();
      p.gl.readPixels(
        0,
        0,
        1,
        1,
        p.gl.RGBA,
        p.gl.UNSIGNED_BYTE,
        new Uint8Array(4),
      );
      p.shown = performance.now();
    };
    p.native(wait);
  });
  await page.goto(
    url + "?mountain=" + mountain + (backcountry ? "&backcountry" : ""),
    { waitUntil: "commit" },
  );
  await page.waitForFunction(() => window.__probe?.shown);
  if (
    backcountry &&
    !(await page.locator("#backcountry[aria-pressed=true]").count())
  )
    throw Error("Backcountry unavailable on " + mountain);
  const m = await metrics(cdp);
  // The browser reports a long task a moment after it ends.
  await page.waitForTimeout(300);
  const at = await page.evaluate(() => ({
    // Reading the pixels waits for the GPU. That wait is not the engine's.
    long: window.__probe.long
      .map(([t, d]) => Math.min(t + d, window.__probe.answered) - t)
      .filter((d) => d > 50),
    shown: window.__probe.shown,
    answered: window.__probe.answered,
    received: Math.max(
      ...performance.getEntriesByType("resource").map((e) => e.responseEnd),
    ),
    bytes: [
      ...performance.getEntriesByType("navigation"),
      ...performance.getEntriesByType("resource"),
    ].reduce((sum, e) => sum + e.encodedBodySize, 0),
  }));
  return {
    ...tab,
    result: {
      interactive: at.shown,
      startup: at.shown - at.received,
      script: m.ScriptDuration * 1000 - (at.shown - at.answered),
      bytes: at.bytes,
      // How long the page could not answer, past 50 ms per task.
      blocked: at.long.reduce((sum, d) => sum + d - 50, 0),
      longest: Math.max(0, ...at.long),
    },
  };
}

/** Everything the page still holds after a collection. */
async function heap(cdp) {
  await cdp.send("HeapProfiler.enable");
  for (let i = 0; i < 3; i++) await cdp.send("HeapProfiler.collectGarbage");
  const { usedSize, backingStorageSize = 0 } = await cdp.send(
    "Runtime.getHeapUsage",
  );
  const counters = await cdp.send("Memory.getDOMCounters");
  return {
    total: usedSize + backingStorageSize,
    arrays: backingStorageSize,
    listeners: counters.jsEventListeners,
    nodes: counters.nodes,
  };
}

async function scenarios(page, cdp, device) {
  const set = (change) => page.evaluate((c) => window.map.set(c), change);
  const settle = (n = 6) =>
    page.evaluate(async (n) => {
      for (let i = 0; i < n; i++) await new Promise(window.__probe.native);
    }, n);
  const measure = async (run) => {
    const a = await metrics(cdp);
    const frames = await run();
    const b = await metrics(cdp);
    const n = Math.max(1, frames.length);
    return {
      ...summarize(frames),
      worst: Math.max(0, ...frames.map((f) => f.js)),
      layouts: (b.LayoutCount - a.LayoutCount) / n,
      busy: (b.TaskDuration - a.TaskDuration) / (b.Timestamp - a.Timestamp),
    };
  };
  // `share` 1 turns 15° per frame, a full circle in 24 frames. A hand on a 60 Hz
  // screen turns about a tenth of that.
  const orbit = (steps = 24, share = 1) =>
    measure(() =>
      // OrbitControls turns 2π × rotateSpeed (0.54) per viewport height.
      page.evaluate(
        ([n, dx]) => window.__probe.drag(n, dx, 30),
        [steps, (device.viewport.height / 0.54 / 24) * share],
      ),
    );
  const watch = (ms) =>
    measure(() => page.evaluate((ms) => window.__probe.watch(ms), ms));
  const result = {};

  await set({ time: "Midday", weather: "Clear" });
  if (stages.includes("orbit")) {
    await settle(4);
    await orbit(4);
    await settle(3);
    result.orbit = await orbit();
    return result;
  }
  await settle(20);
  result.idle = await watch(3000);
  await orbit(6); // Warm the JIT before the measured pass.
  await settle();
  result.orbit = await orbit();
  await settle();
  result.glide = await orbit(36, 0.1);
  await settle();

  // The first visit to each close-up. Later visits reuse the models.
  const visit = (key) =>
    page.evaluate(async (key) => {
      const { map, bench, __probe: p } = window;
      const card = (k) =>
        bench
          .root()
          .querySelector(`#feature [aria-keyshortcuts="${k}"]`)
          .click();
      const watching = p.watch(2500);
      if (key === "lodge") map.select(bench.features.lodge);
      else card(key);
      return watching;
    }, key);
  await page.evaluate(() => window.map.select(window.bench.features.lift));
  await page.waitForTimeout(1500);
  result.lifts = await measure(async () => {
    const frames = [];
    for (const key of ["B", "T"]) frames.push(...(await visit(key)));
    return frames;
  });
  await page.evaluate(() => window.map.select(window.bench.features.trail));
  await page.waitForTimeout(1500);
  result.flight = await measure(async () => {
    const frames = [];
    for (const key of ["T", "B", "F", "lodge"])
      frames.push(...(await visit(key)).filter((f) => f.draws > 40));
    return frames;
  });
  result.toggle = await measure(() =>
    page.evaluate(async () => {
      const { map, __probe: p } = window,
        watching = p.watch(3000);
      for (const lifts of [false, true, false, true]) {
        map.set({ layers: { lifts } });
        await new Promise((r) => setTimeout(r, 600));
      }
      return watching;
    }),
  );

  await page.evaluate(() => window.map.camera(0));
  await page.waitForTimeout(1200);
  const programs = await page.evaluate(() => window.__probe.programs);
  await set({
    time: "Alpenglow",
    weather: "Snow",
    layers: { closed: true, backcountry: true, tracks: true },
  });
  await settle(20);
  result.heavy = await orbit();
  await settle();
  result.heavyIdle = await watch(2000);
  await set({ weather: "Rain" });
  await settle(20);
  result.rain = await orbit();
  await settle();
  result.recompiled = await page.evaluate(
    (n) => window.__probe.programs - n,
    programs,
  );
  return result;
}

/** Open and close mountains in one page, and see what each one leaves. */
async function switching(browser, device, url) {
  const { page, cdp, errors } = await open(browser, {
    ...device,
    network: null,
  });
  await page.goto(url);
  await page.waitForFunction(() => window.bench);
  const visits = [];
  const held = async () => ({
    heap: await heap(cdp),
    gpu: await page.evaluate(() => window.__probe.memory()),
  });
  const empty = await held();
  for (const slug of route) {
    const start = await page.evaluate((slug) => {
      const t = performance.now();
      return window.bench.open(slug).then(() => t);
    }, slug);
    const took = (await shown(page)) - start;
    await page.waitForTimeout(3000);
    const during = await held();
    await page.evaluate(() => window.bench.close());
    await page.waitForTimeout(400);
    visits.push({ slug, took, open: during, closed: await held() });
  }
  if (errors.length) throw Error("Page errors: " + errors.join("; "));
  return { empty, visits };
}

const median = (values) => percentile(values, 50);
const merge = (all) => {
  const [first] = all;
  if (typeof first === "number") return median(all);
  if (first === null || typeof first !== "object") return first;
  if (Array.isArray(first))
    return first.map((_, i) => merge(all.map((x) => x[i])));
  return Object.fromEntries(
    Object.keys(first).map((k) => [k, merge(all.map((x) => x[k]))]),
  );
};
async function measureBuild(build, id, run) {
  const device = devices[id],
    browser = await chromium.launch(launchOptions),
    record = {};
  if (stages.some((s) => ["load", "frames", "orbit"].includes(s))) {
    const { page, cdp, errors, result } = await load(
      browser,
      device,
      build.url,
    );
    build.renderer ??= await page.evaluate(() => {
      const gl = document.createElement("canvas").getContext("webgl2"),
        e = gl.getExtension("WEBGL_debug_renderer_info");
      return gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    });
    record.load = result;
    // Include anything an engine prepares in idle time after load.
    await page.waitForTimeout(id === "mobile" ? 8000 : 4000);
    record.heap = await heap(cdp);
    record.gpu = await page.evaluate(() => window.__probe.memory());
    if (stages.includes("frames") || stages.includes("orbit")) {
      if (profiling && !run) {
        await cdp.send("Profiler.enable");
        await cdp.send("Profiler.setSamplingInterval", { interval: 200 });
        await cdp.send("Profiler.start");
      }
      record.scenarios = await scenarios(page, cdp, device);
      if (profiling && !run) {
        const { profile } = await cdp.send("Profiler.stop");
        fs.writeFileSync(
          build.out.replace(/\.json$/, `-${id}.cpuprofile`),
          JSON.stringify(profile),
        );
      }
    }
    if (errors.length) throw Error("Page errors: " + errors.join("; "));
    await page.context().close();
  }
  if (stages.includes("switch"))
    record.switch = await switching(browser, device, build.url);
  build.results[id].push(record);
  const { load: l, scenarios: s, switch: w } = record;
  console.error(
    build.label,
    id,
    `run ${run + 1}/${runs}`,
    l ? `ready ${Math.round(l.interactive)} ms` : "",
    s
      ? `orbit ${s.orbit.interval.p50.toFixed(0)} ms, script ${s.orbit.js.mean.toFixed(1)} ms`
      : "",
    w
      ? "left " +
          w.visits
            .map((v) => (v.closed.heap.total / 1e6).toFixed(1))
            .join(" ") +
          " MB"
      : "",
  );
  await browser.close();
}
fs.mkdirSync(".bench", { recursive: true });
try {
  for (const id of wanted)
    for (let run = 0; run < runs; run++)
      for (const build of builds) await measureBuild(build, id, run);
} finally {
  site.close();
}
const reports = builds.map(({ label, code, renderer, results, out }) => {
  const report = {
    label,
    mountain,
    backcountry,
    runs,
    renderer,
    code,
    devices: Object.fromEntries(wanted.map((id) => [id, merge(results[id])])),
  };
  fs.writeFileSync(out, JSON.stringify(report, null, 1));
  return report;
});
console.log(compare(...reports));
