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
