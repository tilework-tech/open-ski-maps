// What `prepare` hands to the renderer, on the page or in a worker.
import test from "node:test";
import assert from "node:assert/strict";
import { createCanvas } from "@napi-rs/canvas";
import { compressor } from "../engine/blocks.js";
import { REST } from "../engine/bc7.js";
import { BARE, FOREST, GAP, LEAN, LINE } from "../engine/eac.js";
import { paintCover } from "../engine/cover.js";
import { createPack, outlinePack } from "../engine/pack.js";
import {
  prepare,
  prepareMask,
  prepareLines,
  prepareTerrain,
  join,
} from "../engine/prepare.js";
import { readPack } from "../pipeline/lib/files.mjs";
import { decodeBlocks } from "./fixtures/blocks.mjs";
import { computed, resort } from "./fixtures/resort.mjs";
import { folder } from "./packs.mjs";

const canvas = () => createCanvas(1, 1);
/** Forest, lit roads and water as the ground shader reads them, 0 to 255. */
const read = {
  bc7: ([r, g, b, a]) => [a + (r * REST) / 255, g, b],
  eac: (block) => {
    // Eighths of a step in 11 bits, as the encoder counts them.
    const [forest, green] = [0, 1].map((c) => (block[c] - 4) / 8),
      v = green - BARE,
      line = Math.max(0, Math.min(1, Math.abs(v) / GAP - 1));
    return [
      ((forest + v * (1 - line) * LEAN) * 255) / (31 * FOREST),
      (Math.max(0, -v) * line * 255) / (31 * LINE),
      (Math.max(0, v) * line * 255) / (31 * LINE),
    ];
  },
};
function painted(raw) {
  const c = canvas();
  paintCover(createPack(raw), c);
  return {
    size: c.width,
    pixels: c.getContext("2d").getImageData(0, 0, c.width, c.width).data,
  };
}
/** Share of texels where a channel is off by more than `limit`. */
function errors(kind, level, pixels, limit) {
  const decoded = decodeBlocks(kind, level),
    over = [0, 0, 0],
    n = level.width * level.height;
  for (let i = 0; i < n; i++) {
    const got = read[kind](decoded.subarray(i * 4, i * 4 + 4));
    for (let c = 0; c < 3; c++)
      if (Math.abs(got[c] - pixels[i * 4 + c]) > limit) over[c]++;
  }
  return over.map((v) => v / n);
}

test("BC7 preserves the shade of sparse forest beside a clearing", () => {
  // Unpainted woodland has three possible densities. Its shade should not
  // depend on whether dense trees are in the same block.
  for (const neighbor of [0, 21, 31]) {
    const pixels = new Uint32Array(16).fill(21),
      data = new Uint8Array(16);
    pixels[0] = 0;
    pixels[1] = neighbor;
    compressor("bc7")(pixels, 4, 4, data);
    const decoded = decodeBlocks("bc7", { width: 4, height: 4, data });
    for (const [i, shade] of pixels.entries()) {
      const [forest] = read.bc7(decoded.subarray(i * 4, i * 4 + 4));
      assert.ok(Math.abs(forest - (shade * 255) / 31) <= 1, String(forest));
    }
  }
});

const killington = readPack(folder("killington"));
/** One texel of the uncompressed mask, 0 to 255. */
const wide = (v) => [11, 6, 1].map((shift) => (((v >> shift) & 31) * 255) / 31);
// How many texels may be off by more than an eighth, as a share.
for (const [kind, limit] of [
  ["bc7", 0.002],
  ["eac", 0.0003],
]) {
  test(kind + " ground keeps forest, roads and water where they were", () => {
    // A real forest is uneven, which is the hard case for block compression.
    const { size, pixels } = painted(killington),
      { cover } = prepare(killington, { mask: kind }, canvas).land;
    assert.deepEqual([cover.kind, cover.size], [kind, size]);
    assert.equal(cover.data.length, size * size, "a byte per texel");
    const level = { data: cover.data, width: size, height: size };
    for (const share of errors(kind, level, pixels, 32))
      assert.ok(share < limit, "texels off by more than 32: " + share);
  });
  test(kind + " leaves plain ground exactly plain", () => {
    const raw = resort();
    for (const layer of ["trails", "lifts", "streams", "roads"])
      raw[layer].features = [];
    raw.lodges.buildings = [];
    const { size, data, half } = prepare(raw, { mask: kind }, canvas).land
        .cover,
      texels = decodeBlocks(kind, { data, width: size, height: size });
    for (const at of [0, 4 * 5000, texels.length - 4])
      assert.deepEqual(
        read[kind](texels.subarray(at, at + 4)),
        [255, 0, 0],
        "texel " + at / 4,
      );
    assert.deepEqual(wide(half[777]), [255, 0, 0]);
  });
}
test("the half-size ground averages the full one", () => {
  const { size, pixels } = painted(killington),
    { half } = prepare(killington, { mask: "bc7" }, canvas).land.cover;
  let worst = 0;
  for (let y = 0; y < size; y += 2)
    for (let x = 0; x < size; x += 2) {
      const got = wide(half[(y * size) / 4 + x / 2]);
      for (let c = 0; c < 3; c++) {
        const mean =
          [0, 1, size, size + 1].reduce(
            (sum, i) => sum + pixels[(y * size + x + i) * 4 + c],
            0,
          ) / 4;
        worst = Math.max(worst, Math.abs(got[c] - mean));
      }
    }
  assert.ok(worst < 10, "off by " + worst);
});

test("a device without compressed textures gets the same ground", () => {
  const { size, pixels } = painted(resort()),
    { cover } = prepare(resort(), { mask: "plain" }, canvas).land;
  assert.equal(cover.kind, "plain");
  for (let i = 0; i < size * size; i += 7)
    wide(cover.data[i]).forEach((v, c) =>
      assert.ok(Math.abs(v - pixels[i * 4 + c]) < 9),
    );
});

/** Every tree as [x, height above ground, z, size]. */
function trees(pack, { forest }) {
  const out = [];
  let slot = 0;
  for (const { trees, first } of forest.blocks) {
    for (let i = 0; i < trees; i++) {
      const at = (slot + i) * 4,
        [x, y, z, size] = forest.places.subarray(at, at + 4);
      out.push([x, y - pack.height(x, z), z, size]);
    }
    slot += (first.length / 4) * 16;
  }
  return out;
}
test("trees stand on the ground and stay off runs and lift lines", () => {
  const raw = resort(),
    pack = createPack(raw),
    { land } = prepare(raw, { mask: "bc7" }, canvas),
    all = trees(pack, land);
  assert.ok(all.length > 20000, all.length + " trees");
  const away = ([x, z], path) =>
    Math.min(
      ...path.slice(1).map(([a, b], i) => {
        const [u, v] = path[i],
          l = (a - u) ** 2 + (b - v) ** 2 || 1,
          t = Math.max(
            0,
            Math.min(1, ((x - u) * (a - u) + (z - v) * (b - v)) / l),
          );
        return Math.hypot(x - u - t * (a - u), z - v - t * (b - v));
      }),
    );
  const runs = pack.trails.filter((t) => !t.glade && !t.area);
  for (const [x, up, z, size] of all) {
    assert.ok(Math.max(Math.abs(x), Math.abs(z)) <= pack.radius + 0.1);
    assert.ok(Math.abs(up + 4) < 0.2, "rooted 4 m down: " + up);
    assert.ok(size > 10 && size < 60, "size " + size);
    for (const { path } of runs) assert.ok(away([x, z], path) > 3, "on a run");
    for (const { path } of pack.lifts)
      assert.ok(away([x, z], path) > 10, "under a lift");
  }
});

test("the same pack prepares the same way every time, and stays usable", () => {
  const raw = resort(),
    before = Object.values(raw.grids).map((g) => Uint8Array.from(g));
  const [a, b] = [0, 1].map(() => prepare(raw, { mask: "bc7" }, canvas));
  assert.deepEqual(a, b);
  assert.deepEqual(
    Object.values(raw.grids).map((g) => Uint8Array.from(g)),
    before,
  );
});

test("the 2D relief asks for the grids alone", () => {
  const pack = createPack(resort()),
    { grids, land } = prepare(resort(), null, canvas);
  assert.equal(land, undefined);
  const { pack: again, fill } = outlinePack(resort());
  fill(grids);
  assert.equal(again.elevation(12, 34), pack.elevation(12, 34));
  assert.deepEqual(again.canopy, pack.canopy);
  assert.deepEqual(again.slope, pack.slope);
});

test("transferring forest density leaves the same trees, lights and ground as on the page", () => {
  for (const [raw, mask] of [resort(), computed()].flatMap((raw) =>
    ["bc7", "eac", "plain"].map((mask) => [raw, mask]),
  )) {
    const finish = prepareTerrain(raw);
    let terrain;
    const { made } = prepareMask(raw, { mask }, canvas, (density) => {
      terrain = finish(
        structuredClone(density, { transfer: [density.buffer] }),
      );
    });
    assert.ok(terrain, "density reached the terrain worker");
    const whole = join(made, terrain);
    whole.land.lines = prepareLines(raw, { dem: terrain.grids.dem.slice() });
    assert.deepEqual(whole, prepare(raw, { mask }, canvas));
  }
});
