// What it costs to shade ground, trees, buildings, water, sky and air on phones.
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
import { phoneTextures, pinDate, pinMemory } from "./probe.js";
import { bundle, launchOptions, serve } from "./serve.mjs";

const [dirs = ".", mountain = "killington"] = process.argv.slice(2),
  { MESA, SHADER_DB } = process.env,
  engines = dirs.split(",");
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
  await page.addInitScript(() => {
    const { prototype } = WebGL2RenderingContext,
      { shaderSource, attachShader, linkProgram } = prototype,
      texts = new WeakMap(),
      shaders = new WeakMap();
    window.linked = [];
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
      const [vertex, fragment] = pair;
      let subject;
      if (/vec4 rocks\(/.test(fragment))
        subject = vertex.includes("drawnMap") ? "streamed" : "near";
      else if (vertex.includes("#define TREE_SHADE")) {
        subject = fragment.includes("sampler2D sprays") ? "boughs" : "trees";
        if (fragment.includes("vec3 steep=warnings")) subject += " steep";
        trees.add(subject);
      } else if (fragment.includes("uniform vec3 roofSnow")) {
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
for (const row of rows) {
  if (!row.subject.startsWith("Downhill")) continue;
  if ((row.spills ?? row.stores) !== 0 || (row.fills ?? row.loads) !== 0)
    throw Error("Register traffic in " + row.subject);
}
