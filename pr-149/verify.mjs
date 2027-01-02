import { build } from "vite";
import { chromium } from "playwright";
import { serve, launchOptions } from "../bench/serve.mjs";
import { gzipSync } from "node:zlib";
import assert from "node:assert/strict";
const { output } = await build({
  configFile: false,
  logLevel: "error",
  build: {
    write: false,
    rollupOptions: {
      input: ".bench/check.js",
      output: { entryFileNames: "check.js" },
    },
  },
});
const site = await serve([
  new Map([
    [
      "index.html",
      gzipSync(
        '<link rel="icon" href="data:,"><script type=module src="check.js"></script>',
      ),
    ],
    ...output.map((f) => [f.fileName, gzipSync(f.code ?? f.source)]),
  ]),
]);
const b = await chromium.launch(launchOptions);
let fails = 0;
try {
  const p = await b.newPage();
  p.on("console", (m) => {
    if (m.type() == "error") {
      fails++;
      console.log(m.text().slice(0, 1800));
    }
  });
  p.on("pageerror", (e) => {
    console.log(e);
    fails++;
  });
  await p.goto(site.base + "0/");
  for (const slug of ["village", "killington", "snowbird"]) {
    const r = await p.evaluate((slug) => window.check(slug), slug);
    console.log(slug, r);
    for (const [what, pass] of Object.entries({
      "roof responds more strongly at mirror angle": r.shine > 2,
      "weather off roof is bright and neutral":
        Math.min(...r.off) > 205 &&
        Math.max(...r.off) - Math.min(...r.off) < 16,
      "off ignores time of day": r.delta === 0,
      ...(slug == "village"
        ? {
            "ground contact darker than upper stone": r.contact < r.upper * 0.9,
          }
        : {}),
      "window storage fits one transform per pane": r.bytes <= r.limit,
      "window count preserved":
        r.panes === { village: 45, killington: 428, snowbird: 905 }[slug] &&
        r.day[2] > 25,
    })) {
      console.log(pass ? "PASS" : "FAIL", what);
      if (!pass) fails++;
    }
  }
} finally {
  await b.close();
  site.close();
}
assert.equal(fails, 0);
