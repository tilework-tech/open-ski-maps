// Compare two engines pixel by pixel.
//
//   node bench/visual-diff.mjs ../base .
//
// The clock is frozen and motion is reduced, so lifts, skiers, snow and camera
// flights land in the same place in both. Results go to .bench/visual.
//
// MOUNTAINS=a,b  DEVICE=desktop  ONLY=midday,night  LIMIT=0.05 (percent)
// TEXTURES=phone uses the texture format of phones. DPR sets the phone scale.
// ONLY=midday,backcountry compares both layers at the same camera and time.
// REUSE=1 keeps the reference shots of an earlier run.
import fs from "node:fs";
import { chromium } from "playwright";
import { PNG } from "pngjs";
import {
  isError,
  pinDate,
  pinMemory,
  hideUnsteadyText,
  phoneTextures,
} from "./probe.js";
import { built, bundle, launchOptions, serve } from "./serve.mjs";

const phone = process.env.TEXTURES === "phone";
const [
  reference,
  candidate,
  out = phone ? ".bench/visual-phone" : ".bench/visual",
] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const set = (change) => (page) =>
  page.evaluate((c) => window.map.set(c), change);
const layers = (change) => set({ layers: change });
const view = (i) => (page) =>
  page.evaluate((i) => {
    const { cameras } = window.bench.pack.mountain;
    window.map.camera(Math.min(i, cameras.length - 1));
  }, i);
const pin = (kind, key) => (page) =>
  page.evaluate(
    ([kind, key]) => {
      window.map.select(window.bench.features[kind]);
      if (key)
        window.bench
          .root()
          .querySelector(`#feature [aria-keyshortcuts="${key}"]`)
          .click();
    },
    [kind, key],
  );
const clear = (page) => page.keyboard.press("Escape");
const only = process.env.ONLY?.split(",");
const scenes = {
  // Another time first, so both engines paint the sky for this one.
  midday: [set({ time: "Night" }), set({ time: "Midday", weather: "Clear" })],
  ...(only?.includes("backcountry")
    ? { backcountry: [layers({ backcountry: true })] }
    : {}),
  golden: [set({ time: "Golden Hour", layers: { backcountry: false } })],
  alpenglowSnow: [
    set({
      time: "Alpenglow",
      weather: "Snow",
      layers: { closed: true, backcountry: true, tracks: true },
    }),
  ],
  rainNight: [set({ time: "Night", weather: "Rain" })],
  morningFog: [set({ time: "Morning", weather: "Fog" })],
  overcast: [
    set({ time: "Midday", weather: "Overcast", layers: { closed: false } }),
  ],
  nightClear: [set({ time: "Night", weather: "Clear" })],
  weatherOff: [set({ time: "Golden Hour" }), layers({ weather: false })],
  steepness: [
    set({ time: "Midday", weather: "Clear", layers: { weather: true } }),
    view(2),
    layers({ steepness: true }),
  ],
  topDown: [layers({ steepness: false }), view(3)],
  lastView: [view(4), set({ time: "Golden Hour" })],
  liftBase: [view(0), pin("lift", "B")],
  liftTop: [pin("lift", "T")],
  trailFull: [pin("trail", "F")],
  lodge: [clear, pin("lodge")],
  noTrees: [clear, view(1), layers({ trees: false })],
  noLifts: [layers({ trees: true, lifts: false })],
};
// One mountain runs everything. The rest run the scenes that depend on data.
const [main, ...others] = built(
  process.env.MOUNTAINS ?? "killington,bolton-valley,mont-tremblant",
);
const brief = [
  "midday",
  "backcountry",
  "nightClear",
  "steepness",
  "topDown",
  "liftBase",
];
const devices = {
  desktop: { viewport: { width: 1440, height: 900 } },
  mobile: {
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: Number(process.env.DPR ?? 2),
    hasTouch: true,
  },
};
const shotFile = (id, slug, scene, side) =>
  `${out}/${id}-${slug}-${scene}-${side}.png`;

const site = await serve(
  await Promise.all([bundle(reference), bundle(candidate)]),
);
const browser = await chromium.launch(launchOptions);
async function capture(side, id, slug) {
  const wanted = Object.keys(scenes).filter(
    (s) => (slug === main || brief.includes(s)) && (!only || only.includes(s)),
  );
  const file = (scene) => shotFile(id, slug, scene, side);
  if (
    side === "a" &&
    process.env.REUSE &&
    wanted.every((s) => fs.existsSync(file(s)))
  )
    return wanted;
  const context = await browser.newContext({
      ...devices[id],
      reducedMotion: "reduce",
    }),
    page = await context.newPage();
  page.setDefaultTimeout(180000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => isError(m) && errors.push(m.text()));
  await page.addInitScript(pinDate, Date.UTC(2026, 11, 27, 17));
  await page.addInitScript(pinMemory, 8);
  if (phone) await page.addInitScript(phoneTextures);
  await page.addInitScript(() => {
    performance.now = () => 1000;
    const native = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (f) => native(() => f(1000));
    window.nextFrames = (n) =>
      new Promise((done) => {
        const step = () => (n-- ? native(step) : done());
        step();
      });
  });
  await page.goto(`${site.base}${side === "a" ? 0 : 1}/?mountain=${slug}`);
  await page.waitForFunction(() => window.bench?.ready);
  await page.evaluate(hideUnsteadyText);
  for (const [name, steps] of Object.entries(scenes)) {
    // Shadows are drawn once per light or layer change, from whichever camera
    // is active. Let a frame land after each step so both engines agree.
    for (const step of steps) {
      await step(page);
      await page.evaluate(() => window.nextFrames(3));
    }
    if (!wanted.includes(name)) continue;
    if (
      name === "backcountry" &&
      !(await page.locator("#backcountry[aria-pressed=true]").count())
    )
      throw Error("Backcountry unavailable on " + slug);
    await page.evaluate(() => window.nextFrames(4));
    // A slow rasterizer presents late. Wait until two captures agree.
    let last;
    for (let tries = 0; tries < 14; tries++) {
      const shot = await page.screenshot({ animations: "disabled" });
      const same = last?.equals(shot);
      last = shot;
      if (same) break;
      await page.waitForTimeout(700);
    }
    fs.writeFileSync(file(name), last);
    if (name === wanted.at(-1)) break;
  }
  await context.close();
  if (errors.length) throw Error(`${side} ${slug}: ${errors.join("; ")}`);
  return wanted;
}

const table = [];
try {
  for (const id of Object.keys(devices)) {
    if (process.env.DEVICE && process.env.DEVICE !== id) continue;
    for (const slug of [main, ...others]) {
      await capture("a", id, slug);
      for (const scene of await capture("b", id, slug)) {
        const [p, q] = ["a", "b"].map((side) =>
          PNG.sync.read(fs.readFileSync(shotFile(id, slug, scene, side))),
        );
        const diff = new PNG({ width: p.width, height: p.height });
        let visible = 0,
          any = 0,
          sum = 0;
        for (let i = 0; i < p.data.length; i += 4) {
          const d = Math.max(
            Math.abs(p.data[i] - q.data[i]),
            Math.abs(p.data[i + 1] - q.data[i + 1]),
            Math.abs(p.data[i + 2] - q.data[i + 2]),
          );
          sum += d;
          if (d) any++;
          if (d > 16) visible++;
          diff.data.set([Math.min(255, d * 6), 0, 0, 255], i);
        }
        const n = p.data.length / 4;
        table.push({
          device: id,
          mountain: slug,
          scene,
          pixels: n,
          changed: any,
          over16: visible,
          "changed %": +((any / n) * 100).toFixed(3),
          "over 16/255 %": +((visible / n) * 100).toFixed(4),
          "mean diff": +(sum / n).toFixed(4),
        });
        fs.writeFileSync(
          shotFile(id, slug, scene, "diff"),
          PNG.sync.write(diff),
        );
      }
    }
  }
} finally {
  await browser.close();
  site.close();
}
console.table(table);
fs.writeFileSync(`${out}/summary.json`, JSON.stringify(table, null, 1));
const worst = table.reduce((a, b) =>
  b["over 16/255 %"] > a["over 16/255 %"] ? b : a,
);
console.log(
  `Worst scene: ${worst.mountain} ${worst.scene} on ${worst.device}, ${worst["over 16/255 %"]}% of pixels differ by more than 16/255.`,
);
if (worst["over 16/255 %"] > Number(process.env.LIMIT ?? 0.05))
  process.exitCode = 1;
