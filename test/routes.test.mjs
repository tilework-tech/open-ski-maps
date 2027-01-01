import test from "node:test";
import assert from "node:assert/strict";
import { createCanvas } from "@napi-rs/canvas";
import { drape, mapLine, traceLine } from "../engine/lines.js";
import { layLines } from "../engine/linework.js";
import { createPack } from "../engine/pack.js";
import { ribbons } from "../engine/ribbons.js";
import { drawRoutes } from "../engine/routes.js";
import { snowLines } from "../engine/snowlines.js";
import { resort } from "./fixtures/resort.mjs";
import { invented as pack, load } from "./packs.mjs";

const ink = {
  novice: [0, 162, 85],
  easy: [0, 162, 85],
  intermediate: [0, 101, 230],
  advanced: [34, 40, 53],
  expert: [8, 12, 22],
};
test("the invented resort closes exactly the runs its file lists", () => {
  const shut = (previous) =>
    pack.trails.filter((t) => pack.ops.closed(t, previous)).map((t) => t.id);
  assert.deepEqual(shut(false), ["t4"]);
  assert.deepEqual(shut(true), ["t3"]);
});
test("every grade keeps its color, and closures fade it", () => {
  const trails = pack.trails.filter((t) => t.difficulty);
  const lines = new Map(
    trails.map((t, i) => {
      const line = mapLine([
        [3, 0, i * 12 + 6.5],
        [28, 0, i * 12 + 6.5],
      ]);
      line.screen.set([3, i * 12 + 6.5, 28, i * 12 + 6.5]);
      return [t, line];
    }),
  );
  function render(previous, closed) {
    const ctx = createCanvas(32, 12 * lines.size).getContext("2d");
    drawRoutes(ctx, lines, null, {
      ops: pack.ops,
      previous,
      layers: { trails: true, closed },
    });
    const { data } = ctx.getImageData(16, 0, 1, 12 * lines.size);
    return (i, dy = 0) =>
      Array.from(data.slice((12 * i + 6 + dy) * 4, (12 * i + 7 + dy) * 4));
  }
  for (const previous of [false, true]) {
    const open = render(previous, false),
      all = render(previous, true);
    trails.forEach((t, i) => {
      // Expert lines have a light center stripe.
      const dy = t.difficulty === "expert" ? 1 : 0,
        px = all(i, dy),
        strong = ink[t.difficulty];
      if (t.id !== (previous ? "t3" : "t4")) {
        assert.deepEqual(px, [...strong, 255], t.name);
        assert.deepEqual(open(i, dy), px, t.name);
        return;
      }
      const [r, g, b, a] = px;
      assert.equal(open(i, dy)[3], 0, t.name);
      assert.ok(a > 55 && a < 178, t.name);
      assert.ok(
        Math.max(r, g, b) - Math.min(r, g, b) <
          Math.max(...strong) - Math.min(...strong),
        t.name,
      );
    });
  }
});
test("a line breaks where the ground hides it and far outside the picture", () => {
  const line = mapLine(Array.from({ length: 7 }, (_, i) => [i, 0, 0]));
  // Along the middle, with the third point hidden and the end far away.
  [5, 15, 25, 35, 45, 400, 900].forEach((x, i) =>
    line.screen.set([x, 10.5], i * 2),
  );
  line.hidden[2] = 1;
  const ctx = createCanvas(60, 20).getContext("2d");
  assert.ok(traceLine(ctx, line), "a part is in view");
  ctx.stroke();
  const { data } = ctx.getImageData(0, 10, 60, 1);
  const drawn = (x) => data[x * 4 + 3] > 0;
  assert.deepEqual([10, 20, 30, 40, 55].map(drawn), [
    true,
    false,
    false,
    true,
    true,
  ]);
  line.hidden.fill(1);
  assert.ok(!traceLine(ctx, line), "nothing is in view");
});
test("on a sharp screen lines keep their place and width, and still end at its edge", () => {
  // The same picture of 60 by 20, once in three times as many pixels.
  const [plain, sharp] = [1, 3].map((ratio) => {
    const line = mapLine([
        [0, 0, 0],
        [1, 0, 0],
        [2, 0, 0],
      ]),
      ctx = createCanvas(60 * ratio, 20 * ratio).getContext("2d");
    line.screen.set([5, 10, 30, 10, 58, 10]);
    ctx.scale(ratio, ratio);
    const f = pack.trails.find((f) => f.difficulty === "intermediate"),
      state = { ops: pack.ops, layers: { trails: true, closed: true } },
      view = { width: 60, height: 20 };
    drawRoutes(ctx, new Map([[f, line]]), null, state, view);
    const { data } = ctx.getImageData(20 * ratio, 0, 1, 20 * ratio);
    let covered = 0;
    for (let i = 3; i < data.length; i += 4) covered += data[i] / 255;
    // Beyond the right edge there is nothing left to stroke.
    line.screen.set([90, 10, 120, 10, 150, 10]);
    return { covered: covered / ratio, beyond: traceLine(ctx, line, view) };
  });
  assert.ok(Math.abs(plain.covered - sharp.covered) < 0.1);
  assert.deepEqual([plain.beyond, sharp.beyond], [0, 0]);
});

/** One trail drawn from left to right, as RGBA rows. */
function strip(change, { closed = false, length = 300 } = {}) {
  const f = {
      id: "t",
      type: "trail",
      difficulty: "advanced",
      path: [
        [0, 0],
        [1, 0],
      ],
      ...change,
    },
    line = mapLine([
      [0, 0, 0],
      [1, 0, 0],
    ]);
  line.screen.set([10, 20.5, 10 + length, 20.5]);
  const canvas = createCanvas(length + 20, 41),
    ctx = canvas.getContext("2d");
  drawRoutes(ctx, new Map([[f, line]]), null, {
    ops: {
      visible: () => true,
      closed: () => closed,
      running: () => !closed,
      grooming: () => null,
      groomedLine: () => null,
    },
    layers: { trails: true, closed: true },
  });
  const { data } = ctx.getImageData(0, 0, canvas.width, 41);
  return (x, y) =>
    Array.from(data.slice(4 * (y * canvas.width + x)).slice(0, 4));
}
/** Computed lines on their way across the picture, drawn as [x, y] points. */
function computedLines(...lines) {
  const projections = new Map(
    lines.map(({ points, approach }, i) => {
      const flat = (list) =>
        Object.assign(mapLine(list.map(([x, y]) => [x, 0, y])), {
          screen: Float64Array.from(list.flat()),
        });
      return [
        { id: "corridor-" + i, type: "corridor" },
        Object.assign(flat(points), { approach: approach && flat(approach) }),
      ];
    }),
  );
  const canvas = createCanvas(320, 41),
    ctx = canvas.getContext("2d");
  drawRoutes(ctx, projections, null, { ops: {}, layers: {} });
  const { data } = ctx.getImageData(0, 0, 320, 41);
  return (x, y) => Array.from(data.slice(4 * (y * 320 + x)).slice(0, 4));
}
const count = (at, length, y, test) =>
  Array.from({ length }, (_, i) => at(10 + i, y)).filter(test).length;

test("a glade line is broken and has trees along it, and a cleared run is solid", () => {
  for (const difficulty of ["easy", "intermediate", "advanced", "expert"]) {
    const run = strip({ difficulty }),
      glade = strip({ difficulty, glade: true });
    const [r, g, b] = ink[difficulty],
      // Beside the light stripe in the middle of an expert line.
      y = difficulty === "expert" ? 21 : 20,
      own = (px) =>
        Math.abs(px[0] - r) + Math.abs(px[1] - g) + Math.abs(px[2] - b) < 12;
    assert.ok(count(run, 300, y, own) > 290, difficulty + " run");
    const kept = count(glade, 300, y, own);
    assert.ok(kept > 90 && kept < 240, `${difficulty} glade: ${kept}`);
    // The trees stand clear of the line, where a cleared run draws nothing.
    const beside = (at) =>
      [12, 13, 14].reduce((n, y) => n + count(at, 300, y, (px) => px[3]), 0);
    assert.equal(beside(run), 0);
    assert.ok(beside(glade) > 10, difficulty + " trees");
  }
});
test("even a glade that is a few pixels long shows a tree, and a closed one fades", () => {
  /** How strongly each pixel beside the line is drawn, on both sides of it. */
  const beside = (at, length) =>
    [11, 12, 13, 14, 27, 28, 29, 30].flatMap((y) =>
      Array.from({ length }, (_, i) => at(10 + i, y)[3]),
    );
  const short = strip({ glade: true }, { length: 24 });
  assert.ok(beside(short, 24).filter(Boolean).length > 8);
  const [open, shut] = [false, true].map((closed) =>
    Math.max(...beside(strip({ glade: true }, { closed }), 300)),
  );
  assert.ok(shut > 0 && shut < open * 0.75, `${shut} of ${open}`);
});

test("the way up to a computed line is dotted, and lighter than the line", () => {
  const at = computedLines({
    points: [
      [160, 10.5],
      [310, 10.5],
    ],
    approach: [
      [10, 30.5],
      [150, 30.5],
    ],
  });
  const inked = (y, from, length) =>
    Array.from({ length }, (_, i) => at(from + i, y)[3]).filter((a) => a > 200)
      .length / length;
  const way = inked(30, 10, 140);
  assert.ok(way > 0.1 && way < 0.8, String(way));
  assert.ok(way < inked(10, 160, 150));
});
/** Trails of a pack, each drawn from left to right in a row of its own. */
function rows(pack, ids, layers = {}, spotlight = false) {
  const HIGH = 40,
    WIDE = 300,
    lines = new Map(
      ids.map((id, row) => {
        const f = pack.find(id),
          line = mapLine(f.path.map(([x, z]) => [x, 0, z])),
          last = f.path.length - 1;
        f.path.forEach((_, i) =>
          line.screen.set([(WIDE * i) / last, HIGH * row + 20.5], i * 2),
        );
        return [f, line];
      }),
    ),
    canvas = createCanvas(WIDE, HIGH * ids.length),
    ctx = canvas.getContext("2d");
  drawRoutes(ctx, lines, null, {
    ops: pack.ops,
    previous: false,
    spotlight,
    layers: { trails: true, closed: false, ...layers },
  });
  const { data } = ctx.getImageData(0, 0, WIDE, canvas.height);
  const at = (id, x, aside = 0) =>
    Array.from(
      data.slice(4 * ((ids.indexOf(id) * HIGH + 20 + aside) * WIDE + x)),
    ).slice(0, 4);
  return {
    at,
    /** Drawn pixels beside the line, where a plain run draws nothing. */
    beside: (id, from = 0, to = WIDE) =>
      [-4, 4].reduce((n, aside) => {
        for (let x = from; x < to; x++) if (at(id, x, aside)[3]) n++;
        return n;
      }, 0),
  };
}
const live = (pack, today) =>
  assert.ok(
    pack.ops.use({
      fetchedAt: new Date().toISOString(),
      today: { lifts: {}, closedTrails: [], unreportedTrails: [], ...today },
    }),
  );

test("a groomed run has ribs beside its line, and keeps the color of its grade", () => {
  const pack = createPack(resort());
  const ribbed = () => {
    const { beside, at } = rows(pack, ["t1", "t2", "t3"]);
    // The line itself stays whole, without a gap or a stain from the ribs.
    for (const [id, grade] of [
      ["t1", "novice"],
      ["t2", "easy"],
      ["t3", "intermediate"],
    ])
      for (let x = 2; x < 298; x++)
        assert.deepEqual(at(id, x), [...ink[grade], 255]);
    return ["t1", "t2", "t3"].filter((id) => {
      if (!beside(id)) return false;
      // Light and dark in turn, and not one band.
      const shades = Array.from(
        { length: 60 },
        (_, i) => at(id, 100 + i, 4)[0],
      );
      const turns = shades.filter(
        (v, i) => i && v > 150 !== shades[i - 1] > 150,
      );
      assert.ok(turns.length > 10, `${id}: ${turns.length} turns`);
      return true;
    });
  };
  assert.deepEqual(ribbed(), ["t2"]);
  live(pack, { groomedTrails: ["t1", "t3"] });
  assert.deepEqual(ribbed(), ["t1", "t3"]);
  live(pack, { groomedTrails: [] });
  assert.deepEqual(ribbed(), []);
});
test("a run that is groomed in part has ribs only there", () => {
  const pack = load("mammoth-mountain"),
    id = "87208043",
    // OpenStreetMap tags its first 16 points as groomed.
    end = Math.round((300 * 15) / (pack.find(id).path.length - 1)),
    { beside } = rows(pack, [id]);
  assert.ok(beside(id, 0, end - 4) > end);
  assert.equal(beside(id, end + 4), 0);
});
test("the spotlight dims every run that is not groomed, and closes nothing", () => {
  const pack = createPack(resort());
  live(pack, { groomedTrails: ["t2"], closedTrails: ["t4"] });
  const ids = ["t1", "t2", "t3", "t4"],
    { at } = rows(pack, ids, {}, true);
  assert.deepEqual(at("t2", 150), [...ink.easy, 255]);
  for (const id of ["t1", "t3"]) {
    const [, , , alpha] = at(id, 150);
    assert.ok(alpha > 40 && alpha < 170, `${id} is faint: ${alpha}`);
  }
  // Closed runs stay an option.
  assert.equal(at("t4", 150)[3], 0);
});
test("the spotlight finds a groomed run that is not open yet, and keeps it faded", () => {
  const pack = createPack(resort());
  live(pack, {
    groomedTrails: ["t1", "t2"],
    unreportedTrails: ["t2", "t3"],
    closedTrails: ["t1", "t4"],
  });
  const ids = ["t1", "t2", "t3", "t4"],
    shown = (spotlight) => {
      const { at } = rows(pack, ids, {}, spotlight);
      return ids.filter((id) => at(id, 150)[3] > 100);
    };
  assert.deepEqual(shown(false), []);
  assert.deepEqual(shown(true), ["t1", "t2"]);
  const { at } = rows(pack, ids, {}, true);
  for (const id of ["t1", "t2"])
    assert.notDeepEqual(at(id, 150), [...ink.easy, 255]);
});

/** A map whose resort reports today, but whose day before nobody recorded. */
function unrecorded() {
  const { ops } = createPack(resort({ operations: undefined }));
  const now = new Date("2026-12-27T18:00:00Z"),
    day = (time) => new Date(time).toISOString().slice(0, 10);
  const status = {
    fetchedAt: "2026-12-27T17:00:00Z",
    source: "Testberg",
    today: { lifts: { tram: { open: false } }, closedTrails: ["shut"] },
  };
  assert.ok(ops.use(status, now, day));
  assert.equal(ops.known(true), false);
  return ops;
}
/** Everything in the picture of one feature. */
function picture(draw, f) {
  const canvas = createCanvas(320, 60),
    ctx = canvas.getContext("2d");
  const shape = f.area
      ? [10, 15, 300, 15, 300, 45, 10, 45, 10, 15]
      : [10, 30.5, 300, 30.5],
    line = mapLine(Array.from({ length: shape.length / 2 }, () => [0, 0, 0]));
  line.screen.set(shape);
  draw(ctx, new Map([[f, line]]));
  return Buffer.from(ctx.getImageData(0, 0, canvas.width, canvas.height).data);
}
test("a day before that nobody recorded has the lines of a map without a report", () => {
  const plain = createPack(resort({ operations: undefined })).ops,
    ops = unrecorded(),
    layers = { trails: true, lifts: true, closed: false };
  const trails = Object.keys(ink).flatMap((difficulty) =>
    [{}, { glade: true }, { area: true }, { area: true, glade: true }].map(
      (kind, i) => ({ id: difficulty + i, type: "trail", difficulty, ...kind }),
    ),
  );
  // Today's report closes these two, which says nothing about the day before.
  trails.push({ id: "shut", type: "trail", difficulty: "easy" });
  const lifts = [{ id: "tram", type: "lift" }];
  for (const f of [...trails, ...lifts]) {
    const draw = (state) => (ctx, lines) =>
      f.type === "lift"
        ? ribbons(ctx, lines, state, 4000)
        : drawRoutes(ctx, lines, state.highlight, state);
    for (const highlight of [null, f]) {
      const [today, before] = [
        { ops: plain, previous: false, layers, highlight },
        { ops, previous: true, layers, highlight },
      ].map((state) => picture(draw(state), f));
      assert.ok(today.some(Boolean), "something is drawn");
      assert.ok(today.equals(before), `${f.id} ${highlight ? "selected" : ""}`);
    }
  }
});
test("a draped line follows the drawn ground between its points, and no point is wasted", () => {
  const ground = (x, z) => 40 * Math.sin(x / 130) + 25 * Math.cos(z / 90),
    path = [
      [-400, 10],
      [150, 220],
      [700, 180],
    ],
    { points, stops } = drape(path, ground, { within: 0.25 });
  assert.deepEqual(
    stops.map((i) => [points[i][0], points[i][2]]),
    path,
  );
  let worst = 0;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    for (let t = 0; t <= 1; t += 0.05) {
      const [x, y, z] = a.map((v, k) => v + (b[k] - v) * t);
      worst = Math.max(worst, Math.abs(ground(x, z) - y));
    }
  }
  // Twice the limit, because a hump can lie between two places that were measured.
  assert.ok(worst < 0.5, worst + " m from the ground");
  assert.ok(points.length < 60, points.length + " points for 1,100 m");
  // Flat ground needs the points of the path alone.
  assert.equal(drape(path, () => 7, { within: 0.25 }).points.length, 3);
  // Without a limit, every look at the ground stays.
  const close = drape(path, () => 7, { apart: 10 }).points;
  for (let i = 1; i < close.length; i++)
    assert.ok(
      Math.hypot(
        close[i][0] - close[i - 1][0],
        close[i][2] - close[i - 1][2],
      ) <= 10.001,
    );
});
test("a draped line keeps the ends of a part, even where it runs straight", () => {
  const path = [
      [0, 0],
      [40, 0],
      [300, 0],
      [500, 0],
    ],
    { points, stops } = drape(path, () => 7, { within: 1, keep: [1, 2] });
  assert.deepEqual(
    stops.map((i) => points[i][0]),
    [0, 40, 300, 500],
  );
});
test("the 3D map has room for every line, whatever a report says and whoever is chosen", () => {
  for (const slug of ["mount-bohemia", "killington", "whistler-blackcomb"]) {
    const pack = load(slug);
    assert.ok(
      pack.ops.use({
        fetchedAt: new Date().toISOString(),
        today: {
          lifts: {},
          closedTrails: [],
          unreportedTrails: [],
          groomedTrails: pack.trails.map((f) => f.id),
        },
      }),
    );
    const { scene, update } = snowLines(pack, layLines(pack), null),
      longest = pack.trails.reduce((a, b) =>
        b.path.length > a.path.length ? b : a,
      );
    update({
      ops: pack.ops,
      previous: false,
      style: 1,
      offered: true,
      shows: () => true,
      layers: { trails: true, closed: true },
      highlight: longest,
    });
    scene.traverse(({ name, geometry }) => {
      if (!geometry?.isInstancedBufferGeometry) return;
      for (const attribute of Object.values(geometry.attributes))
        if (attribute.isInstancedBufferAttribute)
          assert.ok(
            geometry.instanceCount <= attribute.count,
            `${slug} ${name}: ${geometry.instanceCount} of ${attribute.count}`,
          );
    });
  }
});
