// How much does the level of detail alone change the picture while zooming?
//
//   node bench/lod-sweep.mjs ../base .
//
// Each step moves the eye 2% closer, but keeps drawing through the camera of
// the step before. Whatever changes on the screen then comes from a change of
// detail and not from the zoom. A model that swaps shows as a spike, and one
// that fades spreads over many steps. Results go to .bench/lod.
//
// MOUNTAINS=a,b  DEVICE=desktop  SUBJECT=trees,lift  FROM=4700  TO=150
// SPOT=-850,560 looks at this place instead, with its streamed ground, which
// changes with the distance too.
// SHOTS=4000,2000 saves the pictures of the steps across these distances.
import fs from "node:fs";
import { chromium } from "playwright";
import { PNG } from "pngjs";
import { lodRig } from "./lod-rig.js";
import { isError, pinDate, pinMemory } from "./probe.js";
import { built, bundle, launchOptions, serve } from "./serve.mjs";

const engines = process.argv.slice(2),
  out = process.env.OUT ?? ".bench/lod";
fs.mkdirSync(out, { recursive: true });
const from = Number(process.env.FROM ?? 4700),
  to = Number(process.env.TO ?? 150),
  step = 0.98,
  shots = (process.env.SHOTS ?? "").split(",").filter(Boolean).map(Number);
const spot = process.env.SPOT?.split(",").map(Number);
const ranges = [];
for (let d = from; d > to; d *= step) ranges.push(d);
const devices = {
  desktop: { viewport: { width: 1440, height: 900 } },
  mobile: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 },
};
const list = (name, all) =>
  process.env[name]?.split(",").filter((v) => all.includes(v)) ?? all;

const site = await serve(
    await Promise.all(engines.map((dir) => bundle(dir, { minify: false }))),
  ),
  browser = await chromium.launch(launchOptions),
  results = [];
async function run(engine, id, slug, subject) {
  const context = await browser.newContext({
      ...devices[id],
      reducedMotion: "reduce",
    }),
    page = await context.newPage(),
    errors = [];
  page.setDefaultTimeout(300000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => isError(m) && errors.push(m.text()));
  await page.addInitScript(pinDate, Date.UTC(2026, 11, 27, 17));
  await page.addInitScript(pinMemory, 8);
  await page.addInitScript(() => {
    // three.js announces its renderer here.
    window.renderers = [];
    window.__THREE_DEVTOOLS__ = new EventTarget();
    window.__THREE_DEVTOOLS__.addEventListener("observe", (e) => {
      if (e.detail.isWebGLRenderer)
        window.renderers.push(new WeakRef(e.detail));
    });
    performance.now = () => 1000;
    const native = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (f) => native(() => f(1000));
    window.nextFrames = (n) =>
      new Promise((done) => {
        const next = () => (n-- ? native(next) : done());
        next();
      });
  });
  // Streamed ground changes the picture too. Without it, only models do.
  if (!spot)
    await page.route("**/pack/detail/**", (route) =>
      route.fulfill({ contentType: "text/html", body: "" }),
    );
  await page.goto(`${site.base}${engine}/?mountain=${slug}`);
  await page.waitForFunction(() => window.bench?.ready);
  await page.evaluate(() =>
    window.map.set({
      time: "Midday",
      weather: "Clear",
      layers: { trails: false, places: true },
    }),
  );
  // Let the close-up models build in idle time.
  await page.waitForTimeout(4000);
  await page.evaluate(lodRig, spot ?? subject);
  if (spot) {
    // Have the tiles ready, so that only the distance matters.
    await page.evaluate(() => window.sweep(300, 295));
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(3000);
  }
  const series = [];
  for (const d of ranges) {
    const keep = shots.some((s) => d > s && d * step <= s);
    const { pictures, size, ...change } = await page.evaluate(
      ([d, next, keep]) => window.sweep(d, next, { keep }),
      [d, d * step, keep],
    );
    series.push({ d: Math.round(d), ...change });
    pictures?.forEach((text, i) => {
      const [width, height] = size,
        png = new PNG({ width, height }),
        data = Buffer.from(text, "base64");
      // WebGL rows start at the bottom.
      for (let y = 0; y < height; y++)
        data.copy(
          png.data,
          y * width * 4,
          (height - 1 - y) * width * 4,
          (height - y) * width * 4,
        );
      for (let k = 3; k < png.data.length; k += 4) png.data[k] = 255;
      fs.writeFileSync(
        `${out}/${id}-${slug}-${subject}-${Math.round(d)}-${engine}${"ab"[i]}.png`,
        PNG.sync.write(png),
      );
    });
  }
  await context.close();
  if (errors.length) throw Error(`${slug}: ${errors.join("; ")}`);
  return series;
}
try {
  for (const id of list("DEVICE", Object.keys(devices)))
    for (const slug of built(
      process.env.MOUNTAINS ?? "killington,whistler-blackcomb",
    ))
      for (const subject of spot
        ? ["spot"]
        : list("SUBJECT", ["trees", "lift"])) {
        const runs = [];
        for (const i of engines.keys()) {
          const series = await run(i, id, slug, subject),
            most = (key) => series.reduce((a, b) => (b[key] > a[key] ? b : a)),
            [all, middle] = [most("over"), most("middle")];
          runs.push(series);
          console.log(
            `${id} ${slug} ${subject} [${engines[i]}] worst step: ${all.over.toFixed(2)}% of the picture at ${all.d} m, ${middle.middle.toFixed(2)}% of its middle at ${middle.d} m`,
          );
        }
        results.push({ device: id, mountain: slug, subject, runs });
        fs.writeFileSync(`${out}/sweep.json`, JSON.stringify(results));
      }
} finally {
  await browser.close();
  site.close();
}
