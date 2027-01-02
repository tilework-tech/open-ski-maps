// How long a phone works before a map is ready, and on what.
//
//   node bench/opening.mjs ../base,. [rounds] [killington,snowbird] [--profile]
//
// The page runs four times slower, and so do the workers. WORKERS=1 leaves the
// workers as fast as this computer, which shows the page alone. Nothing is drawn, so
// that software rendering does not hide the script: every draw call is left out,
// while shaders still compile and textures still load. DRAW=1 draws after all.
// Engines take turns, each in a fresh browser. --profile names the functions that
// take the most time, which needs a build that keeps names and runs a bit slower.
import { chromium } from "playwright";
import {
  installProbe,
  phoneTextures,
  pinDate,
  pinMemory,
  slowWorkers,
} from "./probe.js";
import { bundle, launchOptions, serve } from "./serve.mjs";

const args = process.argv.slice(2).filter((a) => !a.startsWith("--")),
  [dirs = ".", rounds = 7, mountains = "killington"] = args,
  profiling = process.argv.includes("--profile"),
  engines = dirs.split(","),
  RATE = 4,
  WORKERS = Number(process.env.WORKERS ?? RATE);
const site = await serve(
  await Promise.all(engines.map((dir) => bundle(dir, { minify: !profiling }))),
);
const median = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];

/** Runs in the page. Leaves out every draw call. */
function drawNothing() {
  for (const name of [
    "drawArrays",
    "drawElements",
    "drawRangeElements",
    "drawArraysInstanced",
    "drawElementsInstanced",
  ])
    WebGL2RenderingContext.prototype[name] = () => {};
}

async function visit(engine, mountain) {
  const browser = await chromium.launch(launchOptions);
  try {
    const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 3,
        hasTouch: true,
      }),
      cdp = await page.context().newCDPSession(page);
    await page.addInitScript(pinDate, Date.UTC(2026, 11, 27, 17));
    await page.addInitScript(pinMemory, 8);
    await page.addInitScript(phoneTextures);
    if (!process.env.DRAW) await page.addInitScript(drawNothing);
    await page.addInitScript(installProbe);
    if (WORKERS > 1) await page.addInitScript(slowWorkers, WORKERS);
    await page.goto(`${site.base}${engine}/`);
    await page.waitForFunction(() => window.bench);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: RATE });
    await cdp.send("Performance.enable");
    const script = async () =>
      (await cdp.send("Performance.getMetrics")).metrics.find(
        (m) => m.name === "TaskDuration",
      ).value * 1000;
    if (profiling) {
      await cdp.send("Profiler.enable");
      await cdp.send("Profiler.setSamplingInterval", { interval: 250 });
      await cdp.send("Profiler.start");
    }
    const before = await script(),
      result = await page.evaluate(async (slug) => {
        const start = performance.now();
        await window.bench.open(slug);
        const ready = performance.now(),
          tasks = window.__probe.long.filter(([t]) => t >= start);
        return {
          ready: ready - start,
          longest: Math.max(0, ...tasks.map(([, d]) => d)),
          blocked: tasks.reduce((sum, [, d]) => sum + Math.max(0, d - 50), 0),
        };
      }, mountain);
    result.busy = (await script()) - before;
    if (profiling) {
      const { profile } = await cdp.send("Profiler.stop");
      result.functions = named(profile);
    }
    return result;
  } finally {
    await browser.close();
  }
}

/** Time by function, its own and with all that it calls, in ms. */
function named({ nodes, samples, timeDeltas }) {
  const byId = new Map(nodes.map((n) => [n.id, { ...n, own: 0 }])),
    totals = new Map();
  samples.forEach((id, i) => (byId.get(id).own += timeDeltas[i] / 1000));
  const sum = (node, above) => {
    const name = `${node.callFrame.functionName || "(anonymous)"}:${node.callFrame.lineNumber}`,
      inside = new Set(above).add(name);
    let all = node.own;
    for (const child of node.children ?? [])
      all += sum(byId.get(child), inside);
    const entry = totals.get(name) ?? { own: 0, all: 0 };
    entry.own += node.own;
    // A function that calls itself counts once.
    if (!above.has(name)) entry.all += all;
    totals.set(name, entry);
    return all;
  };
  sum(byId.get(nodes[0].id), new Set());
  return totals;
}

try {
  for (const mountain of mountains.split(",")) {
    const runs = engines.map(() => []);
    for (let round = 0; round < rounds; round++)
      for (const turn of engines.keys()) {
        const i = (turn + round) % engines.length;
        runs[i].push(await visit(i, mountain));
      }
    console.table(
      engines.map((engine, i) => ({
        mountain,
        engine,
        ...Object.fromEntries(
          ["ready", "busy", "longest", "blocked"].map((key) => [
            key + " ms",
            Math.round(median(runs[i].map((r) => r[key]))),
          ]),
        ),
        rounds: runs[i].map((r) => Math.round(r.ready)).join(" "),
      })),
    );
    if (profiling)
      for (const [i, engine] of engines.entries()) {
        const all = runs[i].at(-1).functions;
        for (const key of ["own", "all"])
          console.log(
            `\n${engine}, ${mountain}: ${key === "own" ? "time of its own" : "with what it calls"}\n` +
              [...all]
                .sort((a, b) => b[1][key] - a[1][key])
                .slice(0, 60)
                .map(([name, t]) => `${t[key].toFixed(1).padStart(8)}  ${name}`)
                .join("\n"),
          );
      }
  }
} finally {
  site.close();
}
