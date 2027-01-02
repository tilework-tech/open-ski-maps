import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createServer } from "vite";
import { after, before } from "./hooks.mjs";
import { launchOptions } from "../../bench/serve.mjs";

let server, browser;
before(async () => {
  server = await createServer({
    root: new URL("../..", import.meta.url).pathname,
    configFile: false,
    logLevel: "error",
    server: { host: "127.0.0.1", port: 0, hmr: false, watch: null },
    optimizeDeps: { entries: ["test/browser/page.html"] },
  });
  await server.listen();
  browser = await chromium.launch(launchOptions);
});
after(async () => {
  await browser?.close();
  await server?.close();
});

async function pageFor(t) {
  const page = await browser.newPage({
    viewport: { width: 640, height: 480 },
    reducedMotion: "reduce",
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  await page.goto(server.resolvedUrls.local[0] + "test/browser/page.html");
  await page.waitForFunction(() => window.THREE);
  return page;
}

test("a resting run needs only Trails, leaving reported closures hidden", async (t) => {
  const page = await pageFor(t);
  const result = await page.evaluate(async () => {
    const map = mountSkiMap(host, resort(), { renderer: "2d" });
    const pack = await map.ready;
    map.set({
      previous: true,
      minutes: 180,
      layers: { trails: false, closed: false },
    });
    const root = host.firstElementChild.shadowRoot;
    const action = () =>
      [...root.querySelectorAll("button")].find((b) =>
        /^Show (trails|closed runs|this run)$/.test(b.textContent),
      );
    map.select("t1");
    const resting = pack.ops.resting(pack.find("t1"), true);
    const label = action()?.textContent;
    action()?.click();
    const revealed = !action();
    map.select("t3");
    const closed = action()?.textContent;
    map.destroy();
    return { resting, label, revealed, closed };
  });
  assert.deepEqual(result, {
    resting: true,
    label: "Show trails",
    revealed: true,
    closed: "Show closed runs",
  });
});

for (const [name, eye, x, y] of [
  ["a clipped rail", null, 319, 77],
  ["a beam missing the pixel center", [-20.17, 17.38, 27.089851], 90, 96],
  ["a beam missing neighboring samples", [-20.94, 10.765, 27.089851], 99, 96],
]) {
  test("woodwork stays finite before bloom on " + name, async (t) => {
    const page = await pageFor(t);
    const results = await page.evaluate(
      async ([eye, x, y]) => {
        const samples = eye ? 4 : 0;
        const { structures } = await import("/engine/structures.js"),
          { loadPack } = await import("/engine/pack.js"),
          T = THREE;
        const pack = samples
          ? {
              roads: [],
              places: [],
              lodges: [{ x: 0, z: 0 }],
              buildings: [
                {
                  path: [
                    [-20, -9.03],
                    [-20, 9.03],
                    [20, 9.03],
                    [20, -9.03],
                  ],
                  height_m: 18,
                },
              ],
              height: () => 0,
            }
          : await loadPack("/mountains/killington/pack/");
        const scene = new T.Scene(),
          sun = new T.DirectionalLight(0xffffff, 3);
        sun.position.set(120, 500, 200);
        scene.add(sun, new T.AmbientLight(0xffffff, 0.4));
        const update = structures(scene, pack);
        scene.traverse((o) => {
          if (o.isMesh) o.visible = !!o.material.defines?.WOODWORK;
        });
        const [w, h] = samples ? [193, 193] : [320, 192];
        const camera = new T.PerspectiveCamera(
          samples ? 50 : 42,
          w / h,
          samples ? 0.1 : 1,
          samples ? 30000 : 40000,
        );
        if (samples) {
          // The eye looks along a beam. An edge covers samples but misses the pixel center.
          camera.position.set(...eye);
        } else {
          // A subpixel rail crosses the right clip plane at the edge of the last column.
          camera.position.set(
            -1302.5582039472092,
            422.3057877677717,
            -1030.0535342369114,
          );
          camera.lookAt(
            1115.8924503833891,
            228.55117567349,
            -2183.861373979044,
          );
        }
        const renderer = new T.WebGLRenderer(),
          target = new T.WebGLRenderTarget(w, h, {
            type: T.FloatType,
            samples,
          }),
          pixels = new Float32Array(w * h * 4);
        return [0, 1, 2, 3].map((style) => {
          update({ style, layers: { places: true } });
          renderer.setRenderTarget(target);
          renderer.render(scene, camera);
          renderer.setRenderTarget(null);
          renderer.readRenderTargetPixels(target, 0, 0, w, h, pixels);
          return {
            covered: pixels[(y * w + x) * 4] > 0,

            finite: pixels.every(Number.isFinite),
          };
        });
      },
      [eye, x, y],
    );
    for (const [style, { covered, finite }] of results.entries()) {
      assert.ok(finite, "nonfinite trim at style " + style);
      assert.ok(covered, "trim pixel still lit");
    }
  });
}

async function sampleTurns(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("HeapProfiler.enable");
  const frames = 128;
  await cdp.send("HeapProfiler.startSampling", {
    samplingInterval: 1024,
    includeObjectsCollectedByMajorGC: true,
    includeObjectsCollectedByMinorGC: true,
  });
  const result = await page.evaluate((n) => {
    // A retained allocation checks that sampling is active.
    window.control = new Array(4096).fill(1);
    return turn(n);
  }, frames);
  const { profile } = await cdp.send("HeapProfiler.stopSampling");
  await cdp.detach();
  // Include objects collected during the turn and work done by Three.
  function bytes(node) {
    let total = node.selfSize;
    for (const child of node.children) total += bytes(child);
    return total;
  }
  const perFrame = bytes(profile.head) / frames;
  assert.ok(perFrame > 0, "allocation sampler is active");
  return { result, perFrame, frames };
}

test("warm turns and moving passengers stay within a small allocation budget", async (t) => {
  const page = await pageFor(t);
  await page.evaluate(async () => {
    const { createLifts } = await import("/engine/lifts.js"),
      T = THREE;
    const features = Array.from({ length: 12 }, (_, i) => ({
      type: "lift",
      id: String(i),
      name: "Line " + i,
      archetype: i % 2 ? "gondola" : "quad",
      seats: 4,
      path: [
        [0, i * 150],
        [500, i * 150],
        [1600, i * 150],
      ],
    }));
    const lifts = createLifts(new T.Scene(), features, (x) => 0.2 * x);
    while (lifts.prepare()) {}
    const camera = new T.PerspectiveCamera();
    let time = 0;
    window.start = (night) =>
      lifts.update({ night, reported: () => true, closed: () => night });
    window.turn = (n) => {
      let frames = 0;
      for (let i = 0; i < n; i++) {
        camera.position.set(60 + 30 * Math.sin(i * 0.1), 70, 60);
        if (lifts.tick((time += 16), camera)) frames++;
      }
      let passengers = 0;
      lifts.group.traverseVisible((m) => {
        if (m.name.startsWith("Passenger torso")) passengers += m.count;
      });
      return { frames, passengers };
    };
  });
  for (const night of [false, true]) {
    await page.evaluate((night) => {
      start(night);
      turn(512);
    }, night);
    const { result, perFrame, frames } = await sampleTurns(page);
    assert.equal(result.frames, frames);
    assert.equal(result.passengers > 0, !night);
    // Allow for numeric boxing in the camera and ramp math and sampling noise.
    assert.ok(
      perFrame < 32 * 1024,
      (night ? "night" : "day") +
        " allocated " +
        Math.round(perFrame) +
        " bytes/frame",
    );
  }
});
test("a moving line uploads positions without resending unchanged paint", async (t) => {
  const page = await pageFor(t);
  const bytes = await page.evaluate(async () => {
    const { createLifts } = await import("/engine/lifts.js"),
      T = THREE;
    const scene = new T.Scene(),
      lifts = createLifts(
        scene,
        [
          {
            type: "lift",
            id: "a",
            name: "Line",
            archetype: "quad",
            seats: 4,
            path: [
              [0, 0],
              [450, 0],
              [900, 0],
            ],
          },
        ],
        () => 0,
      );
    const camera = new T.PerspectiveCamera(45, 1, 1, 8000);
    camera.position.set(450, 500, 3000);
    camera.lookAt(450, 0, 0);
    const renderer = new T.WebGLRenderer();
    renderer.setSize(64, 64);
    const gl = renderer.getContext(),
      send = gl.bufferSubData;
    const paint = new Set();
    scene.traverse((m) => {
      if (m.instanceColor) paint.add(m.instanceColor.array);
    });
    let bytes = 0,
      colors = 0;
    gl.bufferSubData = function (target, offset, data, start, count) {
      bytes += (count ?? data.length) * data.BYTES_PER_ELEMENT;
      if (paint.has(data)) colors++;
      return send.apply(this, arguments);
    };
    lifts.tick(0, camera);
    renderer.render(scene, camera);
    bytes = 0;
    lifts.tick(16, camera);
    renderer.render(scene, camera);
    let matrices = 0;
    scene.traverseVisible((m) => {
      if (m.isInstancedMesh) matrices += m.count * 64;
    });
    const moving = bytes,
      repainted = colors;
    lifts.update({ closed: () => true });
    lifts.tick(32, camera);
    renderer.render(scene, camera);
    bytes = 0;
    camera.position.x++;
    lifts.tick(48, camera);
    renderer.render(scene, camera);
    const stopped = bytes;
    colors = 0;
    lifts.update({ closed: () => true, highlight: lifts.paths[0].lift });
    lifts.tick(48, camera);
    renderer.render(scene, camera);
    return { moving, matrices, stopped, repainted, selected: colors };
  });
  assert.ok(
    bytes.moving > 0 && bytes.moving <= bytes.matrices,
    JSON.stringify(bytes),
  );
  assert.equal(bytes.stopped, 0);
  assert.equal(bytes.repainted, 0);
  assert.ok(bytes.selected > 0, "selection repaints stopped carriers");
});

test("recutting trails near the eye stays within the turn budget", async (t) => {
  const page = await pageFor(t);
  await page.evaluate(async () => {
    const { loadPack } = await import("/engine/pack.js"),
      { layLines } = await import("/engine/linework.js"),
      { snowLines } = await import("/engine/snowlines.js");
    const pack = await loadPack("/mountains/killington/pack/");
    const eye = new THREE.Vector3(),
      canvas = { width: 800, height: 500 };
    const lines = snowLines(pack, layLines(pack), {
      uniforms: { disc: { value: new THREE.Vector3(0, 0, 1024) } },
    });
    lines.update({
      ops: pack.ops,
      previous: false,
      style: 1,
      offered: true,
      shows: () => true,
      layers: { trails: true, closed: true },
    });
    window.turn = (n) => {
      let min = Infinity,
        max = 0,
        first,
        last;
      for (let i = 0; i < n; i++) {
        const angle = ((i % 60) * Math.PI) / 30;
        lines.look(
          eye.set(
            600 * Math.cos(angle),
            pack.height(0, 0) + 100,
            600 * Math.sin(angle),
          ),
          canvas,
          1,
          0,
        );
        let count = 0;
        for (const m of lines.scene.children)
          if (m.visible && m.geometry.isInstancedBufferGeometry)
            count += m.geometry.instanceCount;
        if (!i) first = count;
        if (i % 60 === 0) last = count;
        min = Math.min(min, count);
        max = Math.max(max, count);
      }
      return { min, max, first, last };
    };
    turn(64);
  });
  const { result, perFrame } = await sampleTurns(page);
  assert.ok(
    result.max > result.min && result.min > 0,
    "nearby lines follow the terrain as the camera turns",
  );
  assert.equal(
    result.last,
    result.first,
    "returning to the same eye restores the cuts",
  );
  assert.ok(perFrame < 32 * 1024, Math.round(perFrame) + " bytes/frame");
});
