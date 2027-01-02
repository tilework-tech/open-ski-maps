// What it costs to shade ground, trees, buildings, water, lifts, sky and air on phones.
//
//   MESA=~/mesa SHADER_DB=~/shader-db node bench/phones.mjs [../base,.] [mountain]
//
// Mesa holds compilers for the GPUs of phones, and can run them on a computer that
// has none. They are not the compilers that phones ship with, so compare engines
// with each other. README.md says how to build them.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import { claimCard, phoneTextures, pinDate, pinMemory } from "./probe.js";
import { bundle, launchOptions, serve } from "./serve.mjs";

const [dirs = ".", mountain = "killington"] = process.argv.slice(2),
  { MESA, SHADER_DB } = process.env,
  engines = dirs.split(",");
/** The most that a pixel of the ground may cost on the Mali. Nothing may spill. */
const GROUND_CYCLES = 25;
if (!MESA || !SHADER_DB) throw new Error("Set MESA and SHADER_DB");
const build = join(MESA, "build"),
  gpus = [
    ["Adreno 630", "freedreno", "msm", { FD_MESA_DEBUG: "shaderdb", FD_GPU_ID: "630" }],
    ["Mali-G57", "panfrost", "panfrost", { PAN_MESA_DEBUG: "shaderdb", PAN_GPU_ID: "9093" }],
  ]; // prettier-ignore

/** Every pair of shaders that a map links, also after a close look. */
async function programs(browser, url) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    reducedMotion: "reduce",
  });
  await page.addInitScript(pinDate, Date.UTC(2026, 11, 27, 17));
  await page.addInitScript(pinMemory, 8);
  await page.addInitScript(phoneTextures);
  // The needles of close trees have another shader where edges are smooth.
  await page.addInitScript(claimCard);
  await page.addInitScript(() => {
    const { prototype } = WebGL2RenderingContext,
      { shaderSource, attachShader, linkProgram } = prototype,
      texts = new WeakMap(),
      shaders = new WeakMap();
    window.linked = [];
    // Match the actual linked programs, including variants shared by
    // carriers, their moving parts, and fixed hardware.
    const pairs = new WeakMap();
    window.__THREE_DEVTOOLS__ = new EventTarget();
    window.__THREE_DEVTOOLS__.addEventListener(
      "observe",
      ({ detail: renderer }) => {
        if (!renderer.isWebGLRenderer) return;
        const render = renderer.render;
        renderer.render = function (scene, ...args) {
          const result = render.call(this, scene, ...args);
          const lifts = scene.getObjectByName("Lifts");
          lifts?.traverse(({ material, name }) => {
            if (!material) return;
            const label =
              name.match(/(plates|shade)$/)?.[0] ??
              name.match(
                /^(Haul ropes|Status lines|Status ends|Passenger|Corral)/,
              )?.[0] ??
              "hardware + carriers";
            for (const { program } of renderer.properties
              .get(material)
              .programs?.values() ?? []) {
              const pair = pairs.get(program);
              if (pair) pair[2] = label;
            }
          });
          return result;
        };
      },
    );
    prototype.shaderSource = function (shader, text) {
      texts.set(shader, text);
      return shaderSource.call(this, shader, text);
    };
    prototype.attachShader = function (program, shader) {
      shaders.set(program, [...(shaders.get(program) ?? []), shader]);
      return attachShader.call(this, program, shader);
    };
    prototype.linkProgram = function (program) {
      window.linked.push(shaders.get(program).map((s) => texts.get(s)));
      pairs.set(program, window.linked.at(-1));
      return linkProgram.call(this, program);
    };
  });
  await page.goto(`${url}?mountain=${mountain}`);
  await page.waitForFunction(() => window.bench?.ready);
  // Lodge models arrive late, and link their program only while they are in view.
  if (await page.evaluate(() => !!window.bench.pack.lodgeUrl))
    await page.waitForFunction(() =>
      window.linked.some(([v]) => v.includes("trimColor=color.a")),
    );
  await page.evaluate(() => window.map.select(window.bench.features.trail));
  await page.waitForTimeout(6000);
  await page.evaluate(() => {
    const view = window.bench.pack.mountain.cameras[0];
    Object.assign(view, {
      target: window.bench.pack.lifts[0]?.path[0] ?? view.target,
      eye: [60, 52, -70],
      narrow: { scale: 1 },
      elevation_m: undefined,
    });
    window.map.camera(0);
  });
  await page.waitForTimeout(3000);
  await page.evaluate(() => window.map.set({ layers: { steepness: true } }));
  await page.waitForTimeout(1200);
  if (process.env.RIDE) {
    await page.evaluate(() =>
      window.map.set({ time: "Midday", layers: { weather: true } }),
    );
    await page.locator("#map").focus();
    await page.keyboard.press("Shift+s");
    await page.waitForFunction(() =>
      window.linked.some((pair) => pair[0].includes("SHADER_NAME Downhill")),
    );
    await page.keyboard.press("Tab");
    await page.evaluate(() => window.map.set({ time: "Night" }));
    await page.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(done)),
        ),
    );
  }
  const found = await page.evaluate(() => window.linked);
  await page.evaluate(() => {
    const { lifts } = window.bench.pack;
    const needs = [];
    if (lifts.length) needs.push("Haul ropes");
    if (lifts.some((l) => l.archetype !== "carpet" && l.surface !== "rope"))
      needs.push("hardware + carriers");
    for (const name of needs)
      if (!window.linked.some(([, , subject]) => subject === name))
        throw new Error("No shader linked for " + name);
  });
  await page.close();
  return found;
}
/** Mali splits vertex work into position and varying programs. */
function weigh([vertex, fragment], [, folder, driver, env], file) {
  const bare = (text) => text.replace(/^\s*#version.*\n/, "#version 300 es\n");
  writeFileSync(
    file,
    `[require]\nGLSL ES >= 3.00\n\n[vertex shader]\n${bare(vertex)}\n\n[fragment shader]\n${bare(fragment)}\n`,
  );
  const { stdout, stderr } = spawnSync(
    join(SHADER_DB, "run"),
    ["-j", "1", file],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        ...env,
        EGL_PLATFORM: "surfaceless",
        GBM_BACKENDS_PATH: `${build}/src/gbm/backends/dri`,
        LD_LIBRARY_PATH: ["mapi/shared-glapi", "gbm", "egl", "mapi/es2api"]
          .map((path) => `${build}/src/${path}`)
          .join(":"),
        LD_PRELOAD: `${build}/src/${folder}/drm-shim/lib${folder}_noop_drm_shim.so`,
        LIBGL_DRIVERS_PATH: `${build}/src/gallium/targets/dri`,
        MESA_LOADER_DRIVER_OVERRIDE: driver,
        MESA_SHADER_CACHE_DISABLE: "true",
      },
    },
  );
  const lines = (stdout + stderr).split("\n");
  const stages =
    driver === "msm" ? ["VERT", "FRAG"] : ["POSITION", "VARYING", "FRAGMENT"];
  return stages.map((stage) => {
    const text = lines.findLast(
      (line) =>
        line.includes(
          " " + (driver === "msm" ? "" : "MESA_SHADER_") + stage + " shader:",
        ) && line.includes(" inst"),
    );
    if (!text) throw new Error("Missing " + stage + ": " + stderr);
    const number = (name) =>
      +(new RegExp(`([\\d.]+) ${name}`).exec(text)?.[1] ?? NaN);
    const stats = { stage, instructions: number("inst") };
    if (driver === "msm")
      return {
        ...stats,
        "waves at once": number("waves"),
        "SS stalls": number("sstall"),
        "SY stalls": number("systall"),
        stores: number("stp"),
        loads: number("ldp"),
      };
    const [, spills, fills] = /(\d+):(\d+) spills:fills/.exec(text);
    return {
      ...stats,
      cycles: +number("cycles").toFixed(1),
      spills: +spills,
      fills: +fills,
    };
  });
}

const site = await serve(await Promise.all(engines.map((dir) => bundle(dir)))),
  browser = await chromium.launch(launchOptions),
  folder = mkdtempSync(tmpdir() + "/phones-"),
  rows = [];
try {
  for (const [i, engine] of engines.entries()) {
    const linked = await programs(browser, `${site.base}${i}/`);
    const trees = new Set(),
      ride = new Set();
    for (const pair of linked) {
      const [vertex, fragment, lift] = pair;
      let subject;
      if (lift) subject = lift;
      else if (
        fragment.includes("#define DEPTH_PACKING") &&
        vertex.includes("#define USE_INSTANCING")
      )
        subject = "instanced shadows";
      else if (/vec4 rocks\(/.test(fragment))
        subject = vertex.includes("drawnMap") ? "streamed" : "near";
      else if (vertex.includes("#define TREE_SHADE")) {
        subject = fragment.includes("sampler2D sprays") ? "boughs" : "trees";
        if (fragment.includes("vec3 steep=warnings")) subject += " steep";
        trees.add(subject);
      } else if (
        /gl_FragDepth=texture2?D?\(groundDepth,(at|spot)/.test(fragment)
      )
        subject = "picture";
      else if (/ivec2 end=ivec2\(portion/.test(fragment))
        subject = "glow, first";
      else if (fragment.includes("uniform vec2 reach")) subject = "glow";
      else if (fragment.includes("uniform vec3 roofSnow")) {
        subject = vertex.includes("#define GLAZED")
          ? "glass"
          : vertex.includes("#define WOODWORK")
            ? vertex.includes("trimColor=color.a")
              ? "lodge"
              : "trim"
            : "village";
      } else if (vertex.includes("pieceMap"))
        subject = fragment.includes("flowTime") ? "ripples" : "water";
      else if (vertex.includes("attribute vec4 shaft")) subject = "scattering";
      else if (fragment.includes("mirrorDepth")) subject = "reflection";
      else if (vertex.includes("SHADER_NAME Downhill")) {
        subject = /SHADER_NAME (Downhill\w+)/.exec(vertex)[1];
        ride.add(subject);
      } else if (vertex.includes("attribute vec4 lay;")) subject = "ramps";
      else if (fragment.includes("float wisps(")) subject = "sky";
      else continue;
      for (const gpu of gpus) {
        const stats = weigh(pair, gpu, join(folder, "map.shader_test"));
        for (const cost of stats)
          if (
            !["near", "streamed"].includes(subject) ||
            cost.stage.startsWith("FRAG")
          )
            rows.push({ engine, subject, gpu: gpu[0], ...cost });
      }
    }
    if (process.env.RIDE && !ride.has("DownhillMeshStandardMaterial")) {
      for (const name of [
        "Shell",
        "Steel",
        "Visor",
        "Roost",
        "Tracks",
        "Shadow",
        "Pool",
        "Beam",
      ]) {
        if (!ride.has("Downhill" + name))
          throw new Error("Missing ride shader: " + name);
      }
    }
    if (!trees.has("trees"))
      throw new Error("No tree shaders linked for " + engine);
    if (
      existsSync(join(engine, "engine/astra/sprays.webp")) &&
      !trees.has("boughs")
    )
      throw new Error("No close tree shader linked for " + engine);
  }
} finally {
  await browser.close();
  site.close();
  rmSync(folder, { recursive: true });
}
console.table(rows);
const over = rows.filter(
  ({ subject, cycles = 0, spills = 0, fills = 0, stores = 0, loads = 0 }) =>
    spills + fills + stores + loads > 0 ||
    (/near|streamed/.test(subject) && cycles > GROUND_CYCLES),
);
if (over.length) {
  console.error(
    "Over the budget: " + over.map((r) => `${r.subject}, ${r.gpu}`).join("; "),
  );
  process.exitCode = 1;
}
