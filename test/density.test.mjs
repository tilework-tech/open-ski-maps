// The trees that people see must match the trees that were measured, in both
// directions: no bald ground where trees stand, and no thick woods where they
// are spaced.
import test from "node:test";
import assert from "node:assert/strict";
import { createCanvas } from "@napi-rs/canvas";
import { contains } from "../engine/geometry.js";
import { createPack, encodeGrid } from "../engine/pack.js";
import { prepare } from "../engine/prepare.js";
import { readPack } from "../pipeline/lib/files.mjs";
import { computed, resort } from "./fixtures/resort.mjs";
import { folder } from "./packs.mjs";

/** Every tree of a pack as [x, z], and the pack. */
function grow(raw) {
  const { forest } = prepare(raw, { mask: "plain" }, () =>
      createCanvas(1, 1),
    ).land,
    trees = [];
  for (let i = 0; i < forest.places.length; i += 4)
    if (forest.places[i + 3])
      trees.push([forest.places[i], forest.places[i + 2]]);
  return { pack: createPack(raw), trees };
}
/** A resort without lines or buildings, where `canopy(x, z)` gives the class. */
function wild(raw, canopy) {
  for (const layer of ["trails", "lifts", "streams", "roads"])
    raw[layer].features = [];
  raw.lodges.buildings = [];
  const { size } = raw.mountain.terrain.canopy,
    cell = (2 * raw.mountain.radius_m) / size,
    at = (k) => (k + 0.5) * cell - raw.mountain.radius_m;
  raw.grids.canopy = encodeGrid(
    Uint8Array.from({ length: size * size }, (_, k) =>
      canopy(at(k % size), at(Math.floor(k / size))),
    ),
    size,
  );
  return raw;
}
/** Trees per hectare in a box. */
const inBox = (trees, [left, top, right, bottom]) =>
  trees.filter(([x, z]) => x > left && x < right && z > top && z < bottom)
    .length /
  (((right - left) * (bottom - top)) / 1e4);
const spaced = (glade, dense, what) => {
  assert.ok(glade > 0.2 * dense, `${what}: ${glade} of ${dense}, almost bald`);
  assert.ok(
    glade < 0.55 * dense,
    `${what}: ${glade} of ${dense}, as thick as woods`,
  );
};

test("an open area keeps its tree islands and its bare snow", () => {
  const raw = wild(resort(), (x) => (x < 0 ? 2 : 0));
  raw.trails.features = [
    {
      id: "bowl",
      name: "Bowl",
      difficulty: "advanced",
      area: true,
      path: [
        [-600, -600],
        [600, -600],
        [600, 600],
        [-600, 600],
        [-600, -600],
      ],
    },
  ];
  const { trees } = grow(raw),
    island = inBox(trees, [-560, -560, -40, 560]),
    woods = inBox(trees, [-1800, -560, -700, 560]);
  assert.ok(island > 0.85 * woods, `${island} of ${woods} trees`);
  assert.equal(inBox(trees, [20, -560, 560, 560]), 0);
});

test("tall trees stand as far apart as their measured cover says", () => {
  // Canopy height alone calls everything dense here. Measured cover knows that
  // the north is closed, the middle is spaced and the south is open.
  const { trees } = grow(wild(computed(), () => 2)),
    dense = inBox(trees, [-1900, -1900, 1900, -600]);
  assert.ok(dense > 15, dense + " trees per hectare");
  spaced(inBox(trees, [-1900, -400, 1900, -100]), dense, "measured glades");
  assert.equal(inBox(trees, [-1900, 100, 1900, 1900]), 0);
});

test("closed woods stay thick up to the edge of a cut run", () => {
  // Cover is measured over about 8 m, so the woods beside a run look spaced in
  // the data. Strips of 50 m stand between runs of 50 m.
  const strip = (x) => ((x % 100) + 100) % 100 < 50;
  const raw = wild(computed(), (x) => (strip(x) ? 2 : 0)),
    { size } = raw.mountain.terrain.navigation,
    grid = new Uint8Array(2 * size * size);
  for (let k = 0; k < size * size; k++) {
    const x = ((k % size) * 10) % 100;
    grid[size * size + k] = x >= 10 && x <= 40 ? 2 : x > 55 && x < 95 ? 0 : 1;
  }
  raw.grids.navigation = encodeGrid(grid, size);
  const { trees } = grow(raw),
    beside = (from, to) =>
      trees.filter(([x]) => {
        const at = ((x % 100) + 100) % 100;
        return at > from && at < to;
      }).length /
      (to - from);
  const edge = beside(0.5, 4.5),
    middle = beside(15, 35);
  assert.ok(edge > 0.75 * middle, `${edge} beside a run, ${middle} inside`);
  assert.equal(beside(55, 95), 0);
});

test("without measured cover, gaps between tall trees show spaced woods", () => {
  // The east has a gap of 12 m every 24 m, as between tree islands.
  const gap = (v) => ((v % 24) + 24) % 24 < 12,
    { trees } = grow(
      wild(resort(), (x, z) => (x > 0 && gap(x) && gap(z) ? 0 : 2)),
    ),
    dense = inBox(trees, [-1900, -1900, -100, 1900]);
  assert.ok(dense > 15, dense + " trees per hectare");
  spaced(inBox(trees, [100, -1900, 1900, 1900]), dense, "gaps");
});

for (const slug of ["sierra-at-tahoe", "killington", "whistler-blackcomb"])
  test(slug + " looks open, gladed or dense where it was measured so", () => {
    const { pack, trees } = grow(readPack(folder(slug))),
      { radius, navigation } = pack,
      found = { open: 0, gladed: 0, dense: 0 },
      area = { open: 0, gladed: 0, dense: 0 };
    for (const [x, z] of trees) found[navigation.at(x, z).trees]++;
    for (let x = -radius; x < radius; x += 20)
      for (let z = -radius; z < radius; z += 20)
        area[navigation.at(x, z).trees] += 0.04;
    const per = (kind) => found[kind] / area[kind];
    assert.ok(per("open") < 0.01 * per("dense"), per("open") + " in the open");
    // Cut runs lie inside both, so the shares differ a little by mountain.
    const share = per("gladed") / per("dense");
    assert.ok(share > 0.15 && share < 0.45, `${slug}: ${share} of the woods`);
  });

test("bowls that hold measured trees are never bald", () => {
  const { pack, trees } = grow(readPack(folder("sierra-at-tahoe"))),
    bowls = pack.trails.filter((t) => t.area && !t.glade);
  assert.ok(bowls.length);
  for (const { name, path } of bowls) {
    const xs = path.map((p) => p[0]),
      zs = path.map((p) => p[1]);
    let cells = 0,
      wooded = 0;
    for (let x = Math.min(...xs); x < Math.max(...xs); x += 10)
      for (let z = Math.min(...zs); z < Math.max(...zs); z += 10)
        if (contains([x, z], path)) {
          cells++;
          if (pack.navigation.at(x, z).trees !== "open") wooded++;
        }
    const perHa =
      trees.filter((p) => contains(p, path)).length / (cells * 0.01);
    assert.ok(wooded / cells > 0.3, name + " has trees to show");
    assert.ok(perHa > 6, `${name}: ${perHa} trees per hectare`);
  }
});
