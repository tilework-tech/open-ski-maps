// How long a displayed frame takes in the views that people use, in a turn and at
// rest with moving lifts.
//
//   node bench/views.mjs ../base,. [rounds] [mobile|desktop] [killington,snowbird]
//
// Each engine has a browser of its own, one after another. A turn goes on for two
// seconds before it counts, because a slow device first finds out how many pixels
// of the ground it can draw. `sharp` is the one frame that a view needs to get
// all of its pixels back. `settled` is how long the ground is drawn again after the
// flight to a view.
import { chromium } from "playwright";
import { installProbe, phoneTextures, pinDate, pinMemory } from "./probe.js";
import { bundle, launchOptions, serve } from "./serve.mjs";

const [dirs = ".", rounds = 3, device = "mobile", mountains = "killington"] =
    process.argv.slice(2),
  engines = dirs.split(","),
  mobile = device === "mobile",
  shape = mobile
    ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 }
    : { viewport: { width: 1440, height: 900 } },
  views = ["overview", "lift base", "run close up"];
const site = await serve(await Promise.all(engines.map((dir) => bundle(dir))));
const median = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];

async function visit(engine, mountain) {
  const browser = await chromium.launch(launchOptions),
    found = {};
  try {
    const page = await browser.newPage(shape);
    await page.addInitScript(pinDate, Date.UTC(2026, 11, 27, 17));
    await page.addInitScript(pinMemory, 8);
    if (mobile) await page.addInitScript(phoneTextures);
    await page.addInitScript(installProbe);
    await page.goto(`${site.base}${engine}/?mountain=${mountain}`);
    await page.waitForFunction(() => window.bench?.ready);
    await page.evaluate(() =>
      window.map.set({ time: "Midday", weather: "Clear" }),
    );
    await page.waitForTimeout(5000);
    for (const view of views) {
      await page.evaluate((view) => {
        const { map, bench } = window,
          go = (feature, key) => {
            map.select(bench.features[feature]);
            bench
              .root()
              .querySelector(`#feature [aria-keyshortcuts="${key}"]`)
              .click();
          };
        if (view === "lift base") go("lift", "B");
        if (view === "run close up") go("trail", "T");
      }, view);
      // Streamed ground draws it again until all of it is there.
      found[view] = await page.evaluate(async () => {
        const p = window.__probe,
          start = performance.now();
        for (let last, at = start; performance.now() - at < 2500;) {
          if (p.cached !== last) at = performance.now();
          last = p.cached;
          await new Promise((r) => setTimeout(r, 100));
        }
        return { settled: performance.now() - start - 2500 };
      });
      const frames = await page.evaluate(async () => {
        const p = window.__probe,
          took = (frames) => frames.map((f) => f.interval).filter(Boolean),
          rest = took(await p.watch(3000));
        // Nobody turns a map by the same amount however long a frame takes.
        await p.drag(16, 9, 4);
        const turn = took(await p.drag(24, 9, 4)),
          after = took(await p.watch(1500));
        return { rest, turn, sharp: Math.max(...after) };
      });
      Object.assign(found[view], frames);
    }
    return found;
  } finally {
    await browser.close();
  }
}

const rows = [];
try {
  for (const mountain of mountains.split(",")) {
    const runs = engines.map(() => []);
    for (let round = 0; round < rounds; round++)
      for (const turn of engines.keys()) {
        const i = (turn + round) % engines.length;
        runs[i].push(await visit(i, mountain));
      }
    for (const view of views)
      for (const [i, engine] of engines.entries()) {
        const of = (key) =>
          Math.round(median(runs[i].flatMap((run) => run[view][key])));
        rows.push({
          mountain,
          view,
          engine,
          "turning ms": of("turn"),
          "at rest ms": of("rest"),
          "sharp ms": of("sharp"),
          "settled ms": of("settled"),
        });
      }
  }
} finally {
  site.close();
}
console.table(rows);
