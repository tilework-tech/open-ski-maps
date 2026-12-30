// Skiable ground, estimated from the mapped runs where a resort reports none.
import test from "node:test";
import assert from "node:assert/strict";
import { acreage, patches } from "../engine/acreage.js";
import { createPack } from "../engine/pack.js";
import { resort } from "./fixtures/resort.mjs";

const ACRE = 4046.86;
/** The estimate for a resort with only these runs, in acres. */
function estimate(trails, change = {}) {
  const raw = resort({ operations: undefined, ...change });
  raw.trails.features = trails.map((t, i) => ({
    id: "r" + i,
    name: "Run " + i,
    difficulty: "easy",
    ...t,
  }));
  return acreage(createPack(raw));
}
const close = (value, expected, share = 0.06) =>
  assert.ok(
    Math.abs(value - expected) < expected * share,
    `${value} instead of ${expected}`,
  );
const straight = (z, length = 1000) => ({
  path: [
    [-length / 2, z],
    [length / 2, z],
  ],
});

test("a run counts for its length and a usual width, and a wider one for more", () => {
  close(estimate([straight(0)]).total, (1000 * 40) / ACRE);
  close(
    estimate([{ ...straight(0), width_m: 100 }]).total,
    (1000 * 100) / ACRE,
    0.12,
  );
});
test("an area counts for what is inside its outline", () => {
  const path = [
    [0, 0],
    [600, 0],
    [600, 400],
    [0, 400],
    [0, 0],
  ];
  close(estimate([{ area: true, path }]).total, (600 * 400) / ACRE);
});
test("ground that two runs share counts once", () => {
  const once = estimate([straight(0)]).total;
  close(estimate([straight(0), straight(0)]).total, once, 0.01);
  close(estimate([straight(0), straight(300)]).total, 2 * once, 0.02);
});
test("only the runs that are open count as open", () => {
  const { total, of } = estimate([straight(0), straight(300, 500)]);
  close(
    of((t) => t.id === "r0"),
    total * (2 / 3),
  );
  assert.equal(
    of(() => false),
    0,
  );
});
test("a map without runs has no estimate", () => {
  assert.equal(estimate([]).total, 0);
});
test("patches give the same open ground without the shapes of the runs", () => {
  const raw = resort({ operations: undefined }),
    crossing = {
      path: [
        [0, -400],
        [0, 400],
      ],
    };
  raw.trails.features = [
    { id: "a", ...straight(0) },
    { id: "b", ...straight(10, 600) },
    { id: "c", ...crossing },
    { id: "gone", ...straight(300), retired: true },
  ].map((t) => ({ name: t.id, difficulty: "easy", ...t }));
  const pack = createPack(raw),
    ground = acreage(pack),
    parts = patches(pack);
  const under = (open) =>
    parts
      .filter(([, ids]) => ids.some((id) => open.includes(id)))
      .reduce((sum, [acres]) => sum + acres, 0);
  for (const open of [[], ["a"], ["c"], ["a", "b"], ["b", "c"]])
    assert.ok(
      Math.abs(under(open) - ground.of((t) => open.includes(t.id))) < 0.1,
      open.join(),
    );
  assert.ok(Math.abs(under(["a", "b", "c"]) - ground.total) < 0.1);
  assert.equal(under(["gone"]), 0);
});
