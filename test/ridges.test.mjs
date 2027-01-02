// How closely the drawn mountains follow the elevation they were made of: crests
// without notches, a horizon without spires, and a mesh without gaps.
import test from "node:test";
import assert from "node:assert/strict";
import { drawnGround, evenGround } from "../engine/lines.js";
import {
  EXAGGERATION,
  createPack,
  encodeGrid,
  outlinePack,
} from "../engine/pack.js";
import { buffersOf, prepareTerrain } from "../engine/prepare.js";
import { cut, drawnLevels, tilesOf } from "../engine/tiles.js";
import { readPack } from "../pipeline/lib/files.mjs";
import { folder, slugs } from "./packs.mjs";
import { resort } from "./fixtures/resort.mjs";
import { corners, surfaceOf } from "./fixtures/ground.mjs";

const prepared = (raw) => prepareTerrain(raw)(new Uint8Array(1));
const bytes = (part) =>
  buffersOf(part).reduce((sum, buffer) => sum + buffer.byteLength, 0);
/** The height in meters at which the ground is drawn. */
const meters = (y, { datum }) => y / EXAGGERATION + datum;

/** A sharp crest through the middle, which climbs along its own direction. */
const crest = (angle) => {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  return {
    at: (along) => [along * c, along * s],
    ground: (x, z) =>
      900 - 0.9 * Math.abs(x * s - z * c) + 0.04 * (x * c + z * s),
  };
};

for (const degrees of [0, 20, 45, 135, 160])
  test(`a crest that runs at ${degrees} degrees has no notches`, () => {
    const { at, ground } = crest((degrees * Math.PI) / 180),
      raw = resort({}, { ground }),
      { land } = prepared(raw),
      pack = createPack(raw),
      surface = surfaceOf(land.near);
    let deepest = 0;
    for (let s = -1500; s <= 1500; s += 3) {
      const [x, z] = at(s);
      // Between its places, the elevation grid itself cuts the crest a little.
      const real = Math.min(ground(x, z), pack.elevation(x, z));
      deepest = Math.max(deepest, real - meters(surface(x, z), pack));
    }
    assert.ok(deepest < 0.6, deepest + " m below the crest");
  });

test("distant crests do not turn into rows of teeth", () => {
  // 45 degrees steep on both sides, and seen from the side.
  for (const degrees of [45, 135]) {
    const { at, ground } = crest((degrees * Math.PI) / 180),
      raw = resort({}, { ground: (x, z) => 4000 + ground(x, z) }),
      pack = createPack(raw),
      surface = surfaceOf(prepared(raw).land.far);
    let deepest = 0;
    for (let s = 3200; s < 5500; s += 10) {
      const [x, z] = at(s);
      deepest = Math.max(
        deepest,
        4000 + ground(x, z) - meters(surface(x, z), pack),
      );
    }
    assert.ok(deepest < 2, `${deepest} m below a crest at ${degrees} degrees`);
  }
});

test("a bad sample does not stand on the horizon as a spire", () => {
  const plain = (x, z) => 500 + 0.01 * x + 0.02 * z,
    // Some elevation data holds heights like these, up to 1,500 m too high.
    spires = [
      [-3500, 2875, 700],
      [-3375, 2875, 400],
      [3750, -3000, -350],
      // A wall of them, which no single place stands out from.
      ...[-500, -375, -250, -125, 0, 125, 250, 375, 500].flatMap((z) => [
        [3000, z, 500],
        [3125, z, 800],
        [3250, z, 700],
      ]),
    ],
    raw = resort(
      {},
      {
        ground: (x, z) =>
          plain(x, z) + (spires.find(([a, b]) => a === x && b === z)?.[2] ?? 0),
      },
    ),
    pack = createPack(raw),
    surface = surfaceOf(prepared(raw).land.far);
  for (const [x, z] of spires)
    assert.ok(
      Math.abs(meters(surface(x, z), pack) - plain(x, z)) < 15,
      `${meters(surface(x, z), pack)} m at ${[x, z]}`,
    );
});
test("a real summit on the horizon keeps its height", () => {
  // As steep as the Matterhorn, which no neighbor matches either.
  const peak = (x, z) =>
      600 + Math.max(0, 1100 - 1.5 * Math.hypot(x + 3500, z - 2875)),
    raw = resort({}, { ground: peak }),
    pack = createPack(raw),
    surface = surfaceOf(prepared(raw).land.far);
  assert.ok(meters(surface(-3500, 2875), pack) > 1690);
});

test("distant ground never shows through the ground of the map", () => {
  // Gullies that lie between two distant places run down to the edge.
  const gullies = (x, z) =>
      900 - 70 * Math.max(0, 1 - Math.abs(((x + z + 9000) % 250) - 90) / 40),
    { land } = prepared(resort({}, { ground: gullies })),
    [near, far] = [land.near, land.far].map((part) => surfaceOf(part));
  for (let x = -1995; x < 2000; x += 15)
    for (const z of [-1990, -1940, 1880, 1950, 1995])
      for (const [u, v] of [
        [x, z],
        [z, x],
      ])
        assert.ok(far(u, v) < near(u, v), [u, v] + " is covered");
  // It begins under the edge, so nobody can look through between the two.
  for (let at = -1990; at < 2000; at += 20)
    for (const edge of [-2000, 2000])
      for (const out of [0.98, 1, 1.02, 1.5])
        for (const [u, v] of [
          [at, edge * out],
          [edge * out, at],
        ])
          assert.ok(Number.isFinite(far(u, v)), [u, v] + " has ground");
});

test("the ground never buries a road across a slope", () => {
  // Roads are drawn on even cells of 20 m, and about a meter in front of them.
  const ground = (x, z) =>
      900 + 0.3 * x + 5 * Math.sin(x / 17) * Math.cos(z / 23),
    raw = resort({}, { ground });
  raw.roads.features = [
    {
      path: [
        [-1500, -900],
        [300, 200],
        [1400, 1300],
      ],
    },
  ];
  const { land } = prepared(raw),
    surface = surfaceOf(land.near),
    pack = createPack(raw),
    corner = (i, j) => pack.height(i * 20, j * 20);
  const even = (x, z) => {
    const [i, j] = [x, z].map((v) => Math.floor(v / 20)),
      [u, v] = [x / 20 - i, z / 20 - j];
    return (
      corner(i + 1, j) * Math.min(u, 1 - v) +
      corner(i, j + 1) * Math.min(v, 1 - u) +
      (u + v < 1
        ? corner(i, j) * (1 - u - v)
        : corner(i + 1, j + 1) * (u + v - 1))
    );
  };
  const [{ path }] = raw.roads.features;
  for (let k = 1; k < path.length; k++)
    for (let t = 0; t < 1; t += 0.002)
      for (const off of [-5, 0, 5]) {
        const x = path[k - 1][0] * (1 - t) + path[k][0] * t + off,
          z = path[k - 1][1] * (1 - t) + path[k][1] * t - off,
          over = surface(x, z) - even(x, z);
        assert.ok(over < 0.5, `${over} m over the road at ${[x, z]}`);
      }
});

test("streams show also where the ground between their cells is higher", () => {
  // Water is drawn like roads, but some meters in front of the ground.
  const ground = (x, z) =>
      900 + 0.3 * x + 8 * Math.sin(x / 3.18) * Math.sin(z / 3.18),
    raw = resort({}, { ground }),
    path = [
      [-1500, -900],
      [1400, 1300],
    ];
  raw.streams.features = [{ path }];
  const { land, grids } = prepared(raw),
    surface = surfaceOf(land.near),
    { pack, fill } = outlinePack(raw);
  fill(grids);
  const even = evenGround(pack);
  for (let t = 0; t < 1; t += 0.001) {
    const x = path[0][0] * (1 - t) + path[1][0] * t,
      z = path[0][1] * (1 - t) + path[1][1] * t,
      over = surface(x, z) - even(x, z);
    assert.ok(over < 3, `${over} m over the water at ${[x, z]}`);
  }
});

/** Fails unless triangles meet side to side and cover a square map once. */
function whole(triangles, half) {
  const edges = new Map();
  let area = 0;
  for (const all of triangles) {
    const [a, b, c] = all.map((p) => p.slice(0, 3)),
      twice = (b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]);
    assert.ok(twice < 0, "every triangle faces up");
    area -= twice / 2;
    for (const [p, q] of [
      [a, b],
      [b, c],
      [c, a],
    ]) {
      // Both triangles at an edge need the same ends, heights included.
      const key = [p, q].map(String).sort().join("|");
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  assert.ok(Math.abs(area / (2 * half) ** 2 - 1) < 1e-6, area + " m² in all");
  for (const [key, count] of edges)
    if (count !== 2) {
      const [p, q] = key.split("|").map((end) => end.split(",").map(Number)),
        border = [0, 2].some((k) => Math.abs(p[k]) === half && p[k] === q[k]);
      assert.ok(count === 1 && border, `${count} triangles at ${key}`);
    }
}
const rough = (x, z) =>
  900 +
  40 * Math.sin(x / 31) * Math.cos(z / 47) +
  90 * Math.exp(-((x - z) ** 2) / 900);
test("the ground has neither gaps nor overlaps", () => {
  const { land } = prepared(resort({}, { ground: rough }));
  whole(corners(land.near), 2000);
});
test("nor has a mesh of any other size", () => {
  const spacing = 10;
  for (const root of [4, 8, 16])
    for (const size of [2, 3, 6, 11, 19, 38, 50, 70, 76]) {
      const heights = Uint16Array.from({ length: size * size }, (_, k) =>
          rough((k % size) * spacing, Math.floor(k / size) * spacing),
        ),
        most = Infinity,
        mesh = cut({ heights, size, unit: 1, tile: 32, root, most, least: 3 }),
        drawn = drawnLevels(mesh, Float32Array.from(heights), [1, 0]),
        flat = new Float32Array(size * size),
        tiles = tilesOf(mesh, drawn, { nx: flat, nz: flat }, spacing);
      whole(
        corners({ tiles, spacing, rise: drawn.rise }),
        ((size - 1) * spacing) / 2,
      );
    }
});
test("a horizon of any size faces up", () => {
  const raw = resort({}, { ground: rough }),
    { far } = raw.mountain.terrain;
  // Some 30 km to each side.
  Object.assign(far, { size: 513, spacing_m: 120 });
  raw.grids.far = encodeGrid(
    Uint16Array.from({ length: 513 * 513 }, (_, k) => 3000 + ((k * 7919) % 90)),
    513,
  );
  const reach = 256 * 120;
  let widest = 0;
  for (const [a, b, c] of corners(prepared(raw).land.far)) {
    assert.ok(
      (b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]) < 0,
      "a triangle faces down at " + a,
    );
    widest = Math.max(widest, Math.abs(a[0]));
  }
  assert.equal(widest, reach);
});
test("a horizon of nothing but noise still gives a map", () => {
  const raw = resort(),
    { size } = raw.mountain.terrain.far;
  raw.grids.far = encodeGrid(
    Uint16Array.from({ length: size * size }, (_, k) => (k * 48271) % 65521),
    size,
  );
  for (const triangle of corners(prepared(raw).land.far))
    for (const [, y] of triangle) assert.ok(Number.isFinite(y));
});

test("what lies on the ground gets the height at which the ground is drawn", () => {
  const { land, grids } = prepared(
      resort(
        {},
        { ground: (x, z) => 900 + 60 * Math.sin(x / 37 + z / 90) - z / 9 },
      ),
    ),
    raw = resort(
      {},
      { ground: (x, z) => 900 + 60 * Math.sin(x / 37 + z / 90) - z / 9 },
    ),
    { pack, fill } = outlinePack(raw),
    surface = surfaceOf(land.near);
  fill(grids);
  const ground = drawnGround(pack);
  for (let k = 0; k < 4000; k++) {
    const x = ((k * 997) % 3999) - 1999.3,
      z = ((k * 613) % 3997) - 1998.1;
    assert.ok(Math.abs(ground(x, z) - surface(x, z)) < 0.05, [x, z].join());
  }
});

const steep = [
  "alyeska",
  "snowbird",
  "whistler-blackcomb",
  "killington",
  "stowe",
];
for (const slug of steep.filter((name) => slugs.includes(name)))
  test(`the ridges of ${slug} are sharper, in less memory than large maps had`, () => {
    const raw = readPack(folder(slug)),
      { land, grids } = prepared(raw),
      { pack, fill } = outlinePack(raw);
    fill(grids);
    const surface = drawnGround(pack),
      { dem, size, spacing, radius, demScale, datum } = pack;
    // Under roads and streams the ground is graded.
    const graded = new Set();
    for (const { path } of [...pack.roads, ...pack.water])
      path.slice(1).forEach(([x, z], n) => {
        const [u, v] = path[n],
          steps = Math.ceil(Math.hypot(x - u, z - v) / 10) || 1;
        for (let s = 0; s <= steps; s++)
          for (let b = -3; b <= 3; b++)
            for (let a = -3; a <= 3; a++)
              graded.add(
                (Math.round((v + ((z - v) * s) / steps + radius) / 10) + b) *
                  size +
                  Math.round((u + ((x - u) * s) / steps + radius) / 10) +
                  a,
              );
      });
    const off = [];
    for (let j = 1; j < size; j += 2)
      for (let i = 1; i < size; i += 2) {
        if (graded.has(j * size + i)) continue;
        // These heights were left out when the mesh had cells of 20 m.
        const real = (dem[j * size + i] * demScale - datum) * EXAGGERATION;
        off.push(
          Math.abs(surface(i * spacing - radius, j * spacing - radius) - real),
        );
      }
    off.sort((a, b) => a - b);
    const worst = off[Math.floor(off.length * 0.999)] / EXAGGERATION;
    assert.ok(worst < 3, worst + " m off a ridge");
    // Cells of 20 m, and of 125 m around them, took 4.2 MB on the largest maps.
    const all = bytes([land.near.tiles, land.far.tiles]);
    assert.ok(all < 4.1e6, all + " B of ground");
  });
