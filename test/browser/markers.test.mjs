// What marks a place stands on the mountain and not on the glass in front of it:
// notes, park features, exits, hazards, the visitor and the chosen place. Names
// of places stay text, but never for a place that the mountain hides.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { PNG } from "pngjs";
import { PerspectiveCamera, Vector3 } from "three";
import { createServer } from "vite";
import { installProbe, pinMemory, visitorDot } from "../../bench/probe.js";
import { createPack } from "../../engine/pack.js";
import { resort } from "../fixtures/resort.mjs";
import { after, before } from "./hooks.mjs";

const proof = process.env.PROOF;
if (proof) mkdirSync(proof, { recursive: true });
let browser, server;
before(async () => {
  server = await createServer({
    root: new URL("../..", import.meta.url).pathname,
    configFile: false,
    logLevel: "error",
    server: { port: 0, host: "127.0.0.1", hmr: false, watch: null },
    optimizeDeps: { entries: ["test/browser/page.html"] },
  });
  await server.listen();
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

const DESKTOP = { width: 1000, height: 700 },
  PHONE = { width: 390, height: 844, touch: true, dpr: 3 };
/** The invented hill rises 430 m around its middle, which hides all behind it. */
const hill = createPack(resort());
/** Low on the south side, looking north and up. */
const SOUTH = { name: "South", target: [0, 500], eye: [0, 120, 900] },
  /** The same from the north. */
  NORTH = { name: "North", target: [0, -500], eye: [0, 120, -900] };

/** Where a place on the ground is in the picture of a view, by plain geometry. */
function onScreen([x, z], { target, eye }, { width, height }) {
  const narrow = width / height < 0.86,
    cam = new PerspectiveCamera(narrow ? 53 : 36, width / height, 4, 34000),
    focus = new Vector3(target[0], hill.height(...target), target[1]),
    back = narrow ? 1.32 : Math.max(1, (1.48 * height) / width);
  cam.position.copy(focus).addScaledVector(new Vector3(...eye), back);
  cam.lookAt(focus);
  cam.updateMatrixWorld();
  const p = new Vector3(x, hill.height(x, z), z).project(cam);
  return [(0.5 + p.x / 2) * width, (0.5 - p.y / 2) * height];
}
const { origin, metersPerDegree } = resort().mountain.projection,
  locate = ([x, z]) => [
    origin[0] - z / metersPerDegree[0],
    origin[1] + x / metersPerDegree[1],
  ];
const noteAt = (place, change = {}) => ({
  id: "here",
  targetType: "pin",
  coordinates: locate(place),
  category: "tip",
  title: "Powder stash",
  body: "Soft until noon.",
  author: "Tester",
  createdAt: "2026-12-01T00:00:00Z",
  ...change,
});
const parkFeature = {
  category: "park",
  title: "Rail",
  feature: "rail",
  freshness: "present",
  checkedAt: "2026-12-20T00:00:00Z",
};

/** What a host says about a town with these places. */
const town = (...places) => ({
  places: places.map(({ at, ...place }, i) => {
    const [lat, lon] = locate(at);
    return {
      id: "n" + i,
      name: "First Cup",
      category: "dining",
      kind: "Cafe",
      lat,
      lon,
      ...place,
    };
  }),
});

async function openPage(t, size = DESKTOP) {
  const { width, height, touch, dpr } = size;
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: !!touch,
    isMobile: !!touch,
    deviceScaleFactor: dpr,
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(60000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.stack));
  page.on("console", (m) => {
    if (m.type() === "error" || /INVALID_|WebGL: too/.test(m.text()))
      errors.push(m.text());
  });
  t.after(() => page.close());
  await page.addInitScript(pinMemory, 8);
  await page.addInitScript(installProbe);
  await page.goto(server.resolvedUrls.local[0] + "test/browser/page.html");
  await page.waitForFunction(() => window.mountSkiMap);
  const ui = {
    page,
    errors,
    $: (s) => page.locator(s),
    card: () => page.locator("#feature").innerText(),
    click: (name) => page.getByRole("button", { name, exact: true }).click(),
    /** Nothing may float there: whatever answers has to be on the mountain. */
    async bare([x, y]) {
      const over = await page.evaluate(
        ([x, y]) =>
          document
            .querySelector("#host")
            .firstElementChild.shadowRoot.elementFromPoint(x, y).id,
        [x, y],
      );
      assert.equal(over, "map", `something lies over ${x}, ${y}`);
    },
    async tap([x, y]) {
      await ui.bare([x, y]);
      await (touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
      await ui.settle();
    },
    /** The middle of the page with everything that lies over the mountain. */
    whole: async () => {
      await ui.settle();
      return PNG.sync.read(
        await page.screenshot({
          scale: "css",
          clip: {
            x: width * 0.2,
            y: height * 0.3,
            width: width * 0.6,
            height: height * 0.3,
          },
        }),
      );
    },
    /** Let the map catch up, also with what grows or shrinks for a moment. */
    settle: () =>
      page.evaluate(async () => {
        for (let i = 0; i < 6; i++) await new Promise(requestAnimationFrame);
      }),
    /** Wait until the map has drawn nothing for a while. Stakes rise after it opens. */
    async rest() {
      const draws = () => page.evaluate(() => window.__probe.draws);
      for (let tries = 60, last; tries; tries--) {
        const now = await draws();
        if (now === last) return;
        last = now;
        await page.waitForTimeout(250);
        await ui.settle();
      }
      assert.fail("the map never rests");
    },
    /**
     * Mount the invented resort without trees, riders and lifts, so that only
     * what a test adds can change the picture. `views` are its cameras.
     */
    async mount({ views = [SOUTH], layers, renderer, ...parts } = {}) {
      await page.evaluate(
        async ([views, parts, layers, renderer]) => {
          const raw = resort();
          raw.mountain.cameras = views;
          raw.notes = parts.notes ?? [];
          if (parts.exits) raw.backcountry.features = parts.exits;
          if (parts.places) raw.lodges = { ...raw.lodges, ...parts.places };
          if (parts.lifts) raw.lifts.features = parts.lifts;
          window.map?.destroy();
          window.villageVisits = 0;
          // Each answer serves one visit, and the last one all that follow.
          const answers = parts.village;
          window.map = mountSkiMap(document.querySelector("#host"), raw, {
            renderer,
            savedLayers: parts.savedLayers,
            village:
              answers &&
              (async () => {
                const turn = Math.min(villageVisits++, answers.length - 1);
                if (!answers[turn]) throw new Error("out of reach");
                return answers[turn];
              }),
          });
          await map.ready;
          map.set({
            time: "Midday",
            weather: "Clear",
            layers: {
              trees: false,
              trails: false,
              lifts: false,
              places: false,
              water: false,
              ...layers,
            },
          });
        },
        [views, parts, layers, renderer],
      );
      await ui.rest();
    },
    /** The picture of the mountain alone, without what lies over its canvas. */
    async mountain(name) {
      const style = await page.evaluateHandle(() => {
        const style = document.createElement("style");
        style.textContent =
          "*, *::before { visibility: hidden !important } #map { visibility: visible !important }";
        document
          .querySelector("#host")
          .firstElementChild.shadowRoot.append(style);
        return style;
      });
      await ui.settle();
      const shot = await page.screenshot({
        scale: "css",
        ...(proof && { path: `${proof}/${name.replaceAll(" ", "-")}.png` }),
      });
      await style.evaluate((el) => el.remove());
      return PNG.sync.read(shot);
    },
  };
  return ui;
}
/** The pixels that differ clearly, their middle, and how wide they spread. */
function difference(a, b) {
  let n = 0,
    x = 0,
    y = 0,
    left = Infinity,
    right = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    if ([0, 1, 2].every((k) => Math.abs(a.data[i + k] - b.data[i + k]) < 25))
      continue;
    const across = (i / 4) % a.width,
      down = Math.floor(i / 4 / a.width);
    // The outline of a map that has the focus says nothing about the mountain.
    if (Math.min(across, down, a.width - across, a.height - down) < 4) continue;
    n++;
    x += across;
    y += down;
    left = Math.min(left, across);
    right = Math.max(right, across);
  }
  return { n, x: x / n, y: y / n, wide: right - left };
}
/** A spot on a stake, above its foot. */
const onStake = ([x, y]) => [x, y - 24];

for (const [device, size] of [
  ["a computer", DESKTOP],
  ["a phone", PHONE],
])
  test(`a note stands on the mountain and opens from there on ${device}`, async (t) => {
    const ui = await openPage(t, size),
      place = [60, 420],
      [x, y] = onScreen(place, SOUTH, size);
    await ui.mount();
    const bare = await ui.mountain(`no note on ${device}`);
    await ui.mount({ notes: [noteAt(place)] });
    const planted = await ui.mountain(`a note on ${device}`),
      seen = difference(bare, planted);
    assert.ok(seen.n > 250, `${seen.n} pixels of the mountain changed`);
    assert.ok(Math.abs(seen.x - x) < 30, `${seen.x} is over ${x}`);
    assert.ok(seen.y < y && seen.y > y - 90, `${seen.y} stands on ${y}`);
    await ui.tap(onStake([x, y]));
    assert.match(await ui.card(), /map note/i);
    assert.match(await ui.card(), /Powder stash[\s\S]*Soft until noon/);
    assert.deepEqual(ui.errors, []);
  });

test("the mountain hides a note behind it, and nobody can open that through it", async (t) => {
  const ui = await openPage(t),
    place = [0, -700];
  await ui.mount({ views: [SOUTH, NORTH] });
  const bare = await ui.mountain("nothing behind the ridge"),
    page = await ui.whole();
  await ui.mount({ views: [SOUTH, NORTH], notes: [noteAt(place)] });
  const { n } = difference(bare, await ui.mountain("a note behind the ridge"));
  assert.ok(n < 10, `${n} pixels show through the mountain`);
  const over = difference(page, await ui.whole());
  assert.ok(over.n < 10, `${over.n} pixels float over the mountain`);
  await ui.tap(onStake(onScreen(place, SOUTH, DESKTOP)));
  assert.doesNotMatch(await ui.card(), /Powder stash/);
  // From the other side it is there.
  await ui.page.evaluate(() => map.camera("North"));
  await ui.settle();
  await ui.tap(onStake(onScreen(place, NORTH, DESKTOP)));
  assert.match(await ui.card(), /Powder stash/);
  assert.deepEqual(ui.errors, []);
});

test("a lodge hides a note right behind it", async (t) => {
  const ui = await openPage(t),
    place = [900, 905],
    look = (side) => ({
      name: side > 0 ? "Front" : "Back",
      target: [900, 930],
      eye: [0, 45, side * 190],
    }),
    views = [look(1), look(-1)];
  const mount = (notes) => ui.mount({ views, notes, layers: { places: true } }),
    shoot = async (view, name) => {
      await ui.page.evaluate((name) => map.camera(name), view.name);
      return ui.mountain(`${name} ${view.name}`);
    };
  await mount([]);
  const bare = [];
  for (const view of views) bare.push(await shoot(view, "lodge alone"));
  await mount([noteAt(place)]);
  const visit = async (i) => {
    const { n } = difference(bare[i], await shoot(views[i], "lodge and note"));
    await ui.tap(onStake(onScreen(place, views[i], DESKTOP)));
    return { n, card: await ui.card() };
  };
  const front = await visit(0),
    back = await visit(1);
  assert.ok(front.n < 30, `${front.n} pixels show through the lodge`);
  assert.doesNotMatch(front.card, /Powder stash/);
  assert.ok(back.n > 250, `${back.n} pixels in the open`);
  assert.match(back.card, /Powder stash/);
  assert.deepEqual(ui.errors, []);
});

test("a stake answers a mouse that rests on it", async (t) => {
  const ui = await openPage(t),
    place = [60, 420],
    [x, y] = onStake(onScreen(place, SOUTH, DESKTOP));
  await ui.mount({ notes: [noteAt(place)] });
  await ui.bare([x, y]);
  await ui.page.mouse.move(x, y);
  await ui.settle();
  assert.match(await ui.card(), /Powder stash/);
  await ui.page.mouse.move(x - 250, y);
  await ui.settle();
  assert.doesNotMatch(await ui.card(), /Powder stash/);
  assert.deepEqual(ui.errors, []);
});

test("notes, park features, exits and hazards can be told apart", async (t) => {
  const ui = await openPage(t),
    place = [0, 420],
    point = (kind) => ({
      exits: [{ id: "x", name: "Powder stash", kind, point: place, featured: true }],
      layers: { backcountry: true },
    }); // prettier-ignore
  const looks = {
    nothing: {},
    "nothing in Backcountry": { exits: [], layers: { backcountry: true } },
    "a map note": { notes: [noteAt(place)] },
    "a park feature": { notes: [noteAt(place, parkFeature)] },
    "a reshaped park feature": {
      notes: [noteAt(place, { ...parkFeature, freshness: "reshaped" })],
    },
    "an exit": point("exit"),
    "a hazard": point("hazard"),
    "an old tour": point("tour"),
    ...Object.fromEntries(
      ["parking", "transit", "ski", "dining", "essentials"].map((category) => [
        `${category} in town`,
        { village: [town({ at: place, category })], layers: { village: true } },
      ]),
    ),
  };
  const shots = [];
  for (const [name, parts] of Object.entries(looks)) {
    await ui.mount(parts);
    shots.push([name, await ui.mountain(name)]);
  }
  // The visitor's own, which only this browser has.
  await ui.page.evaluate((note) => {
    const { mountain } = resort();
    localStorage.setItem(
      `open-ski-maps:${mountain.id}:notes`,
      JSON.stringify([note]),
    );
  }, noteAt(place));
  await ui.mount();
  shots.push(["a personal note", await ui.mountain("a personal note")]);
  shots.forEach(([name, a], i) => {
    for (const [other, b] of shots.slice(i + 1)) {
      const { n } = difference(a, b);
      if (!(name + other).replace(/nothing( in Backcountry)?/g, "")) continue;
      assert.ok(n > 120, `${name} and ${other} differ in ${n} pixels`);
    }
  });
  assert.deepEqual(ui.errors, []);
});

test("on a phone, one stake after the other opens without closing a card first", async (t) => {
  const ui = await openPage(t, PHONE),
    [near, far] = [
      [-60, 460],
      [50, 330],
    ];
  await ui.mount({
    notes: [
      noteAt(near),
      noteAt(far, { id: "other", title: "Wind hold", body: "Gusts." }),
    ],
  });
  await ui.tap(onStake(onScreen(near, SOUTH, PHONE)));
  assert.match(await ui.card(), /Powder stash/);
  // The card takes the lower part, so the picture moves up by 19%.
  const [x, y] = onStake(onScreen(far, SOUTH, PHONE));
  await ui.tap([x, y - 0.19 * PHONE.height]);
  assert.match(await ui.card(), /Wind hold/);
  assert.deepEqual(ui.errors, []);
});

test("names make room for the plank of a stake that opens", async (t) => {
  const ui = await openPage(t),
    view = { name: "Far", target: [0, 0], eye: [0, 2100, 2100] },
    place = [0, 500],
    title = "A note with quite a long name",
    lodge = { id: "near", name: "South Lodge", point: [235, 500] },
    shows = () =>
      ui
        .$("#labels > *")
        .filter({ hasText: "South Lodge" })
        .evaluate((el) => el.checkVisibility({ visibilityProperty: true }));
  await ui.mount({
    views: [view],
    notes: [noteAt(place, { title })],
    places: { lodges: [lodge], places: [], buildings: [] },
    layers: { places: true },
  });
  assert.ok(await shows(), "there is room beside a folded plank");
  await ui.page.mouse.move(...onStake(onScreen(place, view, DESKTOP)));
  await ui.settle();
  assert.match(await ui.card(), /quite a long name/);
  assert.ok(!(await shows()), "the plank takes that room");
  assert.deepEqual(ui.errors, []);
});

test("more notes than one column of lettering holds all keep their names", async (t) => {
  const ui = await openPage(t),
    place = [0, 420],
    far = (i) =>
      noteAt([-1500 + 20 * i, 1900], { id: "far" + i, title: "Far " + i });
  // Only the last one is in view.
  const crowd = Array.from({ length: 139 }, (_, i) => far(i));
  await ui.mount({ notes: [noteAt(place)] });
  const alone = await ui.mountain("one note");
  await ui.mount({ notes: [...crowd, noteAt(place)] });
  const { n } = difference(alone, await ui.mountain("the last of many"));
  assert.ok(n < 15, `${n} pixels differ`);
  assert.deepEqual(ui.errors, []);
});

test("exits stand on the mountain only while Backcountry shows them", async (t) => {
  const ui = await openPage(t),
    place = [60, 420],
    at = onStake(onScreen(place, SOUTH, DESKTOP));
  await ui.mount({
    exits: [
      { id: "gate", name: "North gate", kind: "exit", point: place, featured: true },
    ],
  }); // prettier-ignore
  await ui.tap(at);
  assert.doesNotMatch(await ui.card(), /North gate/);
  await ui.page.evaluate(() => map.set({ layers: { backcountry: true } }));
  await ui.settle();
  await ui.tap(at);
  assert.match(await ui.card(), /Boundary exit[\s\S]*North gate/i);
  assert.deepEqual(ui.errors, []);
});

test("a stake keeps a readable size from afar and is no giant close up", async (t) => {
  const ui = await openPage(t),
    place = [0, 420],
    tall = async (distance) => {
      const views = [
        {
          name: "Look",
          target: place,
          eye: [0, distance * 0.5, distance * 0.87],
        },
      ];
      await ui.mount({ views });
      const bare = await ui.mountain("bare from " + distance);
      await ui.mount({ views, notes: [noteAt(place)] });
      const { data, width } = await ui.mountain("a stake from " + distance);
      let top = Infinity,
        bottom = 0;
      for (let i = 0; i < data.length; i += 4) {
        if ([0, 1, 2].every((k) => Math.abs(data[i + k] - bare.data[i + k]) < 25))
          continue; // prettier-ignore
        if (Math.abs(((i / 4) % width) - width / 2) > 60) continue;
        const row = Math.floor(i / 4 / width);
        top = Math.min(top, row);
        bottom = Math.max(bottom, row);
      }
      return bottom - top;
    };
  const [close, middle, far] = [
    await tall(70),
    await tall(900),
    await tall(5000),
  ];
  for (const [name, pixels] of Object.entries({ middle, far }))
    assert.ok(pixels > 22 && pixels < 90, `${name}: ${pixels} px`);
  assert.ok(close >= middle && close < 260, `close: ${close} px`);
  assert.ok(far <= middle, `${far} px far away, and ${middle} px nearer`);
  assert.deepEqual(ui.errors, []);
});

for (const [device, size] of [
  ["a computer", DESKTOP],
  ["a phone", PHONE],
])
  test(`a dropped note is planted at once on ${device}`, async (t) => {
    const ui = await openPage(t, size),
      { page } = ui,
      at = [size.width / 2, size.height * 0.55];
    await ui.mount();
    const bare = await ui.mountain("before a drop");
    if (size.touch) await ui.click("Layers");
    await ui.click("Drop personal note");
    await ui.tap(at);
    const dialog = page.getByRole("dialog", { name: "Add personal note" });
    await dialog.getByLabel("Title").fill("Meet here");
    await dialog.getByRole("textbox", { name: "Note" }).fill("At noon.");
    await ui.click("Save note");
    assert.match(await ui.card(), /personal note[\s\S]*Meet here/i);
    await ui.click("Dismiss");
    const seen = difference(bare, await ui.mountain(`a drop on ${device}`));
    assert.ok(seen.n > 250, `${seen.n} pixels`);
    assert.ok(Math.abs(seen.x - at[0]) < 30, `${seen.x} is over ${at[0]}`);
    assert.ok(seen.y < at[1] && seen.y > at[1] - 90, `${seen.y} on ${at[1]}`);
    await ui.tap(onStake(at));
    assert.match(await ui.card(), /Meet here/);
    assert.deepEqual(ui.errors, []);
  });

for (const [device, size] of [
  ["a computer", DESKTOP],
  ["a phone", PHONE],
])
  test(`a personal note and its stake change and go together on ${device}`, async (t) => {
    const ui = await openPage(t, size),
      { page } = ui,
      at = [size.width / 2, size.height * 0.55],
      dialog = page.locator("#editor"),
      /** Opens the map in a fresh page, with what the browser stored. */
      reload = async () => {
        await page.reload();
        await page.waitForFunction(() => window.mountSkiMap);
        await ui.mount();
      };
    await ui.mount();
    const bare = await ui.mountain("before a note");
    if (size.touch) await ui.click("Layers");
    await ui.click("Drop personal note");
    await ui.tap(at);
    await dialog.getByLabel("Title").fill("Meet");
    await dialog.getByRole("textbox", { name: "Note" }).fill("At noon.");
    await ui.click("Save note");
    await ui.click("Dismiss");
    const short = difference(bare, await ui.mountain(`a note on ${device}`));
    assert.ok(short.n > 250, `${short.n} pixels`);

    await ui.tap(onStake(at));
    await ui.click("Edit");
    assert.equal(await dialog.getByLabel("Title").inputValue(), "Meet");
    await dialog.getByLabel("Title").fill("Meet at the old fire tower");
    await ui.click("Save note");
    assert.match(await ui.card(), /Meet at the old fire tower/);
    await ui.click("Dismiss");
    for (const when of ["at once", "after a reload"]) {
      const long = difference(bare, await ui.mountain(`edited ${when}`));
      assert.ok(long.wide > short.wide + 20, `${long.wide} px wide ${when}`);
      assert.ok(Math.abs(long.x - at[0]) < 30, `${long.x} over ${at[0]}`);
      if (when === "at once") await reload();
    }

    await ui.tap(onStake(at));
    await ui.click("Delete");
    await ui.click("Cancel");
    assert.equal(await page.locator("#feature :focus").innerText(), "Delete");
    assert.match(await ui.card(), /Meet at the old fire tower/);
    await ui.click("Delete");
    await ui.click("Confirm delete");
    for (const when of ["at once", "after a reload"]) {
      assert.equal(await ui.card(), "");
      if (when === "at once")
        assert.ok(await page.locator("#map:focus").count(), "keys still work");
      const left = difference(bare, await ui.mountain(`deleted ${when}`));
      assert.ok(left.n < 10, `${left.n} pixels are left ${when}`);
      await ui.tap(onStake(at));
      assert.doesNotMatch(await ui.card(), /fire tower/);
      if (when === "at once") await reload();
    }
    assert.deepEqual(ui.errors, []);
  });

test("the flat map changes and removes the mark of a personal note", async (t) => {
  const ui = await openPage(t, { width: 1100, height: 800 }),
    { page, $ } = ui,
    marks = $("#markers .userPin");
  await ui.mount({ renderer: "2d" });
  await ui.click("Drop personal note");
  await page.mouse.click(550, 440);
  await page.locator("#editor [name=title]").fill("Meet here");
  await page.locator("#editor [name=body]").fill("At noon.");
  await ui.click("Save note");
  await ui.click("Edit");
  await page.locator("#editor [name=title]").fill("Meet there");
  await ui.click("Save note");
  assert.deepEqual(await marks.allInnerTexts(), ["Meet there"]);
  await ui.click("Delete");
  await ui.click("Confirm delete");
  assert.equal(await marks.count(), 0);
  assert.equal(await ui.card(), "");
  assert.deepEqual(ui.errors, []);
});

test("a pinch on the name of a place zooms the map and not the page", async (t) => {
  const ui = await openPage(t, PHONE),
    { page, $ } = ui,
    label = (name) => $("#labels > *").filter({ hasText: name }),
    cdp = await page.context().newCDPSession(page);
  await ui.mount({
    views: [{ name: "High", target: [0, 500], eye: [0, 1500, 1500] }],
    layers: { places: true },
    places: {
      lodges: [
        { id: "south", name: "South Lodge", point: [0, 700] },
        { id: "north", name: "North Lodge", point: [0, 350] },
      ],
      places: [],
      buildings: [],
    },
  });
  const middle = async (name) => {
    assert.ok(await label(name).isVisible(), name);
    const { x, y, width, height } = await label(name).boundingBox();
    return [x + width / 2, y + height / 2];
  };
  const apart = async () => {
    const [[a, b], [c, d]] = [
      await middle("North Lodge"),
      await middle("South Lodge"),
    ];
    return Math.hypot(a - c, b - d);
  };
  /** Moves two fingers apart, each along `way` from its own start. */
  const pinch = async (starts, way) => {
    const touch = (type, points) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: points.map(([x, y], id) => ({ id, x, y })),
      });
    await touch("touchStart", starts);
    for (let d = 5; d <= 50; d += 5) {
      const moved = starts.map(([x, y], i) => [
        x + (i ? d : -d) * way[0],
        y + (i ? d : -d) * way[1],
      ]);
      await touch("touchMove", moved);
      await ui.settle();
    }
    await touch("touchEnd", []);
    await ui.rest();
  };
  for (const where of ["both fingers on it", "one finger on it"]) {
    await page.evaluate(() => map.camera(0));
    await ui.rest();
    const before = await apart(),
      [x, y] = await middle("South Lodge");
    if (where.startsWith("both"))
      await pinch([[x - 20, y], [x + 20, y]], [1, 0]); // prettier-ignore
    else await pinch([[x, y], [x, y + 100]], [0, 1]); // prettier-ignore
    assert.equal(await page.evaluate(() => visualViewport.scale), 1, where);
    const zoomed = (await apart()) / before;
    assert.ok(zoomed > 1.4, `${where}: ${zoomed} times as far apart`);
    assert.ok(await $("#lodge").isHidden(), `${where} opens nothing`);
  }
  // A finger that slides off a name turns the map, and one that shakes taps.
  const slide = async (way) => {
    const [x, y] = await middle("South Lodge");
    for (const [type, d] of [
      ["touchStart", 0],
      ["touchMove", way / 2],
      ["touchMove", way],
      ["touchEnd"],
    ])
      await cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: d === undefined ? [] : [{ x: x + d, y }],
      });
    await ui.rest();
  };
  await page.evaluate(() => map.camera(0));
  await ui.rest();
  const ahead = await ui.mountain("before a slide");
  await slide(60);
  const turned = difference(ahead, await ui.mountain("after a slide"));
  assert.ok(turned.n > 3000, `${turned.n} pixels changed`);
  assert.ok(await $("#lodge").isHidden(), "a slide opens nothing");
  await slide(12);
  await $("#lodge").waitFor({ state: "visible" });
  await ui.click("Close lodge");
  await page.evaluate(() => map.camera(0));
  await ui.rest();
  await page.touchscreen.tap(...(await middle("South Lodge")));
  await $("#lodge").waitFor({ state: "visible" });
  assert.match(await $("#lodge").innerText(), /South Lodge/);
  assert.deepEqual(ui.errors, []);
});

test("no name shows for a place that the mountain hides", async (t) => {
  const ui = await openPage(t),
    lodge = (id, name, point) => ({ id, name, point }),
    place = (id, name, kind, point) => ({ id, name, kind, point });
  const parts = {
    places: {
      lodges: [
        lodge("near", "South Lodge", [120, 620]),
        lodge("far", "North Lodge", [-230, -690]),
      ],
      places: [
        place("top", "Testberg Peak", "peak", [0, 0]),
        place("knob", "North Knob", "peak", [-150, -560]),
        place("soup", "North Kitchen", "food", [-20, -700]),
      ],
      buildings: [],
    },
    lifts: [
      {
        ...resort().lifts.features.find((l) => l.label),
        path: [
          [190, -520],
          [100, -480],
          [10, -440],
        ],
      },
    ],
    layers: { places: true, lifts: true },
  };
  const views = [SOUTH, NORTH].map((v) => ({ ...v, labels: ["cabin"] })),
    labels = () =>
      ui.$("#labels").evaluate((el) =>
        [...el.children]
          .filter((l) => l.checkVisibility({ visibilityProperty: true }))
          .map((l) => l.textContent.trim().replace(/ ·.*/, ""))
          .sort(),
      );
  await ui.mount({ ...parts, views });
  await ui.page.screenshot(proof ? { path: proof + "/names-south.png" } : {});
  // The summit stands on the skyline, and its own crest does not hide it.
  assert.deepEqual(await labels(), ["South Lodge", "Testberg Peak"]);
  await ui.page.evaluate(() => map.camera("North"));
  await ui.settle();
  await ui.page.screenshot(proof ? { path: proof + "/names-north.png" } : {});
  assert.deepEqual(await labels(), [
    "North Kitchen",
    "North Knob",
    "North Lodge",
    "Testberg Peak",
    "Valley",
  ]);
  // Nothing hides a place on the flat map.
  const whole = { name: "All", target: [0, 0], eye: [0, 2600, 10] };
  await ui.mount({ ...parts, views: [whole], renderer: "2d" });
  assert.ok((await labels()).includes("North Knob"));
  assert.deepEqual(ui.errors, []);
});

/** Puts the visitor at a place of the invented resort. */
async function stand(ui, place, change = {}) {
  const context = ui.page.context(),
    [latitude, longitude] = locate(place);
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude, longitude, accuracy: 40, ...change });
} // prettier-ignore

for (const [device, size] of [
  ["a computer", DESKTOP],
  ["a phone", PHONE],
])
  test(`the visitor stands on the snow, and the mountain can hide them, on ${device}`, async (t) => {
    const ui = await openPage(t, size),
      { page } = ui,
      me = page.getByRole("button", { name: "My location" }),
      from = async (view, name) => {
        await page.evaluate((name) => map.camera(name), view);
        return ui.mountain(`visitor ${name} ${device}`);
      };
    await stand(ui, [60, 420]);
    await ui.mount({ views: [SOUTH, NORTH] });
    const away = await from("North", "nobody behind"),
      bare = await from("South", "nobody");
    assert.equal(visitorDot(bare).n, 0);
    await me.click();
    await page.waitForFunction(() => {
      const { shadowRoot } = document.querySelector("#host").firstElementChild;
      return shadowRoot.querySelector("#locating").hidden;
    });
    const here = await from("South", "in front"),
      dot = visitorDot(here),
      [x, y] = onScreen([60, 420], SOUTH, size);
    assert.ok(dot.n > 30, `${dot.n} pixels of the dot`);
    assert.ok(Math.hypot(dot.x - x, dot.y - y) < 6, `${dot.x}, ${dot.y}`);
    // The circle around them is as wide as the device is unsure, 40 m each way.
    const edge = onScreen([100, 420], SOUTH, size)[0] - x;
    assert.ok(
      difference(bare, here).wide > 1.6 * edge,
      `${difference(bare, here).wide} px wide for ${edge} each way`,
    );
    const behind = difference(away, await from("North", "behind"));
    assert.ok(behind.n < 10, `${behind.n} pixels show through the mountain`);
    // On the way, the dot goes to the new place.
    await stand(ui, [-80, -450]);
    const [u, v] = onScreen([-80, -450], NORTH, size);
    for (let tries = 20; ; tries--) {
      const there = visitorDot(await from("North", "moved"));
      if (Math.hypot(there.x - u, there.y - v) < 6) break;
      assert.ok(tries, `the dot is at ${there.x}, ${there.y}`);
      await page.waitForTimeout(100);
    }
    await me.click();
    assert.equal(visitorDot(await from("North", "gone")).n, 0);
    assert.deepEqual(ui.errors, []);
  });

test("the snow keeps its color around a visitor who is behind the eye", async (t) => {
  const ui = await openPage(t),
    { page } = ui,
    // The eye stands 130 m north of them, and looks north.
    close = { name: "Close", target: [0, 300], eye: [0, 60, 120] };
  await stand(ui, [0, 550], { accuracy: 400 });
  await ui.mount({ views: [close, SOUTH] });
  const bare = await ui.mountain("nobody behind the eye");
  await page.getByRole("button", { name: "My location" }).click();
  await page.evaluate(() => map.camera("South"));
  for (let i = 0; !visitorDot(await ui.mountain("wide circle")).n; i++) {
    assert.ok(i < 50, "the dot shows");
    await page.waitForTimeout(100);
  }
  await page.evaluate(() => map.camera("Close"));
  const inside = await ui.mountain("behind the eye");
  // The light blue of the circle, and nothing stronger than that.
  const middle = (350 * inside.width + 500) * 4,
    change = [0, 1, 2].map((k) =>
      Math.abs(inside.data[middle + k] - bare.data[middle + k]),
    );
  assert.ok(Math.max(...change) < 60, change.join());
  assert.deepEqual(ui.errors, []);
});

test("the flat map keeps its own marks for notes, the visitor and the chosen place", async (t) => {
  const ui = await openPage(t, { width: 1100, height: 800 }),
    { page, $ } = ui;
  await stand(ui, [60, 420]);
  await ui.mount({
    renderer: "2d",
    notes: [noteAt([60, 420])],
    places: { lodges: [], places: [], buildings: [] },
  });
  const pin = $("#markers button").filter({ hasText: "Powder stash" });
  await pin.click();
  assert.match(await ui.card(), /Powder stash/);
  await ui.click("Dismiss");
  await page.mouse.click(430, 330);
  assert.ok(await $("#cursor").isVisible());
  await page.getByRole("button", { name: "My location" }).click();
  await $("#me .dot").waitFor({ state: "visible" });
  assert.ok(await $("#me .reach").isVisible());
  assert.deepEqual(ui.errors, []);
});

test("a tap marks its place on the snow, where the mark stays when the map turns", async (t) => {
  const ui = await openPage(t, PHONE),
    place = [60, 420],
    aside = { name: "Aside", target: [0, 500], eye: [600, 120, 670] },
    // The same distance and height, from the south.
    south = { ...aside, eye: [0, 120, Math.hypot(600, 670)] },
    at = onScreen(place, aside, PHONE);
  await ui.mount({ views: [aside] });
  const bare = await ui.mountain("no ring");
  await ui.tap(at);
  const seen = difference(bare, await ui.mountain("a ring"));
  assert.ok(seen.n > 25 && seen.n < 1500, `${seen.n} pixels`);
  assert.ok(Math.hypot(seen.x - at[0], seen.y - at[1]) < 8);
  await ui.click("Face north");
  const turned = await ui.mountain("a ring from the south");
  await ui.page.keyboard.press("Escape");
  const moved = difference(turned, await ui.mountain("no ring again")),
    [x, y] = onScreen(place, south, PHONE);
  assert.ok(moved.n > 15, `${moved.n} pixels`);
  assert.ok(Math.hypot(x - at[0], y - at[1]) > 20, "the map turned");
  assert.ok(
    Math.hypot(moved.x - x, moved.y - y) < 10,
    `${moved.x}, ${moved.y} and not ${x}, ${y}`,
  );
  assert.deepEqual(ui.errors, []);
});

test("marks change without drawing the ground again, and then the map rests", async (t) => {
  const ui = await openPage(t),
    { page } = ui,
    place = [60, 420],
    [x, y] = onStake(onScreen(place, SOUTH, DESKTOP));
  await stand(ui, [-120, 420]);
  await ui.mount({ notes: [noteAt(place)] });
  await page.getByRole("button", { name: "My location" }).click();
  await page.waitForTimeout(600);
  await page.evaluate(() => map.camera(0));
  await ui.rest();
  const during = async (act) => {
    const count = () =>
      page.evaluate(() => [window.__probe.draws, window.__probe.triangles]);
    const [draws, triangles] = await count();
    await act();
    await ui.rest();
    const [d, n] = await count();
    return { draws: d - draws, triangles: n - triangles };
  };
  const ground = await during(() =>
    page.evaluate(() => window.dispatchEvent(new Event("blur"))),
  );
  assert.ok(ground.triangles > 20000, `${ground.triangles} in the ground`);
  for (const [what, act] of [
    ["the ring", () => page.mouse.move(x - 200, y + 20)],
    ["a stake", () => page.mouse.move(x, y)],
    [
      "the visitor",
      async () => {
        const before = await page.evaluate(() => window.__probe.draws);
        await stand(ui, [-180, 400]);
        await page.waitForFunction((n) => window.__probe.draws > n, before);
      },
    ],
  ]) {
    const { draws, triangles } = await during(act);
    assert.ok(draws > 0, what + " changes the picture");
    assert.ok(
      triangles < ground.triangles / 5,
      `${what} drew ${triangles} of ${ground.triangles} triangles`,
    );
  }
  assert.deepEqual(ui.errors, []);
});

const mapsLink = 'a[href^="https://www.google.com/maps/search/"]';
const visits = (ui) => ui.page.evaluate(() => villageVisits);
async function switchVillage(ui) {
  await ui.click("Layers");
  await ui.page.getByRole("switch", { name: "Village" }).click();
  await ui.click("Layers");
  await ui.rest();
}

for (const [device, size] of [
  ["a computer", DESKTOP],
  ["a phone", PHONE],
])
  test(`places in town load once somebody wants them, and stand on the mountain on ${device}`, async (t) => {
    const ui = await openPage(t, size),
      place = [60, 420],
      [x, y] = onScreen(place, SOUTH, size);
    await ui.mount({
      village: [
        town({ at: place, url: "https://cup.example/", hours: "Mo-Su 07:00" }),
      ],
    });
    assert.equal(await visits(ui), 0, "an open map asks for nothing");
    const bare = await ui.mountain(`no village on ${device}`);
    await switchVillage(ui);
    assert.equal(await visits(ui), 1);
    const seen = difference(bare, await ui.mountain(`a village on ${device}`));
    assert.ok(seen.n > 250, `${seen.n} pixels of the mountain changed`);
    assert.ok(Math.abs(seen.x - x) < 30, `${seen.x} is over ${x}`);
    assert.ok(seen.y < y && seen.y > y - 90, `${seen.y} stands on ${y}`);
    await ui.tap(onStake([x, y]));
    const card = await ui.card();
    assert.match(card, /cafe[\s\S]*First Cup[\s\S]*Mo-Su 07:00/i);
    assert.match(card, /OpenStreetMap/);
    const link = ui.$("#feature " + mapsLink);
    assert.equal(
      new URL(await link.getAttribute("href")).searchParams.get("query"),
      locate(place)
        .map((v) => +v.toFixed(6))
        .join(),
    );
    assert.equal(await link.getAttribute("target"), "_blank");
    assert.equal(await link.getAttribute("rel"), "noopener noreferrer");
    await ui.page.keyboard.press("Escape");
    await switchVillage(ui);
    await ui.rest();
    const gone = difference(bare, await ui.mountain("the village is off"));
    assert.ok(gone.n < 10, `${gone.n} pixels stay`);
    await switchVillage(ui);
    assert.equal(await visits(ui), 1, "the map keeps what it got");
    assert.deepEqual(ui.errors, []);
  });

test("the mountain hides a place in town behind it", async (t) => {
  const ui = await openPage(t),
    place = [0, -700],
    layers = { village: true };
  await ui.mount({ village: [town()], layers });
  const bare = await ui.whole();
  await ui.mount({ village: [town({ at: place })], layers });
  assert.equal(await visits(ui), 1);
  const { n } = difference(bare, await ui.whole());
  assert.ok(n < 10, `${n} pixels show through or float over the mountain`);
  await ui.tap(onStake(onScreen(place, SOUTH, DESKTOP)));
  assert.doesNotMatch(await ui.card(), /First Cup/);
  assert.deepEqual(ui.errors, []);
});

test("Find loads the village on request, and a place opens from there", async (t) => {
  const ui = await openPage(t);
  await ui.mount({
    village: [
      town(
        { at: [-200, 460], name: "Pho House", kind: "Pub" },
        { at: [60, 420], kind: "Restaurant" },
      ),
    ],
  });
  await ui.click("Find");
  assert.equal(await visits(ui), 0);
  await ui.page.getByRole("button", { name: /Load village places/ }).click();
  await ui.$("#results").filter({ hasText: "Pho House" }).waitFor();
  await ui.$("#search input").fill("restaurant");
  assert.deepEqual(
    await ui.$("#results button").allInnerTexts(),
    ["First Cup\nRestaurant", "Pho House\nPub"],
    "what is called a restaurant comes before other food",
  );
  await ui.$("#results button").filter({ hasText: "First Cup" }).click();
  assert.equal(await visits(ui), 1);
  await ui.rest();
  assert.match(await ui.card(), /First Cup/);
  await ui.click("Layers");
  assert.ok(
    await ui.page.getByRole("switch", { name: "Village" }).isChecked(),
    "its layer is on, or its stake would be missing",
  );
  assert.deepEqual(ui.errors, []);
});

test("Find says when a village has no places", async (t) => {
  const ui = await openPage(t);
  await ui.mount({ village: [town()] });
  await ui.click("Find");
  await ui.page.getByRole("button", { name: /Load village places/ }).click();
  await ui
    .$("#results")
    .filter({ hasText: /no places/i })
    .waitFor();
  assert.deepEqual(ui.errors, []);
});

test("of two places at one spot the first stands there, and the other once it is chosen", async (t) => {
  const ui = await openPage(t),
    first = { at: [60, 420], name: "First Cup" },
    second = { at: [64, 420], name: "Second Cup", category: "parking" },
    layers = { village: true },
    shoot = async (places, name) => {
      await ui.mount({ village: [town(...places)], layers });
      return ui.mountain(name);
    };
  const alone = await shoot([first], "one place"),
    both = await shoot([first, second], "two places at one spot"),
    { n } = difference(alone, both);
  assert.ok(n < 10, `${n} pixels of the second place show`);
  await ui.click("Find");
  await ui.$("#results button").filter({ hasText: "Second Cup" }).click();
  await ui.rest();
  assert.match(await ui.card(), /Second Cup/);
  await ui.page.keyboard.press("Escape");
  const chosen = await ui.page.evaluate(() => map.camera("South"));
  assert.ok(chosen);
  await ui.rest();
  const back = difference(both, await ui.mountain("the first place again"));
  assert.ok(back.n < 10, `${back.n} pixels changed`);
  assert.deepEqual(ui.errors, []);
});

test("a map that closes while the village loads leaves nothing behind", async (t) => {
  const ui = await openPage(t);
  await ui.mount();
  await ui.page.evaluate(async () => {
    map.destroy();
    let answer;
    window.map = mountSkiMap(document.querySelector("#host"), resort(), {
      savedLayers: { village: true },
      village: () => new Promise((resolve) => (answer = resolve)),
    });
    await map.ready;
    map.destroy();
    answer({ places: [] });
    await new Promise((r) => setTimeout(r, 200));
  });
  assert.equal(await ui.page.evaluate(() => host.childElementCount), 0);
  assert.deepEqual(ui.errors, []);
});

test("a village that is out of reach says so, and the next try can work", async (t) => {
  const ui = await openPage(t);
  await ui.mount({ village: [null, town({ at: [60, 420] })] });
  await ui.click("Layers");
  const layer = ui.page.getByRole("switch", { name: "Village" }),
    message = ui.$("#villageNote");
  await layer.click();
  await message.filter({ hasText: /again/ }).waitFor();
  assert.equal(await layer.isChecked(), false);
  await layer.click();
  await message.filter({ hasText: /1 place/ }).waitFor();
  assert.ok(await layer.isChecked());
  assert.deepEqual(ui.errors, []);
});

test("who switched the village on sees it on the next mountain too", async (t) => {
  const ui = await openPage(t);
  await ui.mount({
    village: [town({ at: [60, 420] })],
    savedLayers: { village: true },
  });
  assert.equal(await visits(ui), 1);
  await ui.tap(onStake(onScreen([60, 420], SOUTH, DESKTOP)));
  assert.match(await ui.card(), /First Cup/);
  assert.deepEqual(ui.errors, []);
});

test("a host without village places offers none", async (t) => {
  const ui = await openPage(t);
  await ui.mount();
  await ui.click("Layers");
  assert.equal(
    await ui.page.getByRole("switch", { name: "Village" }).count(),
    0,
  );
  await ui.click("Find");
  assert.doesNotMatch(await ui.$("#results").innerText(), /village/i);
});

test("the flat map shows places in town as buttons", async (t) => {
  const ui = await openPage(t);
  await ui.mount({
    renderer: "2d",
    village: [town({ at: [60, 420] })],
    layers: { village: true },
  });
  await ui.page.getByRole("button", { name: "First Cup" }).click();
  assert.match(await ui.card(), /cafe[\s\S]*First Cup/i);
  assert.equal(await ui.$("#feature " + mapsLink).count(), 1);
  await switchVillage(ui);
  assert.equal(
    await ui.page.getByRole("button", { name: "First Cup" }).count(),
    0,
  );
  assert.deepEqual(ui.errors, []);
});

for (const renderer of ["2d", undefined])
  test(`a village hides neither the summit nor a lodge beside it ${renderer ? "on the flat map" : "in 3D"}`, async (t) => {
    const ui = await openPage(t),
      view = { name: "Far", target: [0, 0], eye: [0, 2100, 2100] },
      shows = (name) =>
        ui
          .$("#labels > *")
          .filter({ hasText: name })
          .evaluate((el) => el.checkVisibility({ visibilityProperty: true }));
    await ui.mount({
      renderer,
      views: [view],
      places: {
        lodges: [{ id: "near", name: "South Lodge", point: [235, 500] }],
        places: [
          { id: "top", kind: "peak", name: "High Point", point: [0, 0] },
        ],
        buildings: [],
      },
      layers: { places: true, village: true },
      village: [
        town(
          { at: [245, 505] },
          ...Array.from({ length: 12 }, (_, i) => ({
            at: [-1100 + 200 * i, 800],
          })),
        ),
      ],
    });
    for (const name of ["High Point", "South Lodge"])
      assert.ok(await shows(name), name);
    assert.deepEqual(ui.errors, []);
  });

test("the card of every lodge, restaurant and patrol leads to Google Maps, and that of a peak does not", async (t) => {
  const ui = await openPage(t),
    place = (kind, name, z) => ({ id: kind, kind, name, point: [200, z] });
  await ui.mount({
    places: {
      lodges: [{ id: "lodge", name: "South Lodge", point: [235, 500] }],
      places: [
        place("food", "The Ladle", 600),
        place("patrol", "Patrol Hut", 700),
        place("peak", "High Point", 0),
      ],
      buildings: [],
    },
  });
  for (const [id, point] of [
    ["lodge", [235, 500]],
    ["food", [200, 600]],
    ["patrol", [200, 700]],
  ]) {
    assert.ok(await ui.page.evaluate((id) => map.select(id), id));
    const url = await ui
        .$(`:is(#feature, #lodge) ${mapsLink}:visible`)
        .getAttribute("href"),
      [lat, lon] = new URL(url).searchParams
        .get("query")
        .split(",")
        .map(Number),
      [north, east] = locate(point);
    assert.ok(Math.hypot(lat - north, lon - east) < 1e-5, id);
  }
  await ui.page.evaluate(() => map.select("peak"));
  assert.match(await ui.card(), /High Point/);
  assert.equal(await ui.$(mapsLink + ":visible").count(), 0);
  assert.deepEqual(ui.errors, []);
});
