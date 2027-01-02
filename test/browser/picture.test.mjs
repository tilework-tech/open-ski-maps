// What happens to the picture of the ground on its way to the screen: smooth
// edges, glow, tones and the lens. Measured on pixels and WebGL calls.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { chromium } from "playwright";
import { PNG } from "pngjs";
import { after, before } from "./hooks.mjs";
import {
  claimCard,
  installProbe,
  isError,
  pinDate,
  pinMemory,
} from "../../bench/probe.js";
import { bundle, launchOptions, serve } from "../../bench/serve.mjs";
import { writePack } from "../../pipeline/lib/files.mjs";
import { resort } from "../fixtures/resort.mjs";

let browser, site;
const invented = mkdtempSync(tmpdir() + "/testberg-") + "/";
before(async () => {
  writePack(invented, resort());
  site = await serve([
    await bundle(
      process.env.ENGINE ?? new URL("../..", import.meta.url).pathname,
    ),
  ]);
  browser = await chromium.launch(launchOptions);
});
after(async () => {
  await browser?.close();
  site?.close();
  rmSync(invented, { recursive: true });
});

/**
 * Lets a test nudge the eye by parts of a pixel with `nudge`, paint over the ground
 * with `paint`, and keep what the map shows after each frame in `shown`.
 */
function darkroom() {
  window.nudge = [0, 0];
  window.shown = [];
  window.grounds = 0;
  const tools = (window.__THREE_DEVTOOLS__ ??= new EventTarget());
  tools.addEventListener("observe", ({ detail: renderer }) => {
    if (!renderer.isWebGLRenderer) return;
    const { render } = renderer,
      gl = renderer.getContext();
    renderer.render = function (scene, camera) {
      const target = this.getRenderTarget(),
        ground = target && scene.fog && camera.isPerspectiveCamera;
      if (!ground) return render.call(this, scene, camera);
      const { elements } = camera.projectionMatrix,
        was = [elements[8], elements[9]];
      elements[8] += (2 * window.nudge[0]) / target.width;
      elements[9] += (2 * window.nudge[1]) / target.height;
      render.call(this, scene, camera);
      [elements[8], elements[9]] = was;
      window.grounds++;
      if (!window.paint) return;
      gl.enable(gl.SCISSOR_TEST);
      for (const [x, y, w, h, ...color] of window.paint) {
        gl.scissor(x, y, w, h);
        gl.clearBufferfv(gl.COLOR, 0, [...color, 1]);
      }
      gl.disable(gl.SCISSOR_TEST);
    };
  });
  const native = window.requestAnimationFrame.bind(window);
  let drawn = 0,
    ticks = 0,
    last;
  window.requestAnimationFrame = (callback) =>
    native((now) => {
      // A graphics card would keep up with the screen.
      if (now !== last) ticks++;
      last = now;
      callback(ticks * 16);
      const { draws } = window.__probe ?? {};
      if (!window.developing || draws === drawn) return;
      drawn = draws;
      const canvas = window.bench.root().querySelector("#map"),
        copy = document.createElement("canvas");
      copy.width = canvas.width;
      copy.height = canvas.height;
      const ink = copy.getContext("2d");
      ink.drawImage(canvas, 0, 0);
      window.shown.push(ink.getImageData(0, 0, copy.width, copy.height).data);
    });
}

async function openMap(t, { card, time = "Midday", view } = {}) {
  const page = await browser.newPage({
      viewport: { width: 640, height: 480 },
      reducedMotion: "reduce",
    }),
    errors = [];
  page.setDefaultTimeout(120000);
  t.after(() => page.close());
  page.on("pageerror", (e) => errors.push(e.stack));
  page.on("console", (m) => isError(m) && errors.push(m.text()));
  await page.addInitScript(pinDate, Date.UTC(2026, 11, 27, 17));
  await page.addInitScript(pinMemory, 8);
  if (card) await page.addInitScript(claimCard);
  await page.addInitScript(darkroom);
  await page.addInitScript(installProbe);
  await page.route("**/mountains/testberg/pack/*", (route) =>
    route.fulfill({
      path:
        invented + new URL(route.request().url()).pathname.split("/").at(-1),
    }),
  );
  await page.goto(site.base + "0/");
  await page.waitForFunction(() => window.bench);
  await page.evaluate(() => window.bench.open("testberg"));
  await page.evaluate(
    ([time, view]) => {
      const style = document.createElement("style");
      style.textContent =
        ":host *{visibility:hidden!important} #map{visibility:visible!important}";
      window.bench.root().append(style);
      map.set({
        time,
        weather: "Clear",
        layers: { trails: false, lifts: false, places: false },
      });
      if (!view) return;
      Object.assign(window.bench.pack.mountain.cameras[0], view);
      map.camera(0);
    },
    [time, view],
  );
  const ui = {
    page,
    errors,
    /** Wait until the map draws nothing more. */
    async quiet() {
      const end = Date.now() + 120000;
      for (let last, same = 0; same < 4;) {
        assert.ok(Date.now() < end, "the map comes to rest");
        const draws = await page.evaluate(async () => {
          // A busy computer may draw nothing for a while, which is no rest.
          for (let i = 0; i < 3; i++) await new Promise(window.__probe.native);
          return window.__probe.draws;
        });
        same = draws === last ? same + 1 : 0;
        last = draws;
        await page.waitForTimeout(200);
      }
    },
    /** Draw the ground again, and resolve once it rests. */
    async again(change) {
      const before = await page.evaluate((change) => {
        Object.assign(window, change);
        window.dispatchEvent(new Event("blur"));
        return window.grounds;
      }, change);
      await page.waitForFunction((n) => window.grounds > n, before);
      await ui.quiet();
    },
    shot: async () => PNG.sync.read(await page.screenshot()),
  };
  await ui.quiet();
  return ui;
}

/** Light of one byte of a picture, from 0 to 1. */
const light = (byte) => {
  const v = byte / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const everywhere = (...color) => [0, 0, 640, 480, ...color];

test("a small light glows the same wherever it falls among the pixels", async (t) => {
  const ui = await openMap(t, { time: "Night" }),
    halos = [],
    dark = everywhere(0, 0, 0);
  await ui.again({ paint: [dark] });
  const without = (await ui.shot()).data;
  for (const [x, y] of [
    [320, 240],
    [321, 240],
    [322, 241],
    [323, 242],
    [320, 243],
  ]) {
    await ui.again({ paint: [dark, [x, y, 3, 3, 4, 1.87, 0.55]] });
    const { data, width } = await ui.shot();
    let sum = 0;
    // Around the light, but without the light itself.
    for (let v = -40; v <= 40; v++)
      for (let u = -40; u <= 40; u++) {
        if (Math.hypot(u, v) < 5) continue;
        const i = 4 * ((479 - y + v) * width + x + u);
        sum += light(data[i]) - light(without[i]);
      }
    halos.push(sum);
  }
  t.diagnostic("halos: " + halos.map((v) => v.toFixed(2)).join(", "));
  assert.ok(Math.min(...halos) > 1, "the light has a halo");
  assert.ok(
    Math.max(...halos) < 1.4 * Math.min(...halos),
    "the halo keeps its strength",
  );
  assert.deepEqual(ui.errors, []);
});

test("broken pixels do not spread at night", async (t) => {
  const ui = await openMap(t, { time: "Night" });
  await ui.again({ paint: [everywhere(0.1, 0.1, 0.1)] });
  const whole = await ui.shot();
  await ui.again({
    paint: [everywhere(0.1, 0.1, 0.1), [322, 241, 2, 2, NaN, NaN, NaN]],
  });
  const broken = await ui.shot();
  let hurt = 0;
  for (let i = 0; i < whole.data.length; i += 4)
    if (
      [0, 1, 2].some(
        (k) => Math.abs(whole.data[i + k] - broken.data[i + k]) > 3,
      )
    )
      hurt++;
  assert.ok(hurt > 0, "the map shows the broken pixels");
  // A scaled picture mixes each pixel with its neighbors.
  assert.ok(hurt <= 9, hurt + " pixels changed");
  assert.deepEqual(ui.errors, []);
});

test("snow that faces the sun keeps its shades, and the corners fall off gently", async (t) => {
  const ui = await openMap(t),
    at = ({ data, width }, x, y) => data[4 * (y * width + x) + 1],
    tones = [];
  // From shade to the brightest snow that any light makes.
  for (const level of [0.2, 0.8, 1.4, 1.7, 2]) {
    await ui.again({ paint: [everywhere(level, level, level)] });
    const shot = await ui.shot(),
      middle = at(shot, 320, 240);
    tones.push(middle);
    const corners = [
      [2, 2],
      [637, 2],
      [2, 477],
      [637, 477],
    ].map(([x, y]) => light(at(shot, x, y)) / light(middle));
    for (const share of corners)
      assert.ok(
        share > 0.8 && share < 0.98,
        `${share} of the light at ${level}`,
      );
    // A label or a trail near the middle sees no fall-off.
    const near = light(at(shot, 320 + 110, 240 + 80)) / light(middle);
    assert.ok(near > 0.975, near + " of the light near the middle");
  }
  t.diagnostic("tones: " + tones.join(", "));
  assert.ok(tones.at(-1) < 250, tones.at(-1) + " is no longer white paper");
  for (let i = 1; i < tones.length; i++)
    assert.ok(tones[i] >= tones[i - 1] + 3, "each step of light shows");
  assert.deepEqual(ui.errors, []);
});

test("glow fills a fraction of the pixels that the picture has", async (t) => {
  const ui = await openMap(t, { time: "Night" });
  // Passes over a whole target draw one quad or triangle each.
  await ui.page.evaluate(() => {
    const { prototype } = WebGL2RenderingContext,
      { blitFramebuffer, generateMipmap } = prototype;
    window.filled = 0;
    prototype.blitFramebuffer = function (...args) {
      window.filled++;
      return blitFramebuffer.apply(this, args);
    };
    prototype.generateMipmap = function (...args) {
      window.filled++;
      return generateMipmap.apply(this, args);
    };
    for (const name of ["drawArrays", "drawElements"]) {
      const draw = prototype[name];
      prototype[name] = function (...args) {
        const count = name === "drawArrays" ? args[2] : args[1];
        if (count <= 6 && this.getParameter(this.FRAMEBUFFER_BINDING)) {
          const [, , w, h] = this.getParameter(this.VIEWPORT);
          window.filled += (w * h) / (this.canvas.width * this.canvas.height);
        }
        return draw.apply(this, args);
      };
    }
  });
  const cost = async (time) => {
    await ui.page.evaluate((time) => map.set({ time }), time);
    await ui.quiet();
    // The sky is such a pass too, and both times have it.
    await ui.page.evaluate(() => (window.filled = 0));
    await ui.again({});
    return ui.page.evaluate(() => window.filled);
  };
  const day = await cost("Midday"),
    night = await cost("Night");
  t.diagnostic(`${night - day} of the picture`);
  assert.ok(night > day, "lights glow at night");
  assert.ok(night - day < 0.2, `${night - day} of the picture`);
  assert.deepEqual(ui.errors, []);
});

/** How far two pictures are apart, in decibels. More is closer. */
const likeness = (page, a, b) =>
  page.evaluate(
    ([a, b]) => {
      const [p, q] = [a, b].map((name) => window[name]);
      let sum = 0;
      for (let i = 0; i < p.length; i++)
        if (i % 4 < 3) sum += (p[i] - q[i]) ** 2;
      return -10 * Math.log10(sum / (0.75 * p.length) / 255 ** 2);
    },
    [a, b],
  );
/**
 * Show a place from close by. `first` is the picture that comes at once, `last` the
 * one that stays, and `smooth` what first pictures add up to when the eye moves
 * by parts of a pixel.
 */
async function develop(ui) {
  const spots = 9,
    part = (i, base) => {
      let share = 0;
      for (let f = 1 / base; i; i = Math.floor(i / base), f /= base)
        share += f * (i % base);
      return share - 0.5;
    };
  await ui.page.evaluate(() => (window.developing = true));
  for (let k = 1; k <= spots; k++) {
    await ui.again({ shown: [], nudge: [part(k, 2), part(k, 3)] });
    await ui.page.evaluate((spots) => {
      const [first] = window.shown;
      // Pixels add up as light, not as numbers.
      window.smooth ??= new Float32Array(first.length);
      first.forEach((v, i) => (window.smooth[i] += (v / 255) ** 2.2 / spots));
    }, spots);
  }
  await ui.page.evaluate(
    () => (window.smooth = window.smooth.map((v) => 255 * v ** (1 / 2.2))),
  );
  await ui.again({ shown: [], nudge: [0, 0] });
  return ui.page.evaluate(() => {
    window.first = window.shown[0];
    window.last = window.shown.at(-1);
    window.developing = false;
    return window.shown.length;
  });
}

test("close trees have smooth needles at once, and everything is smooth at rest", async (t) => {
  const ui = await openMap(t, {
    card: true,
    view: { target: [-260, -240], eye: [60, 52, -70], elevation_m: undefined },
  });
  const wooded = await ui.shot();
  await ui.page.evaluate(() => map.set({ layers: { trees: false } }));
  await ui.quiet();
  const bare = await ui.shot();
  let trees = 0;
  for (let i = 0; i < bare.data.length; i += 4)
    if (Math.abs(bare.data[i] - wooded.data[i]) > 24) trees++;
  assert.ok(trees > 0.15 * 640 * 480, trees + " pixels of trees");
  await ui.page.evaluate(() => map.set({ layers: { trees: true } }));
  await ui.quiet();
  await develop(ui);
  const first = await likeness(ui.page, "first", "smooth"),
    last = await likeness(ui.page, "last", "smooth");
  t.diagnostic(`${first} dB at once, and ${last} dB at rest`);
  assert.ok(first > 27, first + " dB at once");
  assert.ok(last > first + 5, last + " dB at rest");
  // Smooth is not blurred: the steps between neighbors stay.
  const { before, after } = await ui.page.evaluate(() => {
    const steps = (picture) => {
      let sum = 0;
      for (let i = 4; i < picture.length; i += 4)
        sum += Math.abs(picture[i] - picture[i - 4]);
      return sum;
    };
    return { before: steps(window.first), after: steps(window.last) };
  });
  t.diagnostic(`steps between neighbors: ${after / before}`);
  assert.ok(after > 0.8 * before, after / before + " of the contrast");
  assert.deepEqual(ui.errors, []);
});

test("skiers keep moving while the edges around them get smooth, and labels leave the ground alone", async (t) => {
  const ui = await openMap(t, { card: true });
  await ui.page.evaluate(() => {
    map.set({ layers: { trails: true } });
    map.camera(1);
  });
  await ui.quiet();
  await ui.page.emulateMedia({ reducedMotion: "no-preference" });
  const { smoothing, still } = await ui.page.evaluate(async () => {
    const probe = window.__probe,
      frames = [];
    window.dispatchEvent(new Event("blur"));
    for (let i = 0; i < 40; i++) {
      const before = [window.grounds, probe.uploaded];
      await new Promise(probe.native);
      frames.push([window.grounds - before[0], probe.uploaded - before[1]]);
    }
    // Without the picture that the event asked for.
    const smoothing = frames.filter(([grounds]) => grounds).slice(1);
    return {
      smoothing: smoothing.length,
      still: smoothing.filter(([, moved]) => !moved).length,
    };
  });
  t.diagnostic(
    `${smoothing} frames got smoother, and nobody moved in ${still}`,
  );
  assert.equal(smoothing, 8);
  assert.ok(still <= 2, `nobody moved in ${still} of them`);
  // A panel over the map changes its size.
  const drawn = await ui.page.evaluate(async () => {
    const before = window.grounds;
    window.bench.root().querySelector("output").style.width = "171px";
    for (let i = 0; i < 20; i++) await new Promise(window.__probe.native);
    return window.grounds - before;
  });
  assert.equal(drawn, 0);
  assert.deepEqual(ui.errors, []);
});
