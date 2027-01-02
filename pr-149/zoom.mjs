import { chromium } from "playwright";
import { bundle, serve, launchOptions } from "../bench/serve.mjs";
import { pinMemory, pinDate, isError } from "../bench/probe.js";
import assert from "node:assert/strict";
const site = await serve([await bundle(".")]),
  b = await chromium.launch(launchOptions);
try {
  for (const [slug, target, eye] of [
    ["killington", [512, -781], [-80, 50, 65]],
    ["snowbird", [-411, -1528], [80, 60, 95]],
    ["whistler-blackcomb", [-1573, -3902], [72, 43, 40]],
  ]) {
    const p = await b.newPage({
      reducedMotion: "reduce",
      viewport: { width: 360, height: 300 },
    });
    p.setDefaultTimeout(90000);
    p.on("pageerror", (e) => console.log("ERR", e.message));
    p.on("console", (e) => {
      if (e.type() == "log") console.log(e.text());
      if (isError(e)) console.log("ERR", e.text().slice(0, 800));
    });
    await p.addInitScript(pinDate, Date.UTC(2026, 11, 27, 17));
    await p.addInitScript(pinMemory, 8);
    await p.addInitScript(() => {
      window.__THREE_DEVTOOLS__ = new EventTarget();
      __THREE_DEVTOOLS__.addEventListener("observe", (e) => {
        if (e.detail.isWebGLRenderer) window.renderer = e.detail;
      });
      window.linked = [];
      const gl = WebGL2RenderingContext.prototype,
        source = gl.shaderSource;
      gl.shaderSource = function (s, t) {
        if (t.includes("trimColor=color.a")) linked.push(t);
        return source.call(this, s, t);
      };
    });
    await p.route("**/pack/detail/**", (route) =>
      route.fulfill({ status: 200, contentType: "text/html", body: "" }),
    );
    await p.goto(site.base + "0/?mountain=" + slug);
    await p.waitForFunction(() => window.bench?.ready && window.renderer);
    if (slug != "whistler-blackcomb")
      await p.waitForFunction(() => linked.length > 0);
    await p.evaluate(
      ({ target, eye }) => {
        map.set({
          time: "Midday",
          weather: "Clear",
          layers: { trails: false, lifts: false, places: true },
        });
        Object.assign(bench.pack.mountain.cameras[0], {
          target,
          eye,
          elevation_m: undefined,
          narrow: { scale: 1 },
        });
        map.camera(0);
      },
      { target, eye },
    );
    await p.waitForTimeout(4500);
    const r = await p.evaluate(
      async ({ target, eye }) => {
        const r = window.renderer,
          render = r.render,
          draw = r.renderBufferDirect,
          gl = r.getContext();
        let held,
          checksum,
          fixed,
          distance,
          frame = 0,
          pops = 0,
          buildingDraws = 0,
          maxDelta = 0;
        r.renderBufferDirect = function (c, s, g, m, ...args) {
          if (
            !m.isMeshLambertMaterial ||
            !m.onBeforeCompile.toString().includes("roofSnow")
          )
            return;
          buildingDraws++;
          return draw.call(this, c, s, g, m, ...args);
        };
        r.render = function (s, c, ...args) {
          if (!c.isPerspectiveCamera) return;
          const before = buildingDraws;
          const original = r.getRenderTarget();
          if (!original) return;
          if (!fixed) {
            fixed = original.clone();
            fixed.setSize(360, 300);
            fixed.samples = 0;
          }
          r.setRenderTarget(fixed);
          r.clear();
          render.call(this, s, held ?? c, ...args);
          if (before == buildingDraws) {
            r.setRenderTarget(original);
            return;
          }
          if (!held) {
            held = c.clone();
            held.updateMatrixWorld(true);
          }
          const w = r.getRenderTarget()?.width ?? gl.drawingBufferWidth,
            h = r.getRenderTarget()?.height ?? gl.drawingBufferHeight,
            data = new Float32Array(w * h * 4);
          gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, data);
          if (gl.getError()) throw Error("readPixels failed");
          if (checksum) {
            let delta = 0;
            for (let i = 0; i < data.length; i++)
              if (Math.abs(data[i] - checksum[i]) > 0.002) delta++;
            if (delta) {
              pops++;
              if (pops < 9)
                console.log(
                  JSON.stringify({
                    delta,
                    frame,
                    distance,
                    w,
                    h,
                    source: original.width,
                    draws: buildingDraws - before,
                  }),
                );
            }
            maxDelta = Math.max(maxDelta, delta);
          }
          checksum = data;
          frame++;
          r.setRenderTarget(original);
        };
        const steps = async (d) => {
          distance = d;
          const start = frame;
          Object.assign(bench.pack.mountain.cameras[0], {
            target,
            eye: eye.map((n) => (n * d) / Math.hypot(...eye)),
          });
          map.camera(0);
          for (let n = 0; n < 20 && start === frame; n++)
            await new Promise(requestAnimationFrame);
          if (frame === start) throw new Error("No building render at " + d);
        };
        await steps(135);
        for (let d = 4700; d >= 70; d *= 0.98) await steps(d);
        return {
          frame,
          pops,
          maxDelta,
          buildingDraws,
          levels: new Set(checksum).size,
          glError: gl.getError(),
        };
      },
      { target, eye },
    );
    console.log(slug, r);
    assert.ok(r.levels > 30 && r.frame >= 209 && r.glError === 0);
    assert.equal(r.pops, 0);
    await p.close();
  }
} finally {
  await b.close();
  site.close();
}
