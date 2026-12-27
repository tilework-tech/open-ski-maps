import assert from "node:assert/strict";
import { test } from "node:test";
import { conditions } from "../engine/conditions.js";
import { createPack } from "../engine/pack.js";
import { resort } from "./fixtures/resort.mjs";

const now = new Date("2026-12-27T18:00:00Z");
const live = (change = {}) => ({
  illustrative: false,
  fetchedAt: "2026-12-27T17:00:00Z",
  source: "Testberg",
  sourceUrl: "https://example.com/report",
  today: {
    lifts: { tram: { open: false }, cabin: { open: true } },
    closedTrails: ["t1"],
    unreportedTrails: ["b2"],
  },
  ...change,
});
const open = () => {
  const pack = createPack(resort());
  return { ops: pack.ops, find: (id) => pack.find(id) };
};
const everything = ({ ops, find }) =>
  ["tram", "cabin", "bubble", "t1", "b2"].map((id) => [
    ops.closed(find(id), false),
    ops.closed(find(id), true),
    ops.wait(find(id), false),
  ]);

test("live status replaces the sample, waits included", () => {
  const { ops, find } = open();
  assert.equal(ops.wait(find("cabin"), false), 3);
  assert.equal(ops.use(live(), now), true);
  assert.equal(ops.illustrative, false);
  assert.equal(ops.closed(find("tram"), false), true);
  assert.equal(ops.closed(find("cabin"), false), false);
  assert.equal(ops.closed(find("t1"), false), true);
  assert.equal(ops.wait(find("cabin"), false), null);
});

test("what the source leaves out has no status, and neither does yesterday", () => {
  const { ops, find } = open();
  assert.equal(ops.reported(find("bubble"), false), true);
  ops.use(live(), now);
  for (const [id, today] of [
    ["tram", true],
    ["cabin", true],
    ["bubble", false],
    ["t1", true],
    ["b2", false],
  ]) {
    assert.equal(ops.reported(find(id), false), today, id);
    assert.equal(ops.reported(find(id), true), false, id);
    assert.equal(ops.closed(find(id), true), false, id);
  }
});

test("status that is old, dated ahead, illustrative or malformed is refused", () => {
  const before = everything(open());
  for (const bad of [
    undefined,
    null,
    "open",
    [],
    {},
    live({ fetchedAt: "2026-12-27T05:00:00Z" }),
    live({ fetchedAt: "2026-12-28T17:00:00Z" }),
    live({ fetchedAt: "today" }),
    live({ illustrative: true }),
    live({ source: { toString: 1, valueOf: 1 } }),
    live({ sourceUrl: { toString: 1, valueOf: 1 } }),
    live({ today: undefined }),
    live({ today: { lifts: [], closedTrails: "t1" } }),
    live({ today: { lifts: { tram: null }, closedTrails: [] } }),
    live({ today: { lifts: { tram: { open: "no" } }, closedTrails: [] } }),
  ]) {
    const map = open();
    assert.equal(map.ops.use(bad, now), false, JSON.stringify(bad));
    assert.deepEqual(everything(map), before);
    assert.equal(map.ops.illustrative, true);
  }
});

test("a map goes back to its sample when live status ends", () => {
  const map = open(),
    before = everything(map);
  map.ops.use(live(), now);
  assert.notDeepEqual(everything(map), before);
  map.ops.use(live(), new Date("2026-12-28T18:00:00Z"));
  assert.deepEqual(everything(map), before);
});

test("a source link that is not a web address is dropped", () => {
  const { ops } = open();
  ops.use(live({ sourceUrl: "javascript:alert(1)" }), now);
  assert.equal(ops.sourceUrl, "");
  ops.use(live(), now);
  assert.equal(ops.sourceUrl, "https://example.com/report");
});

test("a retired lift stays closed under live status", () => {
  const raw = resort();
  raw.lifts.features.find((l) => l.id === "cabin").retired = true;
  const pack = createPack(raw);
  pack.ops.use(live(), now);
  assert.equal(pack.ops.closed(pack.find("cabin"), false), true);
});

test("status from last night does not count as today", () => {
  const pack = createPack(resort()),
    { day, zone } = conditions(pack.mountain);
  assert.match(zone, /ET|EST|EDT/);
  // Midnight at the resort is 05:00 here, and the date stays the same.
  const status = live({ fetchedAt: "2026-12-28T03:00:00Z" });
  const at = (time) => pack.ops.use(status, new Date(time), day);
  assert.equal(at("2026-12-28T04:30:00Z"), true);
  assert.equal(at("2026-12-28T05:30:00Z"), false);
});
