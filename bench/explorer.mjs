// Compare two production builds with the same catalog and relief tiles.
// node bench/explorer.mjs ../old/dist dist
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { preview } from "vite";
import { isError } from "./probe.js";
import { launchOptions } from "./serve.mjs";
import { percentile } from "./report.mjs";

const browser = await chromium.launch(launchOptions);
const servers = [],
  results = [];
try {
  for (const dir of process.argv.slice(2, 4))
    servers.push(
      await preview({
        configFile: false,
        logLevel: "error",
        build: { outDir: resolve(dir) },
        preview: { host: "127.0.0.1", port: 0 },
      }),
    );
  for (const mobile of [false, true]) {
    let reference;
    for (const side of [0, 1, 1, 0, 0, 1]) {
      const page = await browser.newPage({
        viewport: mobile
          ? { width: 390, height: 844 }
          : { width: 1440, height: 900 },
        deviceScaleFactor: mobile ? 3 : 1,
        hasTouch: mobile,
      });
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => isError(m) && errors.push(m.text()));
      const cdp = await page.context().newCDPSession(page);
      if (mobile) await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      // Mark the first frame with pins, independently of tile downloads.
      await page.addInitScript(() => {
        function check() {
          if (document.querySelector("#pins button"))
            window.pinsAt = performance.now();
          else requestAnimationFrame(check);
        }
        requestAnimationFrame(check);
      });
      await page.goto(servers[side].resolvedUrls.local[0] + "explore");
      await page.waitForSelector('#relief[data-loading="false"]');
      const { pinsAt, views, durations, intervals } = await page.evaluate(
        async () => {
          await document.fonts.ready;
          const atlas = document.querySelector("#atlas");
          const { x, y, width, height } = atlas.getBoundingClientRect();
          const durations = [],
            intervals = [],
            views = [];
          let last;
          for (let i = 0; i < 48; i++) {
            const t = await new Promise(requestAnimationFrame);
            if (last) intervals.push(t - last);
            last = t;
            const wheel = new WheelEvent("wheel", {
              clientX: x + width / 2,
              clientY: y + height / 2,
              deltaY: i < 24 ? -14 : 14,
              cancelable: true,
            });
            const start = performance.now();
            atlas.dispatchEvent(wheel);
            durations.push(performance.now() - start);
            views.push(
              Array.from(document.querySelectorAll("#pins button"), (pin) => [
                pin.getAttribute("aria-label"),
                pin.style.left,
                pin.style.top,
              ]),
            );
          }
          return { pinsAt: window.pinsAt, views, durations, intervals };
        },
      );
      assert.ok(
        pinsAt > 0 &&
          views[0].length &&
          JSON.stringify(views[0]) !== JSON.stringify(views[12]),
      );
      reference ??= views;
      assert.deepEqual(views, reference);
      assert.deepEqual(errors, []);
      const round = (n) => +n.toFixed(2);
      results.push({
        device: mobile ? "mobile" : "desktop",
        side: side ? "after" : "before",
        firstPinsMs: round(pinsAt),
        zoomScriptMeanMs: round(
          durations.reduce((a, b) => a + b, 0) / durations.length,
        ),
        intervalP50Ms: round(percentile(intervals, 50)),
      });
      await page.close();
    }
  }
  console.log(JSON.stringify(results, null, 2));
} finally {
  await browser.close();
  for (const server of servers) await server.close();
}
