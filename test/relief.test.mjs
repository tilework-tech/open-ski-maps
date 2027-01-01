// Streamed 1 m ground: how a pack stores it, how the engine lays it over the
// elevation grid, and when it asks for it.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  DETAIL,
  EXAGGERATION,
  createPack,
  encodeGrid,
  packFiles,
} from "../engine/pack.js";
import { CENTI, reliefJob, shapeTile } from "../engine/relief-tile.js";
import { tileStream } from "../engine/stream.js";
import { detailTiles, keepDetail } from "../pipeline/lib/detail.mjs";
import { readPack, writePack } from "../pipeline/lib/files.mjs";
import { validatePack } from "../pipeline/lib/validate.mjs";
import { bumps, detailed, resort } from "./fixtures/resort.mjs";

const raw = detailed(),
  pack = createPack({ ...raw, folder: "https://maps.test/testberg/" }),
  { tile } = DETAIL;

test("a pack with streamed ground is valid, and stays so when it is written again", (t) => {
  assert.deepEqual(validatePack(raw), []);
  const dir = mkdtempSync(join(tmpdir(), "detail-"));
  t.after(() => rmSync(dir, { recursive: true }));
  writePack(dir, raw);
  const again = readPack(dir);
  assert.deepEqual(validatePack(again), []);
  assert.deepEqual(
    Buffer.from(again.tiles["3-3"]),
    Buffer.from(raw.tiles["3-3"]),
  );
  rmSync(join(dir, "detail", "3-3.bin"));
  assert.match(validatePack(readPack(dir)).join(), /3-3/);
});
test("ground that is missing, misplaced or damaged is reported", () => {
  const broken = (change) => {
    const copy = structuredClone(raw);
    change(copy);
    return validatePack(copy).join("\n");
  };
  assert.match(
    broken((p) => delete p.tiles["2-2"]),
    /2-2/,
  );
  assert.match(
    broken((p) => {
      p.mountain.detail.tiles.push("7-3");
      p.tiles["7-3"] = p.tiles["3-3"];
    }),
    /7-3/,
  );
  assert.match(
    broken((p) => (p.tiles["2-3"] = encodeGrid(new Uint16Array(64), 8))),
    /2-3/,
  );
  assert.match(
    broken((p) => p.mountain.detail.tiles.push("2-2")),
    /2-2|unique|duplicate/,
  );
});
test("a rebuilt map keeps its tiles while they still lie where they did", () => {
  const rebuilt = resort();
  assert.deepEqual(keepDetail(rebuilt, raw), []);
  assert.deepEqual(validatePack(rebuilt), []);
  assert.equal(Object.keys(rebuilt.tiles).length, 6);
  // Tiles count from the corner of the terrain, so they cannot follow it.
  const moved = resort();
  moved.mountain.projection.origin = [46.01, -73];
  assert.match(keepDetail(moved, raw).join(), /detail/);
  assert.equal(moved.mountain.detail, undefined);
  assert.deepEqual(keepDetail(resort(), resort()), []);
});
test("tiles cover every run and lift with room to spare, and nothing far away", () => {
  const keys = new Set(detailTiles(resort()).map(([i, j]) => i + "-" + j)),
    at = (v) => Math.floor((v + 2000) / tile);
  const { trails, lifts } = resort();
  for (const { path } of [...trails.features, ...lifts.features])
    for (const [x, z] of path)
      for (const d of [-100, 100])
        assert.ok(keys.has(at(x + d) + "-" + at(z + d)), [x, z].join());
  // Nothing is mapped in the north-east corner.
  assert.ok(!keys.has("6-0"));
});
test("a map has streamed ground only when its pack lists it at an address", () => {
  assert.equal(pack.detail.has(3, 3), true);
  assert.equal(pack.detail.has(3, 4), false);
  assert.equal(
    pack.detail.url(3, 2),
    "https://maps.test/testberg/detail/3-2.bin",
  );
  assert.equal(createPack(resort()).detail, null);
  // A pack that came as an object has no address to ask.
  assert.equal(createPack(raw).detail, null);
  // A copy for later holds what a map needs to open, and no more.
  assert.ok(!packFiles(raw.mountain).some((file) => /detail|3-3/.test(file)));
  // Numbers become part of shaders, so text must not pass for one.
  for (const change of [
    (m) => (m.radius_m = "0.;}void evil(){"),
    (m) => (m.radius_m = 1e22),
    (m) => (m.radius_m = 2001),
    (m) => (m.terrain.dem.spacing_m = 1.25),
  ]) {
    const bad = structuredClone(raw);
    change(bad.mountain);
    assert.equal(
      createPack({ ...bad, folder: "https://maps.test/" }).detail,
      null,
    );
  }
  // The map still opens when a stranger's pack describes nonsense.
  for (const nonsense of [
    { folder: "../secrets" },
    { scale: 0 },
    { offset_m: "high" },
    { tiles: ["../../x"] },
    { tiles: 7 },
  ]) {
    const bad = structuredClone(raw);
    Object.assign(bad.mountain.detail, nonsense);
    assert.equal(
      createPack({ ...bad, folder: "https://maps.test/" }).detail,
      null,
    );
  }
});

const shape = (i, j, flats = []) =>
  shapeTile(
    reliefJob(pack, i, j, flats),
    pack.detail.has(i, j) ? raw.tiles[i + "-" + j] : null,
  );
/** Height of the drawn 20 m triangles, in display meters. */
function mesh(x, z) {
  const step = 2 * pack.spacing,
    u = (x + pack.radius) / step,
    v = (z + pack.radius) / step,
    [a, b] = [Math.floor(u), Math.floor(v)],
    [f, g] = [u - a, v - b],
    at = (i, j) => pack.height(i * step - pack.radius, j * step - pack.radius);
  return f + g < 1
    ? at(a, b) * (1 - f - g) + at(a + 1, b) * f + at(a, b + 1) * g
    : at(a + 1, b + 1) * (f + g - 1) +
        at(a + 1, b) * (1 - g) +
        at(a, b + 1) * (1 - f);
}
const lifted = ({ lift }, a, b) => lift[b * tile + a] * CENTI;

test("the drawn ground follows the survey closely", () => {
  // Stay away from the northern edge, where the survey fades out.
  const made = shape(3, 2);
  let worst = 0;
  for (let b = 300; b < 512; b += 7)
    for (let a = 20; a < 500; a += 11) {
      const x = 3 * tile + a - pack.radius,
        z = 2 * tile + b - pack.radius,
        survey = pack.elevation(x, z) + bumps(x, z),
        drawn = (mesh(x, z) + lifted(made, a, b)) / EXAGGERATION + pack.datum;
      worst = Math.max(worst, Math.abs(survey - drawn));
    }
  // The grid rounds to 0.25 m and lies on a curved hill.
  assert.ok(worst < 0.5, worst + " m");
});
test("neighboring tiles continue each other without a step", () => {
  const west = shape(2, 2),
    east = shape(3, 2);
  for (let b = 200; b < 512; b += 13) {
    const rise = (z) => bumps(3 * tile - pack.radius, z),
      z = 2 * tile + b - pack.radius,
      across = lifted(east, 0, b) - lifted(west, 511, b),
      x = 3 * tile - pack.radius,
      expected =
        EXAGGERATION * (rise(z) - bumps(x - 1, z)) -
        (mesh(x, z) - mesh(x - 1, z)) +
        EXAGGERATION * (pack.elevation(x, z) - pack.elevation(x - 1, z));
    assert.ok(Math.abs(across - expected) < 0.6, b + ": " + across);
  }
});
test("streamed ground ends level with the map's own ground", () => {
  const made = shape(2, 2);
  // Nothing was surveyed west and north of this tile.
  for (let k = 0; k < 512; k++) {
    assert.equal(lifted(made, 0, k), 0);
    assert.equal(lifted(made, k, 0), 0);
  }
  const outside = shape(5, 5);
  assert.ok(outside.lift.every((v) => v === 0));
});
test("the ground stays as it was under lifts and buildings", () => {
  const spot = [3 * tile + 250 - pack.radius, 2 * tile + 350 - pack.radius],
    made = shape(3, 2, [[...spot, 20, 15]]);
  const moved = (d) => Math.abs(lifted(made, 250 + d, 350));
  for (let d = 0; d <= 20; d++) assert.equal(moved(d), 0);
  const plain = shape(3, 2);
  for (let d = 36; d < 60; d++)
    assert.equal(lifted(made, 250 + d, 350), lifted(plain, 250 + d, 350));
});
test("a tile says where its ground comes from the survey", () => {
  const spot = [3 * tile + 250 - pack.radius, 2 * tile + 350 - pack.radius],
    made = shape(3, 2, [[...spot, 40, 15]]),
    wide = Math.sqrt(made.known.length),
    at = (x, z) =>
      made.known[
        Math.floor((z * wide) / tile) * wide + Math.floor((x * wide) / tile)
      ] / 255;
  assert.equal(at(100, 300), 1);
  assert.equal(at(250, 350), 0);
  // The survey ends at the northern edge.
  assert.ok(at(100, 2) < 0.1);
  assert.ok(shape(5, 5).known.every((share) => share === 0));
});
test("shading leans the way the bumps do", () => {
  const made = shape(3, 2);
  let same = 0,
    all = 0;
  for (let b = 300; b < 500; b += 3)
    for (let a = 100; a < 400; a += 3) {
      const at = b * tile + a,
        x = 3 * tile + a - pack.radius,
        z = 2 * tile + b - pack.radius,
        slope = bumps(x + 1, z) - bumps(x - 1, z);
      if (Math.abs(slope) < 0.5) continue;
      all++;
      // A normal leans away from rising ground.
      if (Math.sign(made.tilt[at * 2] - 128) === -Math.sign(slope)) same++;
    }
  assert.ok(all > 1000 && same / all > 0.95, same + " of " + all);
});

/** A stream whose tiles arrive when the test says so. */
function streamed({ count = 3, has = () => true, width = 20 * tile } = {}) {
  const asked = [],
    arrived = [];
  let time = 0;
  const stream = tileStream({
    count,
    width,
    now: () => time,
    load: (i, j, signal) =>
      new Promise((resolve, reject) => {
        const key = i + "-" + j;
        if (!has(i, j)) return resolve("bare");
        signal.addEventListener("abort", () => reject(signal.reason));
        asked.push({ key, signal, resolve, reject });
      }),
    ready: (slot, made, i, j) => arrived.push({ slot, made, key: i + "-" + j }),
  });
  const settle = () => new Promise((r) => setTimeout(r));
  return {
    stream,
    asked,
    arrived,
    settle,
    wait: (ms) => (time += ms),
    async answer(key) {
      const k = asked.findIndex((a) => a.key === key && !a.signal.aborted);
      assert.ok(k >= 0, key + " was not asked for");
      asked.splice(k, 1)[0].resolve(key);
      await settle();
    },
  };
}
const open = (s) => s.asked.filter((a) => !a.signal.aborted).map((a) => a.key);
test("nothing is asked for until somebody looks closely", async () => {
  const s = streamed();
  s.stream.aim(5 * tile, 5 * tile, 0);
  await s.settle();
  assert.deepEqual(open(s), []);
  assert.equal(s.stream.safe(), 0);
});
test("the nearest ground comes first, a few tiles at a time", async () => {
  const s = streamed();
  s.stream.aim(5.5 * tile, 5.4 * tile, tile);
  await s.settle();
  assert.equal(open(s)[0], "5-5");
  assert.ok(open(s).length <= 4, open(s).length + " at once");
  for (let guard = 0; open(s).length && guard < 50; guard++)
    await s.answer(open(s)[0]);
  assert.equal(s.stream.safe(), tile);
});
test("fine ground never shows beyond what has arrived", async () => {
  const s = streamed();
  s.stream.aim(5.5 * tile, 5.5 * tile, tile);
  await s.settle();
  assert.equal(s.stream.safe(), 0);
  await s.answer("5-5");
  assert.equal(s.stream.safe(), tile / 2);
  s.stream.aim(5.9 * tile, 5.5 * tile, tile);
  assert.ok(Math.abs(s.stream.safe() - 0.1 * tile) < 1e-6);
});
test("a tile that is no longer needed is dropped on the way", async () => {
  const s = streamed();
  s.stream.aim(5.5 * tile, 5.5 * tile, tile);
  await s.settle();
  const [first] = s.asked;
  s.stream.aim(12.5 * tile, 12.5 * tile, tile);
  await s.settle();
  assert.equal(first.signal.aborted, true);
  assert.equal(open(s)[0], "12-12");
  s.stream.stop();
  assert.deepEqual(open(s), []);
  await s.settle();
  assert.deepEqual(s.arrived, []);
});
test("new ground takes the place of old, which is asked for again on the way back", async () => {
  const s = streamed({ count: 3 });
  const visit = async (k) => {
    s.stream.aim((k + 0.5) * tile, 6.5 * tile, tile);
    await s.settle();
    const seen = open(s);
    for (let guard = 0; open(s).length && guard < 50; guard++)
      await s.answer(open(s)[0]);
    return seen;
  };
  assert.ok((await visit(4)).includes("4-6"));
  assert.ok((await visit(5)).every((key) => key !== "4-6"));
  await visit(7);
  assert.ok((await visit(4)).includes("4-6"));
});
test("a tile that arrives after it was dropped changes nothing", async () => {
  const s = streamed();
  s.stream.aim(5.5 * tile, 5.5 * tile, 100);
  await s.settle();
  const [late] = s.asked;
  s.stream.aim(12.5 * tile, 12.5 * tile, 100);
  late.resolve("late");
  await s.settle();
  assert.deepEqual(s.arrived, []);
});
test("the last strip of a terrain counts, also when no whole tile fits there", async () => {
  const s = streamed({ width: 5.3 * tile });
  s.stream.aim(4.9 * tile, 2.5 * tile, 0.4 * tile);
  await s.settle();
  await s.answer("4-2");
  assert.ok(s.stream.safe() < 0.11 * tile, "not before the strip is there");
  await s.answer("5-2");
  assert.equal(s.stream.safe(), 0.4 * tile);
});
test("a tile that fails leaves the map's own ground there and is tried again later", async () => {
  const s = streamed();
  s.stream.aim(5.5 * tile, 5.5 * tile, 100);
  await s.settle();
  s.asked.shift().reject(new Error("no connection"));
  await s.settle();
  assert.equal(s.stream.safe(), 0);
  s.stream.aim(5.5 * tile, 5.5 * tile, 100);
  await s.settle();
  assert.deepEqual(open(s), []);
  s.wait(60000);
  s.stream.aim(5.5 * tile, 5.5 * tile, 100);
  await s.settle();
  assert.deepEqual(open(s), ["5-5"]);
});
test("bare ground around the survey does not hold the disc back", async () => {
  const s = streamed({ has: (i) => i === 5 });
  s.stream.aim(5.5 * tile, 5.5 * tile, tile);
  await s.settle();
  for (const key of ["5-5", "5-4", "5-6"]) await s.answer(key);
  assert.deepEqual(open(s), []);
  assert.equal(s.stream.safe(), tile);
});
