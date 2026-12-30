// Open six maps in one tab. Compare GPU allocations before and after the
// first light that needs bloom, then check teardown even with bloom resident.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { bundle, launchOptions, serve } from "../serve.mjs";
import { installProbe, isError, pinMemory, pinDate } from "../probe.js";

const browser = await chromium.launch(launchOptions);
const site = await serve([await bundle(process.argv[2] ?? ".")]);
try {
  for (const mobile of [false, true]) {
    const page = await browser.newPage({
      viewport: mobile
        ? { width: 390, height: 844 }
        : { width: 1440, height: 900 },
      deviceScaleFactor: mobile ? 3 : 1,
      hasTouch: mobile,
      reducedMotion: "reduce",
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => isError(m) && errors.push(m.text()));
    await page.addInitScript(installProbe);
    await page.addInitScript(pinMemory, 8);
    await page.addInitScript(pinDate, Date.UTC(2026, 11, 27, 19));
    await page.addInitScript(() => {
      window.__THREE_DEVTOOLS__ = new EventTarget();
      window.__THREE_DEVTOOLS__.addEventListener("observe", ({ detail }) => {
        if (detail.isWebGLRenderer) window.latest = new WeakRef(detail);
      });
    });
    if (mobile) {
      const session = await page.context().newCDPSession(page);
      await session.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    }
    await page.goto(site.base + "0/");
    for (const backcountry of [false, true])
      for (const slug of ["killington", "vail", "whistler-blackcomb"]) {
        const result = await page.evaluate(
          async ({ slug, backcountry }) => {
            await window.bench.open(slug, { layers: { backcountry } });
            const { gl, native, memory } = window.__probe;
            const renderer = window.latest.deref();
            const sample = async (time) => {
              window.map.set({ time, weather: "Clear" });
              for (let i = 0; i < 3; i++) await new Promise(native);
              gl.readPixels(
                0,
                0,
                1,
                1,
                gl.RGBA,
                gl.UNSIGNED_BYTE,
                new Uint8Array(4),
              );
              return memory().textureBytes;
            };
            const day = await sample("Midday"),
              evening = await sample("Alpenglow");
            const open = { ...renderer.info.memory };
            const mode = window.bench
              .root()
              .querySelector("#backcountry")
              .getAttribute("aria-pressed");
            window.bench.close();
            return {
              mode,
              open,
              bloomBytes: evening - day,
              closed: { ...renderer.info.memory },
              lost: gl.isContextLost(),
              buffers: memory().buffers,
            };
          },
          { slug, backcountry },
        );
        console.log(JSON.stringify({ mobile, slug, backcountry, ...result }));
        assert.equal(result.mode, String(backcountry));
        assert.ok(
          result.open.geometries && result.open.textures && result.lost,
        );
        assert.equal(
          result.buffers + result.closed.geometries + result.closed.textures,
          0,
        );
        await page.waitForTimeout(400);
        assert.deepEqual(errors, []);
      }
    await page.close();
  }
} finally {
  site.close();
  await browser.close();
}
