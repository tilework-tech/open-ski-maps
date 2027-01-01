// What the shader of the ground costs on phones, without a phone.
//
//   MESA=~/mesa SHADER_DB=~/shader-db node bench/phones.mjs [../base,.] [mountain]
//
// Mesa holds compilers for the GPUs of phones, and can run them on a computer that
// has none. They are not the compilers that phones ship with, so compare engines
// with each other. README.md says how to build them.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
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
  await page.evaluate(() => window.map.select(window.bench.features.trail));
  await page.waitForTimeout(6000);
  const found = await page.evaluate(() => window.linked);
  await page.close();
  return found;
}
/** The line that a compiler prints about a fragment shader, as numbers by name. */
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
  const text = (stdout + stderr)
    .split("\n")
    .findLast((line) => /FRAG/.test(line) && / inst/.test(line));
  if (!text) throw new Error("The compiler said nothing: " + stderr);
  const number = (name) =>
    +(new RegExp(`([\\d.]+) ${name}`).exec(text)?.[1] ?? NaN);
  return driver === "msm"
    ? { instructions: number("inst"), "waves at once": number("waves") }
    : {
        instructions: number("inst"),
        cycles: +number("cycles").toFixed(1),
        "register fills": +/:(\d+) spills/.exec(text)[1],
      };
}

const site = await serve(await Promise.all(engines.map((dir) => bundle(dir)))),
  browser = await chromium.launch(launchOptions),
  folder = mkdtempSync(tmpdir() + "/phones-"),
  rows = [];
try {
  for (const [i, engine] of engines.entries()) {
    const ground = (await programs(browser, `${site.base}${i}/`)).filter(
      ([, text]) => /vec4 rocks\(/.test(text),
    );
    for (const pair of ground)
      for (const gpu of gpus)
        rows.push({
          engine,
          ground: pair[0].includes("drawnMap") ? "streamed" : "near",
          gpu: gpu[0],
          ...weigh(pair, gpu, join(folder, "ground.shader_test")),
        });
  }
} finally {
  await browser.close();
  site.close();
  rmSync(folder, { recursive: true });
}
console.table(rows);
