import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createCanvas } from "@napi-rs/canvas";
import { createPack } from "../engine/pack.js";
import { PIECE, piecesOf, shapeWater } from "../engine/channels.js";
import { paintCover } from "../engine/cover.js";
import { courses, seat, riverCurrent } from "../engine/streams.js";
import { evenGround } from "../engine/lines.js";
import { resort, wetland } from "./fixtures/resort.mjs";
import { folder, load, slugs } from "./packs.mjs";

// A valley that falls to the south, with a slope across it.
const valley = (x, z) => 900 - 0.1 * z + 0.25 * Math.abs(x);
function land(features, { ground = valley, trails = [] } = {}) {
  const raw = resort({}, { ground, trees: () => 0 });
  raw.streams.features = features;
  raw.trails.features = trails;
  raw.mountain.elevation = { summit_m: 1100, base_m: 700 };
  return createPack(raw);
}
const stream = (path, extra = {}) => ({ kind: "stream", path, ...extra });
/** The course whose points pass closest to a place, and the point there. */
function beside(pack, [x, z]) {
  let best = { away: Infinity };
  for (const course of courses(pack))
    course.path.forEach(([u, v], i) => {
      const away = Math.hypot(u - x, v - z);
      if (away < best.away)
        best = {
          away,
          width: 2 * course.half[i],
          level: course.level[i],
          ice: course.ice[i],
        };
    });
  assert.ok(best.away < 31, "water near " + [x, z]);
  return best;
}
const main = [
    [0, -1500],
    [0, 1500],
  ],
  branch = [
    [-900, -700],
    [0, 0],
  ];

test("a creek starts narrow and widens with every stream that joins it", () => {
  const alone = land([stream(main)]),
    joined = land([
      stream(main),
      stream(branch),
      stream([
        [-1700, -1600],
        [-900, -700],
      ]),
    ]);
  const width = (pack, z) => beside(pack, [0, z]).width;
  const without = land([stream(main), stream(branch)]);
  assert.ok(width(alone, -1450) >= 1 && width(alone, -1450) <= 1.5);
  assert.ok(width(alone, -400) <= 2.2);
  assert.ok(width(joined, 1400) > width(without, 1400) + 0.15);
  assert.ok(width(joined, 1400) > width(joined, -400) + 0.5);
  assert.ok(Math.abs(width(joined, -400) - width(alone, -400)) < 0.2);
});

test("no channel changes its width with a step, also where a map cuts it in two", () => {
  const south = [[0, 0], main[1]],
    north = [main[0], [0, 0]];
  const pack = land([
    stream(north),
    stream(south),
    stream(branch),
    stream([
      [900, -800],
      [0, 0],
    ]),
  ]);
  const all = courses(pack).filter((c) => c.path.every(([x]) => x === 0));
  const points = all
    .flatMap((c) => c.path.map(([, z], i) => [z, 2 * c.half[i]]))
    .sort((a, b) => a[0] - b[0]);
  assert.ok(points[0][0] < -1400 && points.at(-1)[0] > 1400);
  assert.ok(points.at(-1)[1] > points[0][1] + 0.8);
  for (let i = 1; i < points.length; i++) {
    const [z, width] = points[i],
      [from, before] = points[i - 1];
    assert.ok(
      Math.abs(width - before) < 0.02 * (z - from) + 0.1,
      `${before} m to ${width} m at ${z}`,
    );
  }
});

test("a surveyed width wins, and a river is wider than a ditch", () => {
  const width = (extra) => {
    const { half } = courses(land([stream(main, extra)]))[0];
    return 2 * half[half.length >> 1];
  };
  assert.equal(width({ width_m: 14 }), 14);
  assert.ok(width({ kind: "river" }) >= 6);
  assert.ok(width({ kind: "ditch" }) < width({}) - 0.3);
  const canal = width({ kind: "canal" });
  assert.ok(canal >= 3 && canal <= 8);
  assert.ok(width({ intermittent: true }) < width({}));
});

test("the same flow spreads on a valley floor and narrows on a steep slope", () => {
  const width = (drop) =>
    beside(
      land([stream(main)], { ground: (_, z) => 1000 - drop * z }),
      [0, 1000],
    ).width;
  assert.ok(width(0.005) > 1.2 * width(0.4));
});

test("water is level from bank to bank and never climbs", () => {
  // The line runs along a hillside, and over a small rise in the valley.
  const ground = (x, z) =>
    900 - 0.05 * z + 0.3 * x + 4 * Math.exp(-((z - 300) ** 2) / 1800);
  const pack = land([stream(main, { width_m: 12 })], { ground }),
    surface = evenGround(pack),
    [{ path, half, level }, ...rest] = courses(pack);
  assert.deepEqual(rest, []);
  path.forEach(([x, z], i) => {
    for (const side of [-half[i], 0, half[i]])
      assert.ok(
        level[i] < surface(x + side, z),
        `banks stand over the water at ${z}`,
      );
    assert.ok(surface(x, z) - level[i] < 7, "but it is no canyon at " + z);
    if (i) assert.ok(level[i] <= level[i - 1] + 1e-6, "it falls at " + z);
  });
});

test("water runs down, also where the map draws it up", () => {
  const [{ path }] = courses(land([stream(main.toReversed())]));
  assert.ok(path[0][1] < path.at(-1)[1]);
});

test("high and steep creeks freeze over, and valley rivers stay open", () => {
  const ground = (x, z) => (z < 0 ? 900 - 0.13 * z : 900 - 0.02 * z);
  const creek = land([stream(main)], { ground }),
    river = land([{ kind: "river", path: main }], { ground }),
    ice = (pack, z) => beside(pack, [0, z]).ice;
  assert.ok(ice(creek, -1300) > 0.5, "high " + ice(creek, -1300));
  assert.ok(ice(creek, 1400) < ice(creek, -1300) - 0.25);
  assert.ok(ice(river, 1400) < 0.25, "low " + ice(river, 1400));
  assert.ok(ice(river, 1400) < ice(creek, 1400));
  // Two creeks at the same height, one of them on a slope.
  const tilted = (drop) =>
    land([stream(main)], { ground: (_, z) => 850 - drop * z });
  assert.ok(ice(tilted(0.2), 0) > ice(tilted(0.01), 0) + 0.05);
});

/** From where to where each piece of a stream reaches, from north to south. */
const spans = (made) =>
  piecesOf(made, made.sets.streams)
    .filter((p) => p[6] === PIECE.stream)
    .map(([, a, , b]) => [a / 2, b / 2]);

/** How wet the ground mask is on the line of the stream, from 0 to 255. */
function mask(pack) {
  const canvas = createCanvas(1, 1);
  paintCover(pack, canvas);
  const at = (v) => Math.round(((v + pack.radius) / (2 * pack.radius)) * canvas.width); // prettier-ignore
  return (z) => canvas.getContext("2d").getImageData(at(0), at(z), 1, 1).data[2]; // prettier-ignore
}
test("no water shows in a culvert or where machines groom a run across it", () => {
  const run = (extra) => ({
    id: "run",
    name: "Run",
    path: [
      [-300, 600],
      [300, 600],
    ],
    ...extra,
  });
  const shown = (pack, z) =>
    spans(shapeWater(pack)).some(
      ([a, b]) => Math.min(a, b) <= z && Math.max(a, b) >= z,
    );
  const parts = [
    stream([
      [0, -1500],
      [0, -100],
    ]),
    stream(
      [
        [0, -100],
        [0, 100],
      ],
      { underground: true },
    ),
    stream([
      [0, 100],
      [0, 1500],
    ]),
  ];
  const pack = land(parts, { trails: [run()] });
  assert.ok(shown(pack, -400) && shown(pack, 300) && shown(pack, 900));
  assert.ok(!shown(pack, 0), "the culvert is out of sight");
  assert.ok(!shown(pack, 600), "snow bridges the creek under the run");
  assert.ok(shown(pack, 575) && shown(pack, 625), "but not beside it");
  const bowl = [...run().path, [300, 900], [-300, 900], run().path[0]],
    open = land(parts, { trails: [run({ area: true, path: bowl })] });
  assert.ok(shown(open, 600), "a bowl is no groomed lane");
  // A winding creek still has its bridge where the run is.
  const winding = Array.from({ length: 150 }, (_, i) => [
    8 * (i % 2),
    -1500 + 10 * i,
  ]);
  for (const width_m of [undefined, 8]) {
    const bent = land([stream([...winding, [0, 0], [0, 1500]], { width_m })], {
      trails: [run()],
    });
    assert.ok(!shown(bent, 600) && shown(bent, 575) && shown(bent, 625));
  }
  const wild = land(parts, { trails: [run({ glade: true })] });
  assert.ok(shown(wild, 600), "nobody grooms a glade");
  const river = land([{ kind: "river", path: main }], { trails: [run()] });
  assert.ok(shown(river, 600), "a river is too wide for that");
  // The ground mask leaves the same places dry, so that corduroy crosses them.
  const blue = mask(pack);
  assert.ok(blue(-400) > 200 && blue(300) > 200);
  assert.ok(blue(0) < 30 && blue(600) < 30);
  assert.ok(mask(river)(600) > 200);
  // The water goes on below. Its width does not start again.
  const width = (pack, z) => beside(pack, [0, z]).width;
  assert.ok(
    Math.abs(width(pack, 1400) - width(land([stream(main)]), 1400)) < 0.1,
  );
});

test("a lake lies level in the ground, and its banks keep their height", () => {
  const ring = [
      [200, 200],
      [500, 200],
      [500, 500],
      [200, 500],
      [200, 200],
    ],
    pack = land([{ kind: "lake", lake: true, path: ring }], {
      ground: (x, z) => 800 + 0.01 * x + 0.01 * z,
    }),
    lowest = pack.height(200, 200),
    highest = pack.height(500, 500),
    bank = [540, 540],
    before = pack.height(...bank);
  seat(pack);
  const surface = evenGround(pack),
    level = surface(350, 350);
  for (const [x, z] of [
    [210, 210],
    [490, 490],
    [490, 210],
    [350, 260],
  ])
    assert.ok(Math.abs(surface(x, z) - level) < 0.01, [x, z] + " is level");
  assert.ok(level >= lowest - 0.5 && level < (lowest + highest) / 2);
  assert.equal(pack.height(...bank), before);
});

test("a river from bank to bank falls with its own line, and its bed lies lower", () => {
  const ring = [
      [-60, -400],
      [60, -400],
      [60, 400],
      [-60, 400],
      [-60, -400],
    ],
    ground = (x, z) => 850 - 0.02 * z + 0.1 * Math.abs(x),
    // This creek comes down the bank and ends high above the river.
    creek = stream([
      [900, 0],
      [70, 0],
    ]),
    pack = land(
      [
        { kind: "river", path: main },
        { kind: "river", lake: true, path: ring },
        creek,
      ],
      { ground },
    ),
    seated = seat(pack),
    made = shapeWater(pack, seated),
    surface = evenGround(pack);
  const corners = piecesOf(made, made.sets.ponds).flatMap((p) =>
    [0, 1, 2].map((i) => ({ z: p[2 * i + 1] / 2, y: p[8 + i] / 8 })),
  );
  const at = (z) =>
    corners.filter((c) => Math.abs(c.z - z) < 20).map((c) => c.y);
  for (const z of [-400, 400])
    assert.ok(Math.max(...at(z)) - Math.min(...at(z)) < 0.5, "level at " + z);
  const fall = Math.min(...at(-400)) - Math.max(...at(400));
  assert.ok(fall > 15 && fall < 35, "it falls " + fall);
  for (const [x, z] of [
    [0, -300],
    [40, 0],
    [-40, 300],
  ]) {
    const near = corners.reduce((a, b) =>
      Math.abs(b.z - z) < Math.abs(a.z - z) ? b : a,
    );
    assert.ok(surface(x, z) < near.y + 2, "no ground stands in it at " + z);
  }
});

test("an outline that lies on a hillside by mistake does not cut the hill away", () => {
  const ring = [
      [200, 200],
      [300, 200],
      [300, 320],
      [200, 320],
      [200, 200],
    ],
    pack = land([{ kind: "pond", lake: true, path: ring }], {
      ground: (x) => 500 + 0.6 * x,
    }),
    before = pack.dem.slice();
  seat(pack);
  const moved = pack.dem.reduce(
    (most, v, i) => Math.max(most, Math.abs(v - before[i])),
    0,
  );
  assert.ok(moved * pack.demScale < 10);
});

test("odd water never stops a map from opening", () => {
  const far = 1990,
    odd = [
      { kind: "river", path: [[0, 0], [2, 0], [2, 2], [0, 0]] }, // prettier-ignore
      { kind: "stream", width_m: 50, path: [[0, 0], [20, 0], [20, 20], [0, 0]] }, // prettier-ignore
      { kind: "stream", path: [[5, 5], [5, 5]] }, // prettier-ignore
      { kind: "stream", width_m: "12m", path: main },
      { kind: "stream", width_m: -20, path: main },
      { kind: "constructor", path: [[far, 0], [0, 0]] }, // prettier-ignore
      { kind: "lake", lake: true, path: [[0, 0], [0, 0], [0, 0]] }, // prettier-ignore
      { kind: "river", lake: true, path: [[5000, 0], [5100, 0], [5100, 90]] }, // prettier-ignore
      { kind: "stream", underground: true, path: main },
    ];
  for (const water of [...odd.map((w) => [w]), odd, []]) {
    const pack = land([...water, stream(branch)]),
      { pieces } = shapeWater(pack, seat(pack));
    assert.ok(pieces.length);
    for (const { half, level, ice } of courses(pack))
      assert.ok([...half, ...level, ...ice].every(Number.isFinite));
  }
  // One creek in thousands of parts, the lowest first.
  const parts = Array.from({ length: 6000 }, (_, i) => {
    const t = (i) => [
      (i % 180) * 20 - 1800,
      Math.floor(i / 180) * 60 - 900 + (i % 180) / 10,
    ];
    return stream([t(i + 1), t(i)].reverse());
  }).reverse();
  assert.ok(courses(land(parts)).length > 5000);
  const all = createPack(wetland());
  assert.ok(shapeWater(all, seat(all)).pieces.length);
});

test("water without these facts is shaped as it always was", () => {
  const ground = (x, z) => 900 - 0.1 * z;
  const pond = [
    [300, 300],
    [520, 310],
    [500, 480],
    [300, 300],
  ];
  const old = land(
      [{ path: main }, { path: branch }, { lake: true, path: pond }],
      { ground },
    ),
    dem = old.dem.slice();
  seat(old);
  assert.deepEqual(old.dem, dem);
  // Recorded from the code before water had any of these facts. A change of the
  // format needs a new one, after a look at pictures of old and new.
  const { pieces, sets, wet } = shapeWater(old);
  assert.equal(
    createHash("sha256")
      .update(pieces)
      .update(wet)
      .update(JSON.stringify(sets))
      .digest("hex"),
    "355ef41dceefdb27f4f5d1392efd574b011db31a3cbdc230847330fa663e423f",
  );
});

test("real maps keep their water small and in place", () => {
  const told = (slug) =>
    readFileSync(folder(slug) + "/streams.json", "utf8").includes('"kind"');
  const maps = slugs.filter(told);
  assert.ok(maps.length);
  for (const slug of maps) {
    const pack = load(slug),
      before = pack.dem.slice();
    seat(pack);
    const moved = pack.dem.reduce(
      (most, v, i) => Math.max(most, Math.abs(v - before[i])),
      0,
    );
    assert.ok(moved * pack.demScale < 25, `${slug} moves ${moved} steps`);
    const surface = evenGround(pack),
      all = courses(pack),
      { pieces } = shapeWater(pack);
    assert.ok(pieces.byteLength < 5e5, slug + " " + pieces.byteLength);
    assert.ok(all.length);
    for (const { half, path, level } of all)
      path.forEach(([x, z], i) => {
        const deep = surface(x, z) - level[i];
        assert.ok(deep > 0 && deep < 7, `${slug}: ${deep} m at ${[x, z]}`);
        assert.ok(half[i] >= 0.5);
      });
    const widths = all.flatMap((c) => Array.from(c.half, (h) => 2 * h));
    assert.ok(Math.max(...widths) > 3 * Math.min(...widths), slug);
  }
});

test("an outlined river takes its current from its downhill line through a bend", () => {
  const pack = land(
    [
      {
        kind: "river",
        path: [
          [600, 600],
          [0, 600],
          [0, -600],
        ],
      },
      {
        kind: "river",
        lake: true,
        path: [
          [-18, -600],
          [18, -600],
          [18, 582],
          [600, 582],
          [600, 618],
          [-18, 618],
        ],
      },
    ],
    { ground: (x, z) => 900 - 0.04 * (x + z) },
  );
  const angle = riverCurrent(pack);
  assert.ok(Number.isFinite(angle(400, 590)));
  assert.ok(Math.sin(angle(8, 100)) > 0.99, "flows south first");
  assert.ok(Math.cos(angle(400, 590)) > 0.99, "flows east after the bend");
  assert.equal(angle(-1100, 0), null, "a distant river cannot steer a pond");
});
