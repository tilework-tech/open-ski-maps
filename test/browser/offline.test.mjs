// The site as it is published, in a real browser that loses its connection. The
// server follows the rules of the distribution in infra/site.cfn.yaml.
import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { chromium } from "playwright";
import { PNG } from "pngjs";
import { build } from "vite";
import { after, before } from "./hooks.mjs";
import {
  installProbe,
  isError,
  pinDate,
  visitorDot,
} from "../../bench/probe.js";
import { launchOptions } from "../../bench/serve.mjs";
import { nws } from "../fixtures/weather.mjs";

const root = new URL("../..", import.meta.url).pathname,
  proof = process.env.PROOF;
if (proof) mkdirSync(proof, { recursive: true });
const DESKTOP = { viewport: { width: 1400, height: 900 } },
  PHONE = {
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  };
// It has computed backcountry navigation, and the other one is never saved.
const SLUG = "whiteface",
  OTHER = "saskadena-six";
const pack = (file) =>
  JSON.parse(readFileSync(`${root}mountains/${SLUG}/pack/${file}.json`));
const { projection } = pack("mountain");
const [latitude, longitude] = projection.origin;
const TYPES = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json",
};

/** Noon at the resort today. By night its lifts would be closed, and the weather in the pack is not from the future. */
const NOON = new Date().setUTCHours(17, 0, 0, 0);
/** What a resort reports: everything is open but the first trail. */
function report() {
  const lifts = pack("lifts").features.filter((f) => !f.retired),
    [first, ...rest] = pack("trails").features.filter((f) => !f.retired);
  return {
    fetchedAt: new Date(NOON).toISOString(),
    source: "Testers",
    sourceUrl: "https://example.org/report",
    today: {
      lifts: Object.fromEntries(lifts.map((f) => [f.id, { open: true }])),
      closedTrails: [first.id],
      unreportedTrails: [],
    },
    total: rest.length + 1,
  };
}

let dist, server, base;
/** Changes that a test makes to the files on the server, by path. */
const deployed = new Map();
const asked = [];
before(
  async () => {
    dist = mkdtempSync(join(tmpdir(), "offline-site-"));
    await build({
      root: root + "web",
      configFile: root + "vite.config.ts",
      logLevel: "error",
      build: { outDir: dist, emptyOutDir: true },
    });
    server = createServer((request, response) => {
      const { pathname } = new URL(request.url, "http://x");
      asked.push(pathname);
      const send = (status, type, body) =>
        response
          .writeHead(status, {
            "content-type": type,
            "cache-control": /^\/(assets|mountains)\//.test(pathname)
              ? "public,max-age=31536000,immutable"
              : "public,max-age=300",
          })
          .end(body);
      if (pathname.startsWith("/api/ops/"))
        return send(
          200,
          "application/json",
          JSON.stringify(pathname.endsWith("/" + SLUG) ? report() : null),
        );
      const [, page] = pathname.match(/^\/(explore|m\/[a-z0-9-]+)\/?$/) ?? [];
      const name =
          page === "explore" || pathname === "/"
            ? "/index.html"
            : page
              ? `/${page}/index.html`
              : normalize(pathname),
        file = join(dist, name);
      let body = deployed.get(name);
      if (!body && statSync(file, { throwIfNoEntry: false })?.isFile())
        body = readFileSync(file);
      if (body)
        return send(
          200,
          TYPES[extname(name)] ?? "application/octet-stream",
          body,
        );
      return send(404, "text/html", readFileSync(join(dist, "index.html")));
    });
    await new Promise((done) => server.listen(0, "127.0.0.1", done));
    base = `http://localhost:${server.address().port}`;
  },
  { timeout: 120000 },
);
after(async () => {
  server?.closeAllConnections();
  server?.close();
  if (dist) rmSync(dist, { recursive: true, force: true });
});

async function skier(t, device = DESKTOP) {
  deployed.clear();
  const profile = mkdtempSync(join(tmpdir(), "offline-profile-")),
    errors = [],
    outside = [];
  let context,
    scripts = [installProbe, { content: `(${pinDate})(${NOON})` }];
  // The services that the site asks in a visitor's browser.
  const services = {
    "https://api.weather.gov/": (url) =>
      nws({
        now: NOON,
        cells: [{ elevation: 1000, temperature: -5, wind: 40, cloud: 95 }],
        stations: [{ elevation: 200, temperature: 0 }],
      })(url),
    "https://api.avalanche.org/": () => ({ features: [] }),
    "https://tiles.mapterhorn.com/": () => null,
  };
  async function start() {
    context = await chromium.launchPersistentContext(profile, {
      ...launchOptions,
      ...device,
      geolocation: { latitude, longitude, accuracy: 9 },
      permissions: ["geolocation"],
      reducedMotion: "reduce",
    });
    for (const [address, answer] of Object.entries(services))
      await context.route(address + "**", (route) => {
        const url = route.request().url(),
          json = answer(url);
        outside.push(url);
        return route.fulfill({
          ...(json ? { json } : { status: 404 }),
          headers: { "access-control-allow-origin": "*" },
        });
      });
    for (const script of scripts) await context.addInitScript(script);
  }
  await start();
  t.after(async () => {
    await context.close();
    rmSync(profile, { recursive: true, force: true });
  });
  return {
    errors,
    outside,
    offline: (off) => context.setOffline(off),
    move: (place) => context.setGeolocation(place),
    async open(path) {
      const page = await context.newPage();
      page.setDefaultTimeout(30000);
      page.on("pageerror", (e) => errors.push(e.stack));
      page.on("console", (m) => isError(m) && errors.push(m.text()));
      await page.goto(base + path);
      return page;
    },
    /** Ends the browser and starts it without a connection. Only its files on the disk stay. */
    async cold(...more) {
      await context.close();
      scripts = [...scripts, ...more];
      await start();
      await context.setOffline(true);
    },
    shot: (page, name) =>
      proof && page.screenshot({ path: `${proof}/offline-${name}.png` }),
  };
}
async function drawn(page, slug = SLUG) {
  await page.waitForFunction(
    (slug) => {
      const map = document.querySelector("#stage .map > *")?.shadowRoot;
      return (
        map?.querySelector(".switcher select")?.value === slug &&
        !map.querySelector("#load") &&
        !document.querySelector(".loading")
      );
    },
    slug,
    { timeout: 90000 },
  );
}
/** Whether the map is the real one: WebGL 2, with pictures sent to the card. */
const inThreeDimensions = (page) =>
  page.evaluate(() => {
    const map = document.querySelector("#stage .map > *").shadowRoot;
    const canvas = map.querySelector("#map");
    return !!canvas.getContext("webgl2") && __probe.draws > 0;
  });
const button = (page, name) => page.getByRole("button", { name, exact: true });
/** Its name goes on with the size of the download. */
const saveButton = (page) =>
  page.getByRole("button", { name: /^Save offline/ });
/** How many bytes of maps the device keeps. */
const keptMaps = (page) =>
  page.evaluate(async () => {
    let bytes = 0;
    for (const name of await caches.keys())
      if (name.includes("mountain")) {
        const cache = await caches.open(name);
        for (const key of await cache.keys())
          bytes += (await (await cache.match(key)).arrayBuffer()).byteLength;
      }
    return bytes;
  });
async function save(page) {
  await button(page, "Layers").click();
  await saveButton(page).click();
  await button(page, "Remove offline copy").waitFor();
}

for (const [name, device] of [
  ["computer", DESKTOP],
  ["phone", PHONE],
])
  test(`on a ${name}, a saved mountain opens cold without a connection`, async (t) => {
    const { errors, outside, move, open, cold, shot } = await skier(t, device);
    let page = await open("/m/" + SLUG);
    await drawn(page);
    await page
      .locator("#status")
      .getByText("Testers")
      .waitFor({ state: "attached" });
    await button(page, "Layers").click();
    const offer = page.getByRole("group", { name: "Offline copy" });
    assert.match(await offer.innerText(), /\d(\.\d)? MB/);
    await shot(page, name + "-offer");
    await saveButton(page).click();
    await button(page, "Remove offline copy").waitFor();
    assert.match(await offer.innerText(), /Saved offline\s+.*\d:\d\d/);
    await shot(page, name + "-saved");
    assert.ok((await keptMaps(page)) > 1e6);

    await cold();
    outside.length = 0;
    const before = asked.length;
    page = await open("/m/" + SLUG);
    await drawn(page);
    assert.ok(await inThreeDimensions(page));
    // The report and the weather are from before, and say so.
    const panel = page.locator("#conditions");
    if (await panel.evaluate((el) => el.classList.contains("folded"))) {
      assert.match(await page.locator("#chip").innerText(), /Saved/);
      await shot(page, name + "-offline-folded");
      await page.locator("#fold").click();
    }
    assert.match(
      await page.locator("#conditions .stamp").innerText(),
      /^Offline · Saved .*\d:\d\d/,
    );
    assert.match(
      await page.locator("#status").innerText(),
      /Testers · .*Offline · Saved .*\d:\d\d/,
    );
    const { total } = report();
    assert.match(
      await page.locator("#conditions #stats").innerText(),
      new RegExp(`${total - 1}\\s*/\\s*${total}`),
    );
    await shot(page, name + "-offline");

    await button(page, "Backcountry").click();
    await page.locator("#terrain").waitFor();
    assert.ok(await inThreeDimensions(page));
    await button(page, "My location").click();
    // The dot is paint on the snow of the 3D map, where a phone has its report.
    await page.locator("#fold").click();
    const dot = async (meets, what) => {
      for (const until = Date.now() + 20000; ;) {
        const seen = visitorDot(
          PNG.sync.read(await page.screenshot({ scale: "css" })),
        );
        if (seen.n > 10 && meets(seen)) return seen;
        assert.ok(Date.now() < until, what);
        await page.waitForTimeout(50);
      }
    };
    const place = await dot(() => true, "the dot shows");
    await move({ latitude: latitude + 0.0004, longitude, accuracy: 9 });
    await dot(
      ({ x, y }) => Math.hypot(x - place.x, y - place.y) > 8,
      "the dot follows the skier",
    );
    await shot(page, name + "-offline-backcountry");

    await button(page, "Share group").click();
    const group = page.getByRole("region", { name: "Group" });
    assert.match(await group.innerText(), /needs a connection/);
    assert.ok(await button(page, "Start a group").isDisabled());

    assert.deepEqual(outside, []);
    assert.deepEqual(
      asked.slice(before).filter((path) => path !== "/sw.js"),
      [],
    );

    await button(page, "Layers").click();
    await button(page, "Remove offline copy").click();
    await saveButton(page).waitFor();
    assert.equal(await keptMaps(page), 0);
    // There is nothing to download with.
    assert.ok(await saveButton(page).isDisabled());

    await page.getByRole("link", { name: /All Mountains/ }).click();
    await page.getByRole("heading", { name: "Mountain Explorer" }).waitFor();
    // The map gave back its graphics memory.
    assert.ok(
      await page.evaluate(() => !__probe.gl || __probe.gl.isContextLost()),
    );
    assert.deepEqual(errors, []);
  });

test("a saved mountain opens without a connection where there is no WebGL", async (t) => {
  const { errors, open, cold } = await skier(t, PHONE);
  let page = await open("/m/" + SLUG);
  await drawn(page);
  await save(page);
  await cold(() => {
    const { getContext } = HTMLCanvasElement.prototype;
    HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
      return kind === "webgl2" ? null : getContext.call(this, kind, ...rest);
    };
  });
  page = await open("/m/" + SLUG);
  await drawn(page);
  await button(page, "My location").click();
  await page.locator("#me .dot").waitFor();
  assert.deepEqual(errors, []);
});

test("the explorer finds what is saved, and says what is not", async (t) => {
  const { errors, offline, open, cold, shot } = await skier(t);
  let page = await open("/m/" + SLUG);
  await drawn(page);
  await save(page);
  await cold();

  page = await open("/explore");
  await page.getByRole("button", { name: /Offline maps/ }).click();
  const dialog = page.getByRole("dialog");
  assert.match(await dialog.innerText(), /Whiteface/);
  assert.match(await dialog.innerText(), /1 map · \d(\.\d)? MB/);
  await shot(page, "manager");
  await button(page, "Close").click();
  await button(page, "Table").click();
  await page.getByRole("checkbox", { name: "Saved offline" }).check();
  const rows = page.locator("tbody tr");
  assert.equal(await rows.count(), 1);
  assert.match(await rows.innerText(), /Whiteface[\s\S]*Saved offline/);
  await shot(page, "table");
  await rows.getByRole("button").click();
  await drawn(page);

  // The switcher leads to a mountain that is not on this device.
  await page.getByLabel("Switch mountain").selectOption(OTHER);
  await page
    .getByRole("alert")
    .getByText(/not saved on this device/)
    .waitFor();
  await shot(page, "not-saved");
  await offline(false);
  await drawn(page, OTHER);
  await page.goto(base + "/explore");
  await page.getByRole("button", { name: /Offline maps/ }).click();
  await dialog.getByRole("button", { name: /Remove Whiteface/ }).click();
  await dialog.getByText(/No maps are saved/).waitFor();
  assert.equal(await keptMaps(page), 0);
  assert.deepEqual(errors, []);
});

test("a mountain that was only looked at leads back without a connection", async (t) => {
  const { errors, open, cold } = await skier(t, PHONE);
  let page = await open("/m/" + SLUG);
  await drawn(page);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await cold();
  for (const slug of [SLUG, OTHER]) {
    page = await open("/m/" + slug);
    await page
      .getByRole("alert")
      .getByText(/not saved on this device/)
      .waitFor();
    await page.getByRole("button", { name: /All Mountains/ }).click();
    await page.getByRole("heading", { name: "Mountain Explorer" }).waitFor();
  }
  assert.deepEqual(errors, []);
});

test("who only looks at the explorer downloads no engine", async (t) => {
  const { errors, open } = await skier(t, PHONE);
  const before = asked.length,
    page = await open("/explore");
  await page.waitForTimeout(1500);
  assert.deepEqual(
    asked.slice(before).filter((path) => /engine|sw\.js/.test(path)),
    [],
  );
  assert.deepEqual(errors, []);
});

/** Puts the next version of the site on the server, with another map of the mountain. */
function deploy() {
  const read = (file) => readFileSync(join(dist, file), "utf8"),
    script = read("index.html").match(/assets\/index-[\w-]+\.js/)[0],
    worker = read("sw.js"),
    [address, hash] = read(script).match(
      new RegExp(`/mountains/${SLUG}/(\\w+)/`),
    );
  for (const file of ["index.html", `m/${SLUG}/index.html`])
    deployed.set(
      "/" + file,
      read(file)
        .replaceAll(script, "assets/index-next.js")
        .replace("<body>", '<body data-next="yes">'),
    );
  deployed.set("/assets/index-next.js", read(script).replaceAll(hash, "next"));
  deployed.set(
    "/sw.js",
    worker
      .replaceAll(script, "assets/index-next.js")
      .replaceAll(worker.match(/"version":"(\w+)"/)[1], "next")
      .replace("<body>", '<body data-next=\\"yes\\">'),
  );
  deployed.set(
    "/shell.json",
    read("shell.json").replace(script, "assets/index-next.js"),
  );
  for (const file of readdirSync(join(dist, address)))
    deployed.set(
      `/mountains/${SLUG}/next/${file}`,
      readFileSync(join(dist, address, file)),
    );
}
const version = (page) => page.locator("body").getAttribute("data-next");

test("a deploy with a new map reaches a saved mountain, and it still opens cold", async (t) => {
  const { errors, open, cold } = await skier(t);
  let page = await open("/m/" + SLUG);
  await drawn(page);
  await save(page);
  await page.close();
  deploy();
  page = await open("/m/" + SLUG);
  assert.equal(await version(page), "yes");
  await drawn(page);
  // The new version brings its files and takes the old ones away.
  const shells = () =>
    page.evaluate(async () =>
      (await caches.keys()).filter((name) => name.includes("shell")).join(),
    );
  const until = Date.now() + 30000;
  while ((await shells()) !== "openskimaps-shell-next") {
    assert.ok(Date.now() < until, await shells());
    await page.waitForTimeout(100);
  }
  await cold();
  const before = asked.length;
  page = await open("/m/" + SLUG);
  assert.equal(await version(page), "yes");
  await drawn(page);
  assert.ok(await inThreeDimensions(page));
  assert.deepEqual(
    asked.slice(before).filter((path) => path !== "/sw.js"),
    [],
  );
  assert.deepEqual(errors, []);
});

test("a deploy shows at once, although browsers may keep the page for minutes", async (t) => {
  deployed.clear();
  // Playwright's routes would switch off the cache of the browser.
  const browser = await chromium.launch(launchOptions);
  t.after(() => browser.close());
  const context = await browser.newContext(DESKTOP);
  const visit = async () => {
    const page = await context.newPage();
    await page.goto(base + "/explore");
    await page.evaluate(async () => {
      await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
    });
    const found = await version(page);
    await page.close();
    return found;
  };
  assert.equal(await visit(), null);
  deploy();
  assert.equal(await visit(), "yes");
});

test("a full device says so and keeps the map open", async (t) => {
  const { errors, open } = await skier(t, PHONE);
  const page = await open("/m/" + SLUG);
  await drawn(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Storage.overrideQuotaForOrigin", {
    origin: base,
    quotaSize: 1000,
  });
  await button(page, "Layers").click();
  await saveButton(page).click();
  await page
    .getByRole("group", { name: "Offline copy" })
    .getByText(/not enough space/i)
    .waitFor();
  assert.equal(await keptMaps(page), 0);
  assert.ok(await saveButton(page).isEnabled());
  assert.deepEqual(errors, []);
});
