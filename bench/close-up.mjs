// Pictures of the ground from close by, one folder per engine.
//
//   node bench/close-up.mjs ../base .
//
// ONLY=peak,floor  DEVICE=desktop,mobile  TIMES=Midday,Night,10:15
// A time of the clock is one of the previous day.
// TEXTURES=bc7,eac,plain chooses how the device holds the ground mask.
// WEATHER=Clear,Fog,Snow,off chooses the weather, and off hides that layer.
// SNOW=usual,8,130 reports a depth in inches, and usual none. RUNS=1 shows runs.
// OUT=.bench/close-up. SCENES=file.json replaces the list below.
import fs from "node:fs";
import { chromium } from "playwright";
import {
  isError,
  phoneTextures,
  pinDate,
  pinMemory,
  plainTextures,
} from "./probe.js";
import { bundle, launchOptions, serve } from "./serve.mjs";

// Where to look, in map meters, and where from.
const scenes = process.env.SCENES
  ? JSON.parse(fs.readFileSync(process.env.SCENES, "utf8"))
  : {
      peak: ["killington", [-850, 560], [170, 130, -190]],
      slope: ["killington", [-420, -20], [150, 120, -230]],
      floor: ["killington", [-240, 520], [60, 52, -70]],
      approach: ["killington", [-850, 560], [560, 420, -640]],
      corduroy: ["killington", [-361, -1200], [110, 90, -120]],
      overview: ["killington"],
      cliffs: ["snowbird", [-340, 1240], [-150, 140, -280]],
      cirque: ["snowbird", [-340, 1240], [-420, 330, -700]],
      alpine: ["whistler-blackcomb", [3500, -460], [-190, 150, -250]],
      glade: ["whistler-blackcomb", [-3980, -1100], [-60, 55, -75]],
    };
const engines = process.argv.slice(2),
  out = process.env.OUT ?? ".bench/close-up",
  list = (name, all) => process.env[name]?.split(",") ?? all;
const devices = {
  desktop: { viewport: { width: 1440, height: 900 } },
  mobile: {
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
  },
};
const only = { bc7: () => {}, eac: phoneTextures, plain: plainTextures };
const site = await serve(await Promise.all(engines.map((dir) => bundle(dir)))),
  browser = await chromium.launch(launchOptions);

async function visit(engine, id, kind, slug, names) {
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
  await page.addInitScript(only[kind]);
  // A clock that stands still puts lifts and skiers in the same places.
  await page.addInitScript(() => (performance.now = () => 1000));
  await page.goto(`${site.base}${engine}/?mountain=${slug}`);
  await page.waitForFunction(() => window.bench?.ready);
  for (const name of names) {
    const [, target, eye] = scenes[name];
    for (const [time, snow, weather] of list("TIMES", ["Midday"]).flatMap(
      (time) =>
        list("SNOW", ["usual"]).flatMap((snow) =>
          list("WEATHER", ["Clear"]).map((weather) => [time, snow, weather]),
        ),
    )) {
      await page.evaluate(
        ([target, eye, time, snow, weather, runs]) => {
          const depth = { baseDepth_cm: snow * 2.54 };
          map.operations(
            snow === "usual"
              ? null
              : {
                  fetchedAt: new Date().toISOString(),
                  source: "Bench",
                  today: {
                    lifts: {},
                    closedTrails: [],
                    unreportedTrails: [],
                    snow: depth,
                  },
                },
          );
          const view = bench.pack.mountain.cameras[0];
          window.opening ??= { ...view };
          Object.assign(
            view,
            target
              ? {
                  target,
                  eye,
                  elevation_m: undefined,
                  narrow: { scale: 1 },
                }
              : window.opening,
          );
          map.camera(0);
          const [, hour, minute] = /^(\d+):(\d+)$/.exec(time) ?? [];
          map.set({
            ...(hour
              ? { previous: true, minutes: 60 * hour + +minute, time: "Live" }
              : { previous: false, time }),
            weather: weather === "off" ? "Clear" : weather,
            layers: { trails: runs || !target, weather: weather !== "off" },
          });
        },
        [target, eye, time, snow, weather, !!process.env.RUNS],
      );
      // Streamed ground arrives after the view does.
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(2500);
      const canvas = page.locator("#map"),
        file = `${out}/${name}-${id}-${kind}-${time.toLowerCase().replaceAll(/[ :]/g, "-")}${snow === "usual" ? "" : `-${snow}in`}${weather === "Clear" ? "" : `-${weather.toLowerCase()}`}-${engine}.png`;
      await page.evaluate(() => {
        const root = bench.root();
        if (root.querySelector("#bare")) return;
        const style = document.createElement("style");
        style.id = "bare";
        // Only the picture, without controls or labels.
        style.textContent =
          ":host *{visibility:hidden!important} #map,#snow:not([hidden]){visibility:visible!important}";
        root.append(style);
      });
      for (let last, tries = 0; tries < 12; tries++) {
        const shot = await canvas.screenshot();
        if (last?.equals(shot)) break;
        fs.writeFileSync(file, (last = shot));
        await page.waitForTimeout(600);
      }
      console.log(file);
    }
  }
  await context.close();
  if (errors.length) throw Error(`${slug}: ${errors.join("; ")}`);
}

try {
  fs.mkdirSync(out, { recursive: true });
  const names = list("ONLY", Object.keys(scenes)),
    visits = [];
  for (const id of list("DEVICE", Object.keys(devices)))
    for (const kind of list("TEXTURES", [id === "mobile" ? "eac" : "bc7"]))
      for (const slug of new Set(names.map((name) => scenes[name][0])))
        for (const engine of engines.keys())
          visits.push([
            engine,
            id,
            kind,
            slug,
            names.filter((name) => scenes[name][0] === slug),
          ]);
  const lane = async () => {
    for (let next; (next = visits.shift());) await visit(...next);
  };
  await Promise.all(Array.from({ length: +(process.env.LANES ?? 3) }, lane));
} finally {
  await browser.close();
  site.close();
}
