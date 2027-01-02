// Friends on one map in real browsers. The real client talks to the real service,
// which runs in this process behind the rules of the distribution.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { createServer } from "vite";
import { after, before } from "./hooks.mjs";
import { installProbe, isError } from "../../bench/probe.js";
import { distribution, groupService } from "../fixtures/group-service.mjs";

const root = new URL("../..", import.meta.url).pathname,
  proof = process.env.PROOF;
if (proof) mkdirSync(proof, { recursive: true });
const DESKTOP = { viewport: { width: 1400, height: 900 } },
  PHONE = {
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  };
let browser, server, base;
before(async () => {
  server = await createServer({
    root,
    configFile: false,
    logLevel: "error",
    server: { port: 0, host: "127.0.0.1", hmr: false, watch: null },
    optimizeDeps: { entries: ["test/browser/page.html"] },
  });
  await server.listen();
  base = server.resolvedUrls.local[0];
  browser = await chromium.launch({
    executablePath: process.env.CHROME || "/usr/bin/google-chrome",
    args: [
      "--no-sandbox",
      "--enable-unsafe-swiftshader",
      "--use-angle=swiftshader",
    ],
  });
});
after(async () => {
  await browser?.close();
  await server?.close();
});

/** The place of a point of the invented resort, in meters from its middle. */
const at = (x, z) => ({
  latitude: 46 - z / 111100,
  longitude: -73 + x / 77300,
  accuracy: 7,
});
function newSite() {
  const service = groupService();
  return Object.assign(distribution(service), {
    /** Someone who shares from elsewhere. */
    async friend(code, name, [x, z], change = {}) {
      const { latitude, longitude, accuracy } = at(x, z),
        id = name.toLowerCase().replace(/\W/g, "-").padEnd(12, "-");
      const { status } = await service.call(
        "PUT",
        `/api/group/rooms/${code}/members/${id}`,
        {
          token: id.repeat(4),
          body: {
            name,
            color: "#7ad7ff",
            slug: "testberg",
            lat: latitude,
            lon: longitude,
            accuracy_m: accuracy,
            ...change,
          },
        },
      );
      assert.equal(status, 200);
    },
    start: () => service.invite(),
    members: async (code) =>
      (await service.call("GET", "/api/group/rooms/" + code)).json.members,
  });
}

async function visitor(
  t,
  site,
  { device = DESKTOP, where = at(0, 0), hash = "", options = {} } = {},
) {
  const context = await browser.newContext({
    ...device,
    geolocation: where,
    permissions: ["geolocation"],
    reducedMotion: "reduce",
  });
  t.after(() => context.close());
  const page = await context.newPage(),
    errors = [];
  page.setDefaultTimeout(60000);
  page.on("pageerror", (e) => errors.push(e.stack));
  page.on("console", (m) => isError(m) && errors.push(m.text()));
  await page.addInitScript(installProbe);
  await page.route("**/api/group/**", async (route) => {
    const request = route.request(),
      answer = await site.answer({
        method: request.method(),
        path: new URL(request.url()).pathname,
        headers: request.headers(),
        body: request.postData() ?? undefined,
      });
    await route.fulfill(answer);
  });
  await page.goto(base + "test/browser/page.html" + hash);
  await page.waitForFunction(() => window.mountSkiMap);
  await page.evaluate(async (options) => {
    window.leaving = new AbortController();
    const { signal } = leaving;
    window.map = mountSkiMap(document.querySelector("#host"), resort(), {
      ...options,
      signal,
      group: createGroup({
        slug: "testberg",
        signal,
        account: {
          require: async () => true,
          token: async () => "signed-in-ada",
        },
      }),
    });
    await map.ready;
  }, options);
  const button = (name) => page.getByRole("button", { name, exact: true });
  return {
    page,
    errors,
    button,
    $: (s) => page.locator(s),
    pin: (name) => page.locator("#friends").getByRole("button", { name }),
    card: page.locator("#feature"),
    panel: page.getByRole("region", { name: "Group" }),
    move: (x, z) => context.setGeolocation(at(x, z)),
    async join(name, action) {
      await page.getByRole("textbox", { name: "Your name" }).fill(name);
      await button(action).click();
      await button("Leave group").waitFor();
    },
    shot: (name) =>
      proof && page.screenshot({ path: proof + "/" + name + ".png" }),
  };
}
const middleOf = async (locator) => {
  const { x, y, width, height } = await locator.boundingBox();
  return [x + width / 2, y + height / 2];
};
const meets = (a, b) =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;

test("two friends find each other through a link, on a computer and a phone", async (t) => {
  const site = newSite(),
    ada = await visitor(t, site, { where: at(300, 320) });
  await ada.button("Share group").click();
  await ada.join("Ada", "Start a group");
  const link = await ada.page
    .getByRole("textbox", { name: "Group link" })
    .inputValue();
  const { hash, pathname } = new URL(link);
  assert.equal(pathname, "/m/testberg");

  const bo = await visitor(t, site, {
    device: PHONE,
    where: at(600, -70),
    hash,
  });
  await bo.join("Bo", "Join the group");
  await bo.panel.getByRole("button", { name: /^Ada/ }).waitFor();
  await ada.pin(/^Bo/).waitFor();
  await ada.shot("group-desktop-panel");
  await bo.shot("group-phone-panel");

  // The card says who, how high, how sure and near what.
  await ada.pin(/^Bo/).click();
  assert.equal(await ada.card.getByRole("heading", { name: "Bo" }).count(), 1);
  const text = await ada.card.innerText();
  assert.match(text, /[\d,]+ ft/);
  assert.match(text, /Near Middle/);
  assert.match(text, /±\s?23 ft/);
  assert.match(text, /Seen just now|Last seen \d+ s ago/);

  // Flying there puts the friend in the middle of the map.
  await ada.page.evaluate(() => {
    const { shadowRoot } = document.querySelector("#host > div"),
      pin = shadowRoot.querySelector("#friends button:not([hidden])");
    window.lag = 0;
    (function watch() {
      const { e } = new DOMMatrix(pin.style.transform);
      lag = Math.max(lag, Math.abs(pin.getBoundingClientRect().x - e));
      requestAnimationFrame(watch);
    })();
  });
  await ada.button("Fly to friend").click();
  // The first picture after the flight can take a slow machine a while.
  await ada.page.waitForFunction(() => {
    const { shadowRoot } = document.querySelector("#host > div"),
      { x, y, width, height } = shadowRoot
        .querySelector("#friends button:not([hidden])")
        .getBoundingClientRect();
    return (
      Math.abs(x + width / 2 - 700) < 60 && Math.abs(y + height / 2 - 450) < 160
    );
  });
  // Pins stand on the ground, so they never trail behind it.
  assert.ok((await ada.page.evaluate(() => lag)) < 2, "the pin trails");
  await ada.shot("group-desktop-card");

  // The phone shows the friend on the map too.
  await bo.panel.getByRole("button", { name: /^Ada/ }).click();
  await bo.pin(/^Ada/).waitFor();
  await bo.shot("group-phone-card");

  // Bo skis on, and the pin follows without a tap.
  let before;
  for (let last = null; String(last) !== String(before);) {
    last = before;
    await ada.page.waitForTimeout(400);
    before = await middleOf(ada.pin(/^Bo/));
  }
  await bo.move(520, 60);
  await ada.page.waitForTimeout(500);
  await ada.page.waitForFunction(
    ([x, y]) => {
      const pin = map && document.querySelector("#host > div").shadowRoot;
      const box = pin
        .querySelector("#friends button:not([hidden])")
        ?.getBoundingClientRect();
      return (
        box &&
        Math.hypot(box.x + box.width / 2 - x, box.y + box.height / 2 - y) > 15
      );
    },
    before,
    { timeout: 45000 },
  );
  assert.deepEqual(ada.errors, []);
  assert.deepEqual(bo.errors, []);
});

test("friends who went quiet or are elsewhere are told apart", async (t) => {
  const site = newSite(),
    code = await site.start(),
    ada = await visitor(t, site, { hash: "#group=" + code });
  // The ages start to run here, so the map is ready first.
  await site.friend(code, "Cy", [200, 300], { age_s: 240 });
  await site.friend(code, "Di", [-300, 400], { age_s: 25 * 60 });
  await site.friend(code, "Ed", [90000, 0], { slug: "elsewhere" });
  await site.friend(code, "Flo", [-100, 500]);
  await ada.join("Ada", "Join the group");
  await ada.pin(/^Cy, last seen 4 min ago/).waitFor();
  await ada.pin(/^Flo/).waitFor();
  // Too old to stand on the map, but still in the list.
  assert.equal(await ada.pin(/^Di/).count(), 0);
  assert.equal(await ada.pin(/^Ed/).count(), 0);
  assert.match(await ada.panel.innerText(), /Di\s+Last seen 25 min ago/);
  assert.match(await ada.panel.innerText(), /Ed\s+Not on this map/);
  await ada.shot("group-stale");
  assert.deepEqual(ada.errors, []);
});

test("before the service exists the map says so and works on", async (t) => {
  const site = newSite();
  site.deployed = false;
  const ada = await visitor(t, site, { device: PHONE });
  assert.equal(site.requests.length, 0);
  await ada.button("Share group").click();
  await ada.page.getByRole("textbox", { name: "Your name" }).fill("Ada");
  await ada.button("Start a group").click();
  await ada.panel.getByText("Group sharing is offline right now.").waitFor();
  await ada.shot("group-offline");
  assert.ok(await ada.button("Start a group").isEnabled());
  // Chrome itself reports the failed request. Nothing else may go wrong.
  assert.deepEqual(
    ada.errors.filter((e) => !/^Failed to load resource/.test(e)),
    [],
  );
});

test("an open card is left alone while nobody shares", async (t) => {
  const ada = await visitor(t, newSite());
  await ada.button("Find").click();
  await ada.page.getByRole("searchbox").fill("Middle");
  await ada.page.locator("#results button").first().click();
  const heading = await ada.card.getByRole("heading").elementHandle();
  await ada.page.waitForTimeout(11000);
  assert.ok(await heading.evaluate((el) => el.isConnected));
});

test("the keyboard keeps its place when the group begins and ends", async (t) => {
  const ada = await visitor(t, newSite());
  await ada.button("Share group").click();
  const inPanel = () =>
    ada.panel.evaluate((el) => el.contains(el.getRootNode().activeElement));
  await ada.page.getByRole("textbox", { name: "Your name" }).fill("Ada");
  await ada.page.keyboard.press("Enter");
  await ada.button("Leave group").waitFor();
  assert.ok(await inPanel());
  await ada.button("Leave group").press("Enter");
  await ada.button("Start a group").waitFor();
  assert.ok(await inPanel());
  assert.deepEqual(ada.errors, []);
});

test("the relief map of older browsers shows friends too", async (t) => {
  const site = newSite(),
    code = await site.start();
  await site.friend(code, "Bo", [100, 100]);
  const ada = await visitor(t, site, {
    hash: "#group=" + code,
    options: { renderer: "2d" },
  });
  await ada.join("Ada", "Join the group");
  await ada.pin(/^Bo/).waitFor();
  assert.deepEqual(ada.errors, []);
});

test("on a phone a full group stays out of the way of the controls", async (t) => {
  const site = newSite(),
    code = await site.start();
  for (let i = 0; i < 19; i++)
    await site.friend(code, "Friend " + i, [
      400 * Math.cos(i),
      400 * Math.sin(i),
    ]);
  const ada = await visitor(t, site, {
    device: PHONE,
    hash: "#group=" + code,
  });
  await ada.join("Ada", "Join the group");
  await ada.panel.getByRole("button", { name: /^Friend 18/ }).waitFor();
  const panel = await ada.panel.boundingBox();
  assert.ok(panel.x >= 0 && panel.x + panel.width <= 390);
  assert.ok(panel.y >= 0 && panel.y + panel.height <= 844);
  // What opened the panel can close it again.
  const opener = await ada.button("Share group").boundingBox();
  assert.ok(!meets(panel, opener), "the panel covers its own button");
  await ada.shot("group-phone-full");
  await ada.button("Share group").click();
  assert.ok(await ada.panel.isHidden());

  const tools = await ada.$("#tools button, #info").all(),
    boxes = [];
  for (const tool of tools) {
    if (!(await tool.isVisible())) continue;
    const box = await tool.boundingBox();
    assert.ok(box.width >= 44 && box.height >= 44, JSON.stringify(box));
    assert.ok(!boxes.some((b) => meets(b, box)), "two controls overlap");
    boxes.push(box);
  }
  // The group, the visitor, north, the whole view, and the information.
  assert.equal(boxes.length, 5);
  // The control answers where it stands, with nothing on top of it.
  await ada.button("Share group").click();
  assert.ok(await ada.panel.isVisible());
  assert.deepEqual(ada.errors, []);
});

test("leaving takes the pin off the other map, and closing the map frees everything", async (t) => {
  const site = newSite(),
    code = await site.start(),
    ada = await visitor(t, site, { hash: "#group=" + code }),
    bo = await visitor(t, site, { hash: "#group=" + code });
  await ada.join("Ada", "Join the group");
  await bo.join("Bo", "Join the group");
  await ada.pin(/^Bo/).waitFor();
  await bo.button("Leave group").click();
  await bo.button("Start a group").waitFor();
  assert.equal(new URL(bo.page.url()).hash, "");
  assert.equal(await bo.$("#friends button").count(), 0);
  await ada.pin(/^Bo/).waitFor({ state: "detached" });
  assert.deepEqual(
    (await site.members(code)).map((m) => m.name),
    ["Ada"],
  );

  await ada.page.evaluate(() => leaving.abort());
  await ada.page.waitForTimeout(500);
  site.requests.length = 0;
  const { buffers, canvasBytes, textureBytes } = await ada.page.evaluate(() =>
    __probe.memory(),
  );
  assert.deepEqual({ buffers, canvasBytes }, { buffers: 0, canvasBytes: 0 });
  assert.ok(textureBytes < 1000, textureBytes + " B");
  await ada.page.waitForTimeout(16000);
  assert.deepEqual(site.requests, []);
  assert.deepEqual(ada.errors, []);
  assert.deepEqual(bo.errors, []);
});

test("a map without group sharing offers none", async (t) => {
  const ada = await visitor(t, newSite());
  await ada.page.evaluate(async () => {
    leaving.abort();
    window.map = mountSkiMap(document.querySelector("#host"), resort(), {});
    await map.ready;
  });
  assert.equal(await ada.button("Share group").count(), 0);
  assert.deepEqual(ada.errors, []);
});
