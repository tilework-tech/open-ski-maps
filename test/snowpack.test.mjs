// How much bare rock a mountain shows for the snow that was reported.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bareSlopes } from "../engine/snowpack.js";

// A tall mountain, and no new snow.
const slopes = (snow, more) => bareSlopes({ snow, vertical: 1000, ...more });
const depth = (inches) => slopes({ base_in: inches, baseMax_in: inches });

test("without a report, rock shows where it does on every other map", () => {
  const usual = slopes(null);
  assert.equal(usual.off.base, 36.5);
  assert.equal(usual.off.summit, 36.5);
  // Neither a report without depths nor one without new snow changes that.
  assert.deepEqual(slopes({ new24h_in: 0 }), usual);
  assert.deepEqual(slopes(null, { fresh: { base: 0, summit: 0 } }), usual);
  assert.deepEqual(
    slopes(null, { fresh: { base: null, summit: undefined } }),
    usual,
  );
});

test("thin snow leaves a slope of 33 degrees bare, and deep snow fills one of 45", () => {
  for (const inches of [0, 5, 15]) {
    const { base } = depth(inches).off;
    assert.ok(base >= 27 && base < 31, `${inches} in: bare from ${base}`);
  }
  for (const inches of [90, 120, 150, 300]) {
    const { base } = depth(inches).off;
    assert.ok(base > 45 && base <= 51, `${inches} in: bare from ${base}`);
  }
  // A usual depth in the middle of winter looks like a map without a report.
  const { base } = depth(40).off;
  assert.ok(Math.abs(base - 36.5) < 1, "40 in: bare from " + base);
});

test("more snow never bares more rock, at any height, on a run or off it", () => {
  let last = depth(0);
  for (let inches = 5; inches <= 500; inches += 5) {
    const now = depth(inches);
    for (const where of ["off", "open"])
      for (const end of ["base", "summit"])
        assert.ok(now[where][end] >= last[where][end], `${inches} in ${where}`);
    last = now;
  }
});

test("new snow covers rock, as reported or as measured by weather stations", () => {
  const settled = slopes({ base_in: 40, baseMax_in: 40 }).off.base,
    storm = slopes({ base_in: 40, baseMax_in: 40, new24h_in: 18 }).off.base;
  assert.ok(storm > settled + 2, `${storm} after a storm, ${settled} before`);
  const measured = slopes(null, { fresh: { base: 0, summit: 18 } }).off;
  assert.equal(measured.base, slopes(null).off.base);
  assert.ok(measured.summit > measured.base + 2);
  // The resort knows better than a forecast grid.
  assert.deepEqual(
    slopes({ new24h_in: 2 }, { fresh: { base: 30, summit: 30 } }),
    slopes({ new24h_in: 2 }),
  );
});

test("the top of a mountain holds more snow than its foot", () => {
  const both = slopes({ base_in: 20, baseMax_in: 90 }).off;
  assert.ok(both.summit > both.base + 10, JSON.stringify(both));
  // The feed may give the two depths in any order.
  assert.deepEqual(slopes({ base_in: 90, baseMax_in: 20 }).off, both);
  for (const one of [{ base_in: 30 }, { baseMax_in: 50 }]) {
    const tall = slopes(one).off,
      low = slopes(one, { vertical: 60 }).off;
    assert.ok(tall.summit > tall.base + 1, JSON.stringify(tall));
    assert.ok(low.summit - low.base < tall.summit - tall.base);
  }
  const none = slopes({ base_in: 0 }).off;
  assert.equal(none.base, none.summit);
});

test("an open run holds snow on steeper ground than the slope beside it, and less when snow is thin", () => {
  for (const inches of [0, 20, 40, 80, 150, 400]) {
    const { off, open } = depth(inches);
    for (const end of ["base", "summit"]) {
      assert.ok(open[end] > off[end], `${inches} in`);
      // Nothing makes a wall skiable.
      assert.ok(open[end] < 53, `${inches} in: ${open[end]}`);
    }
  }
  assert.ok(depth(40).open.base > 45, "a chute of 45 degrees in midwinter");
  assert.ok(depth(5).open.base < 40, "the same chute in a dry spell");
});
