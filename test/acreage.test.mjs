// Skiable ground, estimated from the mapped runs where a resort reports none.
import test from "node:test";
import assert from "node:assert/strict";
import { acreage } from "../engine/acreage.js";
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
