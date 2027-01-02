// Which of several engines draws an orbit faster, when the difference is small?
//
//   node bench/duel.mjs ../base,. [rounds] [mobile]
//
// A machine's speed drifts by more than a few percent within minutes. All
// engines are open in one browser here and take turns, so drift reaches each of
// them alike. LAYERS='{"trails":false}' or a list with one entry per engine
// changes what they draw. Lifts stand still, so that waiting engines rest.
// TIME=Night draws the lights and their glow. CARD=1 smooths edges with samples, as
// on a graphics card. MOUNTAIN=vail picks another map.
import { chromium } from "playwright";
import { claimCard, installProbe, pinDate, pinMemory } from "./probe.js";
import { bundle, launchOptions, serve } from "./serve.mjs";

const [dirs, rounds = 8, device] = process.argv.slice(2),
  engines = dirs.split(","),
  layers = JSON.parse(process.env.LAYERS ?? "{}"),
  shape =
    device === "mobile"
      ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 }
      : { viewport: { width: 1440, height: 900 } };
const site = await serve(await Promise.all(engines.map((dir) => bundle(dir)))),
  browser = await chromium.launch(launchOptions),
  pages = [],
  took = engines.map(() => []);
const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
try {
  for (const i of engines.keys()) {
    const page = await (
      await browser.newContext({ ...shape, reducedMotion: "reduce" })
    ).newPage();
    await page.addInitScript(pinDate, Date.UTC(2026, 11, 27, 17));
    await page.addInitScript(pinMemory, 8);
    if (process.env.CARD) await page.addInitScript(claimCard);
    await page.addInitScript(installProbe);
    await page.goto(
      `${site.base}${i}/?mountain=${process.env.MOUNTAIN ?? "killington"}`,
    );
    await page.waitForFunction(() => window.bench?.ready);
    await page.evaluate(
      ([layers, time]) => window.map.set({ time, weather: "Clear", layers }),
      [
        Array.isArray(layers) ? layers[i] : layers,
        process.env.TIME ?? "Midday",
      ],
    );
    await page.waitForTimeout(5000);
    pages.push(page);
  }
  // The first round only warms up.
  for (let round = 0; round <= rounds; round++)
    for (const turn of engines.keys()) {
      const i = (turn + round) % engines.length;
      await pages[i].bringToFront();
      const frames = await pages[i].evaluate(
        (dx) => window.__probe.drag(24, dx, 30),
        shape.viewport.height / 0.54 / 24,
      );
      if (round)
        took[i].push(mean(frames.map((f) => f.interval).filter((v) => v > 0)));
    }
} finally {
  await browser.close();
  site.close();
}
const one = (v) => +v.toFixed(1);
console.table(
  engines.map((engine, i) => ({
    engine,
    "median ms": one([...took[i]].sort((a, b) => a - b)[rounds >> 1]),
    "mean ms": one(mean(took[i])),
    rounds: took[i].map(Math.round).join(" "),
  })),
);
