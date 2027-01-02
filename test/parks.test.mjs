import "./park-ops.mjs";
import "./park-osm.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { Window } from "happy-dom";
import { Group, Scene, Vector3 } from "three";
import { hud } from "../engine/hud.js";
import { notebook } from "../engine/notes.js";
import { createPack } from "../engine/pack.js";
import { validatePack } from "../pipeline/lib/validate.mjs";
import { resort } from "./fixtures/resort.mjs";

test("drop a typed feature, confirm its location, then mark it reshaped after reload", (t) => {
  const window = new Window({ url: "https://example.org" });
  for (const name of ["window", "document", "FormData"]) {
    const before = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, {
      value: window[name],
      configurable: true,
    });
    t.after(() =>
      before
        ? Object.defineProperty(globalThis, name, before)
        : delete globalThis[name],
    );
  }
  const raw = resort(),
    pack = createPack(raw);
  document.body.innerHTML = hud(pack.mountain, {}, 1);
  const $ = (s) => document.querySelector(s);
  let pin;
  const open = () =>
    notebook({
      pack,
      ui: { $, signal: new AbortController().signal },
      onSave: (f) => (pin = f),
    });
  const book = open();
  const point = [22.3, -41.7];
  book.drop(point);
  const category = $("#editor select[name=category]");
  category.value = "park";
  category.dispatchEvent(new window.Event("change"));
  const feature = $("#editor select[name=feature]");
  assert.ok(feature && !feature.disabled);
  assert.deepEqual(
    [...feature.options].map((o) => o.textContent),
    [
      "Small Jump",
      "Medium Jump",
      "Large Jump",
      "Box",
      "Rail",
      "Tube",
      "Halfpipe",
      "Wallride",
    ],
  );
  feature.value = "rail";
  $("#editor [type=submit]").click();
  assert.deepEqual(pin.coordinates, pack.locate(...point));
  assert.ok(Math.hypot(pin.x - point[0], pin.z - point[1]) < 0.1);
  const key = "open-ski-maps:" + pack.mountain.id + ":notes";
  for (const [label, status] of [
    ["Still here", "present"],
    ["Reshaped", "reshaped"],
  ]) {
    const restored = open(),
      host = document.createElement("section");
    restored.attach(
      host,
      restored.pins().find((p) => p.id === pin.id),
    );
    [...host.querySelectorAll("button")]
      .find((b) => b.textContent === label)
      .click();
    const notes = JSON.parse(window.localStorage.getItem(key));
    assert.equal(notes.length, 1);
    assert.equal(notes[0].feature, "rail");
    assert.equal(notes[0].freshness, status);
    assert.ok(Number.isFinite(Date.parse(notes[0].checkedAt)));
    assert.deepEqual(validatePack({ ...raw, notes }), []);
    assert.ok(
      validatePack({ ...raw, notes: [{ ...notes[0], feature: "unknown" }] })
        .length,
    );
    assert.deepEqual(
      open()
        .pins()
        .find((p) => p.id === pin.id).coordinates,
      pack.locate(...point),
    );
  }
});

test("only nearby live-open park runs and pipes get models, never boundaries or unreported runs", async () => {
  const { parks } = await import("../engine/parks.js");
  const pack = createPack(resort());
  const line = {
    type: "trail",
    park: true,
    path: [
      [0, 0],
      [0, 100],
      [15, 200],
    ],
  };
  pack.trails = [
    { ...line, id: "park" },
    { ...line, id: "pipe", halfpipe: true },
    {
      ...line,
      id: "area",
      area: true,
      path: [
        [0, 0],
        [0, 100],
        [100, 100],
        [0, 0],
      ],
    },
  ];
  const scene = new Scene(),
    update = parks(scene, pack, () => 0);
  const count = (range = 120, previous = false, x = 0) => {
    update(new Vector3(x, range, 60), range, previous);
    let n = 0;
    scene.traverseVisible((o) => {
      if (o.isMesh) n += o.count ?? 1;
    });
    return n;
  };
  assert.equal(count(), 0);
  const now = new Date();
  const report = (closedTrails, unreportedTrails = [], age = 0) =>
    pack.ops.use(
      {
        fetchedAt: new Date(+now - age).toISOString(),
        today: {
          lifts: {},
          closedTrails,
          unreportedTrails,
          openParks: pack.trails
            .map((f) => f.id)
            .filter(
              (id) =>
                !closedTrails.includes(id) && !unreportedTrails.includes(id),
            ),
        },
      },
      now,
    );
  pack.ops.use(
    { fetchedAt: now.toISOString(), today: { lifts: {}, closedTrails: [] } },
    now,
  );
  assert.equal(count(), 0);
  report(["park", "pipe"]);
  assert.equal(count(), 0);
  report(["park"], ["pipe"]);
  assert.equal(count(), 0);
  report(["pipe"]);
  assert.ok(count() >= 3);
  assert.equal(count(3500), 0);
  assert.equal(count(120, false, 4000), 0);
  assert.equal(count(120, true), 0);
  report(["park"]);
  assert.ok(count() > 0);
  report([], [], 13 * 3600000);
  assert.equal(count(), 0);
});

test("park features cast shadows while they are open, from wherever the map is seen", async () => {
  const { parks } = await import("../engine/parks.js");
  const pack = createPack(resort());
  const line = {
    type: "trail",
    park: true,
    path: [
      [0, 0],
      [0, 200],
    ],
  };
  pack.trails = [
    { ...line, id: "park" },
    { ...line, id: "pipe", halfpipe: true },
  ];
  const casters = new Group();
  let redrawn = 0;
  const update = parks(new Scene(), pack, () => 0, {
    casters,
    relight: () => redrawn++,
  });
  const cast = (range) => {
    redrawn = 0;
    update(new Vector3(0, range, 60), range, false);
    let n = 0;
    casters.traverse((o) => (n += o.count ?? 0));
    return n;
  };
  assert.equal(cast(120), 0, "nobody said that they are open");
  const now = new Date();
  const report = (closedTrails) =>
    pack.ops.use(
      {
        fetchedAt: now.toISOString(),
        today: {
          lifts: {},
          closedTrails,
          unreportedTrails: [],
          openParks: ["park", "pipe"].filter(
            (id) => !closedTrails.includes(id),
          ),
        },
      },
      now,
    );
  report([]);
  const all = cast(120);
  assert.ok(all >= 4 && redrawn === 1);
  // Flying away and back changes no shadow, so none has to be drawn again.
  for (const range of [900, 4000, 120]) {
    assert.equal(cast(range), all);
    assert.equal(redrawn, 0);
  }
  report(["pipe"]);
  assert.equal(cast(120), all - 1);
  assert.equal(redrawn, 1);
  report(["park", "pipe"]);
  assert.equal(cast(120), 0);
  assert.equal(redrawn, 1);
});
test("a park close-up aims along the mapped line, including a two-point halfpipe", async () => {
  const { frameFeature } = await import("../engine/navigation.js");
  const { PerspectiveCamera } = await import("three");
  const run = {
    park: true,
    halfpipe: true,
    path: [
      [100, 0],
      [100, 200],
    ],
  };
  const [center, eye] = frameFeature(
    run,
    "Park",
    (x, z) => 100 - z / 4,
    new PerspectiveCamera(),
  );
  assert.equal(center.x, 100);
  assert.equal(center.z, 100);
  assert.ok(eye.distanceTo(center) < 250);
});

test("illustrations respect lift towers, community positions and reported zeroes", async () => {
  const { parks } = await import("../engine/parks.js");
  const pack = createPack(resort());
  pack.trails = [
    {
      type: "trail",
      park: true,
      id: "park",
      path: [
        [0, 0],
        [0, 50],
      ],
    },
  ];
  pack.lifts = [
    {
      path: [
        [0, 25],
        [0, 50],
      ],
    },
  ];
  pack.ops.use({
    fetchedAt: new Date().toISOString(),
    today: {
      lifts: {},
      closedTrails: [],
      unreportedTrails: [],
      openParks: ["park"],
    },
  });
  function visible(pins = []) {
    const scene = new Scene();
    parks(scene, pack, () => 0)(new Vector3(0, 100, 0), 100, false, pins);
    let seen = false;
    scene.traverseVisible((o) => {
      if (o.isMesh && o.count) seen = true;
    });
    return seen;
  }
  assert.ok(!visible());
  pack.lifts = [];
  assert.ok(visible());
  assert.ok(!visible([{ x: 0, z: 25 }]));
  pack.ops.use({
    fetchedAt: new Date().toISOString(),
    today: {
      lifts: {},
      closedTrails: [],
      unreportedTrails: [],
      openParks: ["park"],
      parkCounts: { park: { jumps: 0 } },
    },
  });
  assert.ok(!visible());
});
