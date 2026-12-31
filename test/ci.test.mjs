// CI splits the browser suites over several machines, and skips the heavy ones
// for changes that they cannot see. Neither may lose a test.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { matrix } from "../tools/ci-matrix.mjs";
import { plan } from "./browser/plan.mjs";

const root = new URL("..", import.meta.url).pathname,
  suites = join(root, "test/browser");

/** Copies the runner beside some small suites, and returns a way to call it. */
function runner(t, timings, files) {
  const folder = mkdtempSync(join(tmpdir(), "shards-"));
  t.after(() => rmSync(folder, { recursive: true }));
  for (const file of ["run.mjs", "plan.mjs"])
    copyFileSync(join(suites, file), join(folder, file));
  writeFileSync(join(folder, "timings.json"), JSON.stringify(timings));
  for (const [file, body] of Object.entries(files))
    writeFileSync(
      join(folder, file),
      `import test, { before } from "node:test";\n` +
        `import { appendFileSync } from "node:fs";\n` +
        `const ran = (name) => appendFileSync(process.env.RAN, name + "\\n");\n` +
        body,
    );
  return (...args) => {
    const log = join(folder, "ran.txt");
    writeFileSync(log, "");
    const env = { ...process.env, RAN: log };
    // Node refuses to run tests from inside a test unless this is gone.
    delete env.NODE_TEST_CONTEXT;
    const { status, stdout, stderr } = spawnSync(
      process.execPath,
      [join(folder, "run.mjs"), ...args],
      { env, encoding: "utf8" },
    );
    return {
      status,
      output: stdout + stderr,
      ran: readFileSync(log, "utf8").split("\n").filter(Boolean),
    };
  };
}
const passing = (file, names) =>
  names
    .map(
      (name) =>
        `test(${JSON.stringify(name)}, () => ran(${JSON.stringify(file + ": " + name)}));\n`,
    )
    .join("");

test("the shards together run every browser test once, also those without a recorded time", (t) => {
  const files = {
    "a.test.mjs": ["one (3d) × two?", "one", "both have this", "new here"],
    "b.test.mjs": ["both have this", "new there", "three", "four"],
    "new.test.mjs": ["one", "five"],
  };
  const run = runner(
    t,
    {
      e2e: 3,
      browser: {
        "a.test.mjs": {
          "one (3d) × two?": 5,
          one: 4,
          "both have this": 3,
          "renamed since": 9,
        },
        "b.test.mjs": { three: 4, four: 2 },
        "removed.test.mjs": { gone: 6 },
      },
    },
    Object.fromEntries(
      Object.entries(files).map(([file, names]) => [
        file,
        passing(file, names),
      ]),
    ),
  );
  const all = Object.entries(files).flatMap(([file, names]) =>
    names.map((name) => file + ": " + name),
  );
  for (const total of [1, 2, 3, 6]) {
    const shards = Array.from({ length: total }, (_, i) =>
      run(`--shard=${i + 1}/${total}`),
    );
    for (const { status, output } of shards) assert.equal(status, 0, output);
    assert.deepEqual(
      shards.flatMap((s) => s.ran).sort(),
      all.toSorted(),
      `${total} shards`,
    );
  }
});

test("a shard fails with its tests, its setup or a file that does not load", (t) => {
  const timings = { e2e: 0, browser: { "a.test.mjs": { good: 1, bad: 1 } } };
  for (const [body, reason] of [
    [`test("bad", () => { throw new Error("wrong color") });`, /wrong color/],
    [
      `before(() => { throw new Error("no Chrome") }); test("good", () => {});`,
      /no Chrome/,
    ],
    [`import "./missing.mjs"; test("good", () => {});`, /missing\.mjs/],
  ]) {
    const { status, output } = runner(t, timings, { "a.test.mjs": body })(
      "--shard=1/1",
    );
    assert.equal(status, 1);
    assert.match(output, reason);
  }
});

test("a shard that does not exist is refused", (t) => {
  const run = runner(
    t,
    { e2e: 0, browser: {} },
    { "a.test.mjs": passing("a", ["one"]) },
  );
  for (const shard of ["0/3", "4/3", "2", "x/y"])
    assert.notEqual(run(`--shard=${shard}`).status, 0, shard);
});

test("a smoke test that was renamed fails the run instead of vanishing", (t) => {
  const { status, output } = runner(
    t,
    { e2e: 0, browser: {} },
    {
      "engine.test.mjs": passing("engine", ["something else"]),
      "offline.test.mjs": passing("offline", ["another"]),
    },
  )("--smoke");
  assert.equal(status, 1);
  assert.match(output, /did not run/i);
});

test("six shards take about as long as each other", () => {
  const timings = JSON.parse(readFileSync(join(suites, "timings.json")));
  const files = Object.keys(timings.browser);
  const lengths = Array.from({ length: 6 }, (_, i) =>
    plan(timings, files, 6)[i].reduce(
      (sum, { file, only }) =>
        sum + only.reduce((s, name) => s + timings.browser[file][name], 0),
      i === 5 ? timings.e2e : 0,
    ),
  );
  const mean = lengths.reduce((a, b) => a + b) / 6;
  assert.ok(Math.max(...lengths) < mean * 1.05, lengths.join());
});

const jobs = (...changed) => matrix(changed);
const heavy = (...changed) => !jobs(...changed).some((j) => j.name === "smoke");

test("a pull request that only adds mountains runs the smoke and site tests alone", () => {
  assert.equal(
    heavy(
      "docs/live-feeds.md",
      "infra/live-ops-lambda/index.mjs",
      "mountains/index.json",
      "mountains/stevens-pass/pack/lifts.json",
      "pipeline/docs.md",
      "pipeline/live/ops/sources.mjs",
      "pipeline/top-250-na.json",
      "test/common-words.txt",
      "test/live-ops.test.mjs",
      "test/reviewed.test.mjs",
      "web/test/explorer.test.ts",
    ),
    false,
  );
  assert.ok(jobs("mountains/index.json").some((j) => j.e2e));
});

test("anything else runs every browser test", () => {
  assert.ok(heavy(), "no list, as on main");
  for (const file of [
    "engine/index.js",
    "engine/docs.md",
    "web/src/main.ts",
    "web/index.html",
    "web/public/live/ops/index.json",
    "package.json",
    "package-lock.json",
    "test/browser/engine.test.mjs",
    "test/fixtures/resort.mjs",
    "test/packs.mjs",
    "pipeline/lib/files.mjs",
    "infra/group-share-lambda/handler.mjs",
    ".github/workflows/ci.yml",
    "tools/ci-matrix.mjs",
    "a-new-folder/file.js",
  ])
    assert.ok(heavy("mountains/stevens-pass/config.json", file), file);
});

test("the mountains that the browser tests open run every browser test", () => {
  for (const slug of [
    "killington",
    "saskadena-six",
    "whistler-blackcomb",
    "whiteface",
  ])
    assert.ok(heavy(`mountains/${slug}/pack/lifts.json`), slug);
});

test("a full run covers all shards and the site tests once", () => {
  const all = jobs("engine/index.js"),
    shards = all.map((j) => j.args).filter(Boolean);
  assert.deepEqual(
    shards,
    shards.map((_, i) => `--shard=${i + 1}/${shards.length}`),
  );
  assert.equal(all.filter((j) => j.e2e).length, 1);
});

test("CI reads the changed files from a pipe and gets the jobs as an output", () => {
  const ask = (input) =>
    execFileSync(process.execPath, [join(root, "tools/ci-matrix.mjs")], {
      input,
      encoding: "utf8",
    });
  const answer = (...changed) => `matrix=${JSON.stringify(matrix(changed))}\n`;
  assert.equal(ask(""), answer());
  assert.equal(
    ask("docs/live-feeds.md\nmountains/index.json\n"),
    answer("docs/live-feeds.md", "mountains/index.json"),
  );
  assert.notEqual(ask(""), ask("docs/live-feeds.md\n"));
});

test("no code that the browser tests load counts as out of their sight", () => {
  const seen = new Set();
  const visit = (file) => {
    const found = ["", ".ts", ".js", ".mjs"]
      .map((end) => file + end)
      .find((f) => existsSync(f) && statSync(f).isFile());
    if (!found || seen.has(found)) return;
    seen.add(found);
    if (!/\.(m?js|ts|html)$/.test(found)) return;
    for (const [, path] of readFileSync(found, "utf8").matchAll(
      /(?:from|import|URL\(|Worker\()[\s(]*["'](\.{1,2}\/[^"']+)["']/g,
    ))
      visit(resolve(dirname(found), path));
  };
  for (const folder of ["test/browser", "e2e", "web/src", "engine"])
    for (const file of readdirSync(join(root, folder), { recursive: true }))
      visit(join(root, folder, file));
  visit(join(root, "vite.config.ts"));
  const loaded = [...seen].map((file) => relative(root, file));
  assert.ok(loaded.includes("pipeline/lib/files.mjs"));
  // The catalog changes with every new mountain. The smoke and site tests open it.
  assert.deepEqual(
    loaded.filter((file) => !file.startsWith("mountains/") && !heavy(file)),
    [],
  );
});
