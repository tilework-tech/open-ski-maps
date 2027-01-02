// What one picture of the ground costs from close by, and its shaders.
//
//   node bench/still.mjs ../base,. [rounds] [mobile]
//
// Engines take turns in one browser. Every picture is drawn in full, and read
// back to wait for it. SPOTS=name,name picks some of the places below. SNOW=8
// reports that many inches of snow.
import { chromium } from "playwright";
import { phoneTextures, pinDate, pinMemory } from "./probe.js";
import { bundle, launchOptions, serve } from "./serve.mjs";

const places = {
  overview: ["killington"],
  woods: ["killington", [-240, 520], [60, 52, -70]],
  snow: ["killington", [-420, -20], [150, 120, -230]],
  corduroy: ["killington", [-361, -1200], [110, 90, -120]],
  rock: ["snowbird", [-340, 1240], [-150, 140, -280]],
  approach: ["snowbird", [-340, 1240], [-640, 560, -1200]],
};
const [dirs, rounds = 12, device] = process.argv.slice(2),
  engines = dirs.split(","),
  spots = process.env.SPOTS?.split(",") ?? Object.keys(places),
  mobile = device === "mobile",
  site = await serve(await Promise.all(engines.map((dir) => bundle(dir)))),
  browser = await chromium.launch(launchOptions),
  median = (list) => list.toSorted((a, b) => a - b)[list.length >> 1],
  rows = [];
try {
  for (const slug of new Set(spots.map((name) => places[name][0]))) {
    const pages = [];
    for (const i of engines.keys()) {
      const page = await (
        await browser.newContext({
          viewport: mobile
            ? { width: 390, height: 844 }
            : { width: 1440, height: 900 },
          deviceScaleFactor: mobile ? 2 : 1,
          reducedMotion: "reduce",
        })
      ).newPage();
      page.setDefaultTimeout(120000);
      await page.addInitScript(pinDate, Date.UTC(2026, 11, 27, 17));
      await page.addInitScript(pinMemory, 8);
      if (mobile) await page.addInitScript(phoneTextures);
      await page.addInitScript(() => {
        window.renderers = [];
        window.__THREE_DEVTOOLS__ = new EventTarget();
        window.__THREE_DEVTOOLS__.addEventListener("observe", (e) => {
          if (e.detail.isWebGLRenderer) window.renderers.push(e.detail);
        });
      });
      await page.goto(`${site.base}${i}/?mountain=${slug}`);
      await page.waitForFunction(() => window.bench?.ready);
      await page.evaluate((inches) => {
        map.set({ time: "Midday", weather: "Clear" });
        if (inches)
          map.operations({
            fetchedAt: new Date().toISOString(),
            source: "Bench",
            today: {
              lifts: {},
              closedTrails: [],
              unreportedTrails: [],
              snow: { baseDepth_cm: inches * 2.54 },
            },
          });
        const renderer = window.renderers.at(-1),
          { render } = renderer;
        renderer.render = function (scene, camera) {
          if (scene.getObjectByName("Fine ground") || scene.fog)
            if (!scene.getObjectByName("Lifts") && camera.isPerspectiveCamera)
              window.ground = [scene, camera, renderer.getRenderTarget()];
          return render.call(this, scene, camera);
        };
        window.picture = (times) => {
          const [scene, camera, target] = window.ground,
            gl = renderer.getContext(),
            took = [];
          for (let k = 0; k < times; k++) {
            const start = performance.now();
            renderer.setRenderTarget(target);
            render.call(renderer, scene, camera);
            // Waits for the picture, whatever this format reads back.
            gl.finish();
            gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, new Float32Array(4));
            took.push(performance.now() - start);
          }
          renderer.setRenderTarget(null);
          return took;
        };
      }, process.env.SNOW);
      pages.push(page);
    }
    for (const spot of spots.filter((name) => places[name][0] === slug)) {
      const took = engines.map(() => []),
        [, target, eye] = places[spot];
      for (const page of pages)
        await page.evaluate(
          ([target, eye]) => {
            const view = bench.pack.mountain.cameras[0];
            if (target)
              Object.assign(view, {
                target,
                eye,
                elevation_m: undefined,
                narrow: { scale: 1 },
              });
            map.camera(0);
          },
          [target, eye],
        );
      await pages[0].waitForTimeout(6000);
      for (let round = 0; round <= rounds; round++)
        for (const turn of engines.keys()) {
          const i = (turn + round) % engines.length;
          await pages[i].bringToFront();
          const times = await pages[i].evaluate(() => window.picture(3));
          if (round) took[i].push(...times);
        }
      rows.push({
        place: spot,
        ...Object.fromEntries(
          engines.map((name, i) => [name, +median(took[i]).toFixed(1)]),
        ),
      });
    }
    for (const page of pages) await page.close();
  }
  console.log("Median ms for one picture of the ground and forest");
  console.table(rows);

  // A fresh browser, so that no shader comes from a cache.
  const sizes = [];
  for (const [i, engine] of engines.entries()) {
    const times = [];
    let length;
    for (let round = 0; round < 3; round++) {
      const own = await chromium.launch(launchOptions),
        page = await own.newPage();
      await page.goto(`${site.base}${i}/`);
      await page.addInitScript(() => {
        window.sources = [];
        const proto = WebGL2RenderingContext.prototype,
          { shaderSource } = proto;
        proto.shaderSource = function (shader, source) {
          window.sources.push([
            source,
            this.getShaderParameter(shader, this.SHADER_TYPE),
          ]);
          return shaderSource.call(this, shader, source);
        };
      });
      await page.goto(`${site.base}${i}/?mountain=killington`);
      await page.waitForFunction(() => window.bench?.ready, null, {
        timeout: 120000,
      });
      const made = await page.evaluate(() => {
        const ground = window.sources.filter(([s]) => s.includes("coverMap")),
          // The vertex shader of each comes right before it.
          pairs = ground.map((entry) => [
            window.sources[window.sources.indexOf(entry) - 1][0],
            entry[0],
          ]),
          longest = pairs.reduce((a, b) => (b[1].length > a[1].length ? b : a)),
          gl = new OffscreenCanvas(8, 8).getContext("webgl2"),
          start = performance.now(),
          program = gl.createProgram();
        longest.forEach((source, k) => {
          const shader = gl.createShader(
            k ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER,
          );
          // Another comment makes it a shader that no cache knows.
          gl.shaderSource(shader, source + "\n//" + Math.random());
          gl.compileShader(shader);
          gl.attachShader(program, shader);
        });
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS))
          throw new Error(gl.getProgramInfoLog(program));
        return { took: performance.now() - start, length: longest[1].length };
      });
      times.push(made.took);
      length = made.length;
      await own.close();
    }
    sizes.push({
      engine,
      "ground shader, characters": length,
      "compile and link, ms": +median(times).toFixed(1),
    });
  }
  console.table(sizes);
} finally {
  await browser.close();
  site.close();
}
