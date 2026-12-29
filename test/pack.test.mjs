import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createPack,
  decodeGrid,
  encodeGrid,
  loadPack,
} from "../engine/pack.js";
import { writePack } from "../pipeline/lib/files.mjs";
import { validatePack } from "../pipeline/lib/validate.mjs";
import { resort } from "./fixtures/resort.mjs";

test("grids survive storage exactly, including cliffs, noise and several planes", () => {
  let seed = 7;
  const random = () => (seed = (Math.imul(seed, 48271) >>> 0) % 2147483647);
  const height = new Uint16Array(81 * 81).map((_, i) =>
    i % 81 > 40 ? 65535 - (random() % 9) : random() % 7,
  );
  assert.deepEqual(
    decodeGrid(encodeGrid(height, 81), { size: 81, type: "uint16" }),
    height,
  );
  const planes = new Uint8Array(2 * 50 * 50).map(() => random() % 256);
  assert.deepEqual(
    decodeGrid(encodeGrid(planes, 50), { size: 50, type: "uint8", planes: 2 }),
    planes,
  );
});
test("a truncated or mislabelled grid is refused instead of drawing broken terrain", () => {
  const bytes = encodeGrid(new Uint16Array(100), 10);
  assert.throws(() => decodeGrid(bytes, { size: 11, type: "uint16" }), /size/i);
  assert.throws(() =>
    decodeGrid(bytes.slice(0, 6), { size: 10, type: "uint16" }),
  );
});
test("the same mountain loads from a folder URL and from an object, base64 included", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "pack-"));
  t.after(() => rmSync(dir, { recursive: true }));
  writePack(dir, resort());
  const server = createServer((req, res) => {
    try {
      res.end(readFileSync(join(dir, req.url.split("?")[0])));
    } catch {
      res.writeHead(404).end();
    }
  }).listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise((r) => server.once("listening", r));
  const base = "http://127.0.0.1:" + server.address().port;
  const inline = resort();
  inline.grids = Object.fromEntries(
    Object.entries(inline.grids).map(([k, v]) => [
      k,
      Buffer.from(v).toString("base64"),
    ]),
  );
  for (const source of [base + "/", base, base + "/mountain.json", inline]) {
    const pack = await loadPack(source);
    assert.equal(pack.mountain.name, "Testberg");
    assert.equal(pack.trails.length, 6);
    assert.ok(Math.abs(pack.elevation(0, 0) - 850) < 1);
    assert.equal(pack.ops.closed(pack.find("old"), false), true);
  }
  rmSync(join(dir, "trails.json"));
  await assert.rejects(loadPack(base), /trails\.json/);
});
test("a mountain without operations, weather or notes still loads, with every lift open", async () => {
  const { operations, weather, ...raw } = resort({ notes: [] });
  const pack = await loadPack(raw);
  for (const lift of pack.lifts) {
    assert.equal(pack.ops.closed(lift, false), false);
    assert.equal(pack.ops.wait(lift, false), null);
  }
  assert.equal(pack.weather, null);
});
test("a future format version is refused with a clear message", async () => {
  const raw = resort();
  raw.mountain.version = 2;
  await assert.rejects(loadPack(raw), /version 2/);
});
test("elevation interpolates between nodes and height exaggerates around the mountain", () => {
  const pack = createPack(resort());
  const mid = (pack.elevation(100, 0) + pack.elevation(110, 0)) / 2;
  assert.ok(Math.abs(pack.elevation(105, 0) - mid) < 1e-6);
  const rise = (f) => f(0, 0) - f(1500, 1500);
  assert.ok(rise(pack.height) > rise(pack.elevation) * 1.3);
  assert.equal(pack.height(1e6, -1e6), pack.height(2000, -2000));
});
test("a dropped pin returns to the same spot after export", () => {
  const pack = createPack(resort());
  const [lat, lon] = pack.locate(96, 120);
  assert.ok(Math.abs(lat - (46 - 120 / 111100)) < 1e-6);
  assert.ok(Math.abs(lon - (-73 + 96 / 77300)) < 1e-6);
  assert.deepEqual(pack.project([lat, lon]), [96, 120]);
});

const broken = {
  "an unknown grade": [
    (p) => (p.trails.features[0].difficulty = "freeride"),
    /trails.*difficulty/s,
  ],
  "an unknown lift type": [
    (p) => (p.lifts.features[0].archetype = "rocket"),
    /lifts.*archetype/s,
  ],
  "a missing name": [(p) => delete p.mountain.name, /name/],
  "a misspelled property": [
    (p) => (p.lifts.features[0].seat = 4),
    /additional.*seat|seat.*additional/is,
  ],
  "a note about nothing": [(p) => (p.notes[0].targetId = "gone"), /n1.*gone/s],
  "a note on the wrong kind of feature": [
    (p) => (p.notes[0].targetType = "trail"),
    /n1/,
  ],
  "two features with one ID": [
    (p) => (p.trails.features[1].id = "t1"),
    /t1.*(twice|duplicate)/is,
  ],
  "status for a lift that does not exist": [
    (p) => (p.operations.today.lifts.ghost = { open: true }),
    /ghost/,
  ],
  "a run that leaves the terrain": [
    (p) => p.trails.features[0].path.push([9000, 0]),
    /t1.*(outside|leaves)/is,
  ],
  "a grid that does not match its size": [
    (p) => (p.mountain.terrain.dem.size = 301),
    /dem/,
  ],
  "a camera that favors a missing label": [
    (p) => (p.mountain.cameras[2].labels = ["nope"]),
    /nope/,
  ],
  "an elevation grid without a scale": [
    (p) => delete p.mountain.terrain.dem.scale,
    /scale/,
  ],
  "a made-up time zone": [(p) => (p.mountain.timezone = "Vermont"), /Vermont/],
  "a file outside the pack folder": [
    (p) => (p.mountain.files = { weather: "../../secret.json" }),
    /files/,
  ],
  "a forecast from an unknown server": [
    (p) => {
      const point = { coordinates: [46, -73], elevation_m: 500 };
      p.mountain.weather = {
        summit: point,
        base: point,
        nws: {
          forecast: "https://example.org/a",
          observations: "https://example.org/b",
        },
      };
    },
    /nws/,
  ],
  "open cabins on a chairlift": [
    (p) => (p.lifts.features.find((l) => l.id === "old").openAir = true),
    /old.*gondola/i,
  ],
  "a glade width on an open run": [
    (p) => (p.trails.features[0].width_m = 20),
    /t1.*glade/i,
  ],
  "a run length without its drop": [
    (p) => delete p.trails.features[0].drop_m,
    /drop_m/,
  ],
};
test("a complete pack is valid", () =>
  assert.deepEqual(validatePack(resort()), []));
for (const [name, [damage, message]] of Object.entries(broken))
  test("validation reports " + name, () => {
    const pack = resort();
    damage(pack);
    assert.match(validatePack(pack).join("\n"), message);
  });

test("links that could run code never reach the map", () => {
  const raw = resort();
  raw.lodges.lodges[0].url = "javascript:alert(1)";
  raw.lodges.places[0].url = "data:text/html,x";
  raw.lodges.places[1].url = "https://example.org/patrol";
  raw.mountain.attribution[0].url = "javascript:alert(1)";
  const pack = createPack(raw);
  assert.equal(pack.find("base").url, undefined);
  assert.equal(pack.find("p1").url, undefined);
  assert.equal(pack.find("aid").url, "https://example.org/patrol");
  assert.equal(pack.mountain.attribution[0].url, undefined);
});
test("a damaged weather file costs the report, not the map", () => {
  for (const damage of [
    (w) => (w.today.summit.temp = "<img src=x onerror=alert(1)>"),
    (w) => (w.today.time = "yesterday"),
    (w) => delete w.today.base,
  ]) {
    const raw = resort();
    damage(raw.weather);
    assert.equal(createPack(raw).weather, null);
  }
});
test("terrain without a usable scale is refused", () => {
  for (const key of ["scale", "spacing_m"])
    for (const grid of ["dem", "far"]) {
      const raw = resort();
      raw.mountain.terrain[grid][key] = "10";
      assert.throws(() => createPack(raw), new RegExp(grid));
    }
});

test("a retired lift is never open and has no wait, whatever the status file says", () => {
  const raw = resort();
  raw.lifts.features.find((l) => l.id === "tram").retired = true;
  for (const operations of [raw.operations, undefined]) {
    const pack = createPack({ ...raw, operations }),
      tram = pack.find("tram");
    for (const previous of [false, true]) {
      assert.equal(pack.ops.closed(tram, previous), true);
      assert.equal(pack.ops.wait(tram, previous), null);
    }
  }
});
test("a grid with too little or too much data is refused", () => {
  const spec = { size: 10, type: "uint8" };
  for (const cells of [81, 144])
    assert.throws(
      () => decodeGrid(encodeGrid(new Uint8Array(cells), cells ** 0.5), spec),
      /does not match size 10/,
    );
});

for (const kind of ["hazard", "exit"])
  test(
    "a backcountry " + kind + " marks a location without suggesting a route",
    () => {
      const raw = resort();
      const marker = { id: "edge", name: "Ridge", kind, point: [100, 220] };
      raw.backcountry.features.push(marker);
      assert.deepEqual(validatePack(raw), []);
      assert.deepEqual(createPack(raw).find("edge").path, [[100, 220]]);
      delete marker.point;
      marker.path = [
        [100, 220],
        [450, 600],
      ];
      assert.ok(
        validatePack(raw).some((p) => p.includes("edge needs a single point")),
      );
    },
  );
