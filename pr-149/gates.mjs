import { chromium } from "playwright";
import { bundle, serve, launchOptions } from "../bench/serve.mjs";
import { installProbe, pinMemory, pinDate, isError } from "../bench/probe.js";
const site = await serve([await bundle(process.argv[2] || ".")]),
  b = await chromium.launch(launchOptions);
try {
  const p = await b.newPage({
    reducedMotion: "reduce",
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    hasTouch: true,
  });
  p.setDefaultTimeout(120000);
  p.on("pageerror", (e) => console.log("ERR", e.message));
  p.on("console", (e) => {
    if (isError(e)) console.log("ERR", e.text().slice(0, 3000));
  });
  await p.addInitScript(pinDate, Date.UTC(2026, 11, 27, 17));
  await p.addInitScript(pinMemory, 8);
  await p.addInitScript(installProbe);
  await p.addInitScript(() => {
    window.shadows = 0;
    window.shellDraws = 0;
    window.__THREE_DEVTOOLS__ = new EventTarget();
    __THREE_DEVTOOLS__.addEventListener("observe", (e) => {
      const r = e.detail;
      if (!r.isWebGLRenderer) return;
      const set = r.setRenderTarget,
        render = r.render,
        obj = r.renderBufferDirect;
      let lights = [];
      r.render = function (s, ...a) {
        lights = s.children.filter((o) => o.isDirectionalLight);
        return render.call(this, s, ...a);
      };
      r.setRenderTarget = function (t, ...a) {
        if (t && lights.some((o) => o.shadow.map === t)) shadows++;
        return set.call(this, t, ...a);
      };
      r.renderBufferDirect = function (c, s, g, m, ...a) {
        if (
          m.isMeshLambertMaterial &&
          m.onBeforeCompile.toString().includes("roofSnow")
        )
          shellDraws++;
        return obj.call(this, c, s, g, m, ...a);
      };
    });
  });
  await p.goto(site.base + "0/?mountain=whistler-blackcomb");
  await p.waitForFunction(() => window.bench?.ready);
  await p.evaluate(() => map.set({ time: "Midday", weather: "Clear" }));
  for (const stop of ["overview", "base", "top", "village", "trail"]) {
    await p.evaluate((stop) => {
      const pack = bench.pack,
        l = pack.lifts.find((l) => l.archetype == "quad");
      if (stop == "overview") return;
      if (stop == "trail") return map.select(bench.features.trail);
      Object.assign(pack.mountain.cameras[0], {
        target:
          stop == "village"
            ? [-1573, -3902]
            : l.path.at(stop == "top" ? -1 : 0),
        eye: [50, 50, 82],
        narrow: { scale: 1 },
        elevation_m: undefined,
      });
      map.camera(0);
    }, stop);
    await p.waitForTimeout(22000);
    const result = await p.evaluate(async () => {
      const p = __probe,
        m = p.memory(),
        d = p.draws;
      await p.watch(1200);
      return {
        bytes: m.bufferBytes,
        textures: m.textureBytes,
        idle: p.draws - d,
        shadows,
        shellDraws,
      };
    });
    console.log(stop, JSON.stringify(result));
    if (stop == "overview" || stop == "village")
      console.log(
        "orbit",
        JSON.stringify(
          await p.evaluate(async () => {
            const s = shadows,
              k = shellDraws;
            const f = await __probe.drag(16, 844 / 0.54 / 16, 30);
            return {
              draws: f.map((x) => x.draws),
              shadows: shadows - s,
              buildingDraws: shellDraws - k,
            };
          }),
        ),
      );
  }
} finally {
  await b.close();
  site.close();
}
