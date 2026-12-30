import test from "node:test";
import assert from "node:assert/strict";
import { createCanvas } from "@napi-rs/canvas";
import { mapLine, traceLine } from "../engine/lines.js";
import { drawRoutes } from "../engine/routes.js";
import { invented as pack } from "./packs.mjs";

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
    drawRoutes(ctx, new Map([[f, line]]), null, state, 0, view);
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
      unrecorded: () => false,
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
