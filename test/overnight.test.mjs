// What the time of day changes: lifts and trails close for the night, and the day stays as it was
// reported.
import assert from "node:assert/strict";
import { test } from "node:test";
import { conditions } from "../engine/conditions.js";
import { createPack } from "../engine/pack.js";
import { runHolds } from "../engine/snowpack.js";
import { resort } from "./fixtures/resort.mjs";

// The invented resort is in Toronto, five hours behind universal time in winter.
const DATE = "2026-12-27";
const at = (clock, date = DATE) => new Date(`${date}T${clock}:00-05:00`);
const LIFTS = ["tram", "cabin", "bubble"];
const lift = (open, closes) => ({ open, ...(closes && { closes }) });
/** The same for every lift of the resort. */
const each = (value) =>
  Object.fromEntries(resort().lifts.features.map(({ id }) => [id, value]));
const all = (open, closes) => each(lift(open, closes));
const report = (today, read, more = {}) => ({
  illustrative: false,
  fetchedAt: at(read).toISOString(),
  source: "Testberg",
  sourceUrl: "https://example.com/report",
  today: {
    lifts: {},
    closedTrails: ["t1"],
    unreportedTrails: ["b2"],
    ...today,
  },
  ...more,
});
/** The invented resort without a status of its own. `lit` says whether people ski there at night. */
function open({ lit = false, change = {} } = {}) {
  const raw = resort({ operations: undefined, ...change });
  if (!lit) {
    raw.mountain.nightSkiing = { available: false };
    for (const trail of raw.trails.features) delete trail.lit;
  }
  const pack = createPack(raw),
    { day, minutes, instant } = conditions(pack.mountain),
    { ops } = pack,
    find = (id) => pack.find(id);
  return {
    pack,
    ops,
    use: (status, clock) => ops.use(status, at(clock), day, minutes),
    /** The map shows now, at this time. */
    live: (clock) => ops.at(minutes(at(clock))),
    /** Someone picked a time of day. */
    pick: (minute) => ops.at(minute, true),
    scrub: (minute) => ops.scrub(instant("2026-12-26", minute), minute),
    lifts: (previous) => LIFTS.filter((id) => !ops.closed(find(id), previous)),
    trails: (previous) =>
      ["t1", "t2"].filter((id) => !ops.closed(find(id), previous)),
    moving: () => ["cabin", "t2"].filter((id) => ops.running(find(id), false)),
    find,
  };
}
const OPENING = 510,
  MIDDAY = 750,
  END_OF_DAY = 930,
  NIGHT = 1170;

test("when no lift runs at night, the trails that the resort still lists as open are closed", () => {
  const states = { tram: "scheduled", cabin: "scheduled", bubble: "hold" };
  for (const today of [{ lifts: all(false) }, { states }]) {
    const { ops, use, trails, find } = open();
    use(report(today, "03:10"), "03:10");
    assert.deepEqual(trails(false), []);
    assert.equal(ops.rest(false), "night");
    // The resort did list this one as open, and nobody said anything about the other.
    assert.equal(ops.resting(find("t2"), false), true);
    assert.equal(ops.resting(find("t1"), false), false);
    assert.equal(ops.resting(find("b2"), false), false);
  }
});

test("a report that names no lift says nothing about the night", () => {
  const { ops, use, trails } = open();
  use(report({ lifts: {} }, "03:10"), "03:10");
  assert.deepEqual(trails(false), ["t2"]);
  assert.equal(ops.rest(false), null);
});

test("by day, one closed lift closes no trail when nobody reports the others", () => {
  const { ops, use, trails } = open();
  use(report({ lifts: { tram: lift(false) } }, "12:00"), "12:00");
  assert.deepEqual(trails(false), ["t2"]);
  assert.equal(ops.rest(false), null);
});

test("when every lift stands still by day, trails are closed, but not for the night", () => {
  const { ops, use, trails } = open();
  use(report({ lifts: all(false) }, "12:00"), "12:00");
  assert.deepEqual(trails(false), []);
  assert.equal(ops.rest(false), "lifts");
});

test("a lift is closed from its closing time on, and the trails from that of the last one", () => {
  const { ops, use, live, lifts, trails, find } = open();
  use(
    report(
      {
        lifts: {
          tram: lift(true, "15:30"),
          cabin: lift(true, "16:00"),
          bubble: lift(false),
        },
      },
      "15:00",
    ),
    "15:00",
  );
  assert.deepEqual(lifts(false), ["tram", "cabin"]);
  const before = ops.version;
  live("15:29");
  assert.equal(ops.version, before);
  live("15:30");
  assert.deepEqual(lifts(false), ["cabin"]);
  assert.deepEqual(trails(false), ["t2"]);
  assert.notEqual(ops.version, before);
  assert.equal(ops.closes(find("tram"), false), null);
  assert.equal(ops.closes(find("cabin"), false), "16:00");
  live("16:00");
  assert.deepEqual(lifts(false), []);
  assert.deepEqual(trails(false), []);
  assert.equal(ops.rest(false), "night");
});

test("before dawn no lift runs, whatever the report plans for the day", () => {
  for (const closes of [undefined, "16:00", "21:00"])
    for (const clock of ["03:10", "06:59"]) {
      const { ops, use, lifts, trails } = open({ lit: true });
      use(report({ lifts: all(true, closes) }, clock), clock);
      assert.deepEqual([lifts(false), trails(false)], [[], []], clock);
      assert.equal(ops.rest(false), "night");
    }
});

test("a lift that closes after midnight runs until then", () => {
  const { use, live, lifts } = open({ lit: true });
  use(report({ lifts: all(true, "01:00") }, "00:10"), "00:10");
  assert.deepEqual(lifts(false), LIFTS);
  live("01:00");
  assert.deepEqual(lifts(false), []);
  use(report({ lifts: all(true, "01:00") }, "20:00"), "20:00");
  live("23:50");
  assert.deepEqual(lifts(false), LIFTS);
});

test("two o'clock is the latest closing time of a night", () => {
  const { use, live, lifts } = open({ lit: true });
  use(report({ lifts: all(true, "02:00") }, "20:00"), "20:00");
  assert.deepEqual(lifts(false), LIFTS);
  use(report({ lifts: all(true, "02:00") }, "01:30"), "01:30");
  assert.deepEqual(lifts(false), LIFTS);
  live("02:00");
  assert.deepEqual(lifts(false), []);
});

test("a partly open lift keeps the trails open by day, and not in the evening", () => {
  const { use, live, trails } = open();
  const states = { ...each("scheduled"), tram: "partial" };
  use(report({ states }, "12:00"), "12:00");
  assert.deepEqual(trails(false), ["t2"]);
  live("17:00");
  assert.deepEqual(trails(false), []);
});

test("where people ski at night, one closed lift closes no trail in the evening either", () => {
  for (const [lit, left] of [
    [true, ["t2"]],
    [false, []],
  ]) {
    const { use, trails } = open({ lit });
    use(report({ lifts: { tram: lift(false) } }, "19:00"), "19:00");
    assert.deepEqual(trails(false), left);
  }
});

test("a status that a pack brings along follows the clock too", () => {
  const { operations } = resort();
  const map = open({ change: { operations } });
  map.live("12:00");
  const byDay = map.lifts(false);
  assert.ok(byDay.length);
  map.live("18:00");
  assert.deepEqual(map.lifts(false), []);
  assert.equal(map.ops.rest(false), "night");
});

test("without closing times, a report of the day does not open lifts in the evening, and one of the evening does", () => {
  const { use, live, lifts } = open();
  use(report({ lifts: all(true) }, "15:00"), "15:00");
  live("16:59");
  assert.deepEqual(lifts(false), LIFTS);
  live("17:00");
  assert.deepEqual(lifts(false), []);
  use(report({ lifts: all(true) }, "18:30"), "18:30");
  live("21:00");
  assert.deepEqual(lifts(false), LIFTS);
  live("22:00");
  assert.deepEqual(lifts(false), []);
});

test("where people ski at night, a report of the day still counts in the evening", () => {
  const { use, live, lifts } = open({ lit: true });
  use(report({ lifts: all(true) }, "15:00"), "15:00");
  live("20:30");
  assert.deepEqual(lifts(false), LIFTS);
});

test("a map without a report runs lifts in typical hours, and claims nothing about them", () => {
  for (const [lit, clock, runs] of [
    [false, "03:10", false],
    [false, "08:29", false],
    [false, "08:30", true],
    [false, "12:00", true],
    [false, "17:00", false],
    [true, "17:00", true],
    [true, "20:59", true],
    [true, "21:00", false],
  ]) {
    const { ops, live, moving, find } = open({ lit });
    live(clock);
    const name = `${clock} ${lit ? "with" : "without"} night skiing`;
    assert.deepEqual(moving(), runs ? ["cabin", "t2"] : [], name);
    assert.equal(ops.rest(false), runs ? null : "typical", name);
    // Nobody reported that they are closed, so their lines stay as they are.
    for (const id of ["cabin", "t2"])
      assert.equal(ops.closed(find(id), false), false, name);
    assert.equal(ops.known(false), false);
  }
});

test("a picked time of day shows the map at that time, also in the middle of the night", () => {
  const without = open();
  without.live("03:10");
  for (const minute of [OPENING, MIDDAY, END_OF_DAY]) {
    without.pick(minute);
    assert.deepEqual(without.moving(), ["cabin", "t2"]);
  }
  without.pick(NIGHT);
  assert.deepEqual(without.moving(), []);

  // The report lists the lifts of the day to come.
  const planned = open();
  planned.use(report({ lifts: all(true, "15:30") }, "03:10"), "03:10");
  planned.pick(MIDDAY);
  assert.deepEqual(planned.lifts(false), LIFTS);
  // A newer report arrives, and the picked time stays.
  planned.use(report({ lifts: all(true, "15:30") }, "03:20"), "03:20");
  assert.deepEqual(planned.lifts(false), LIFTS);
  assert.deepEqual(planned.trails(false), ["t2"]);

  // A report of the night that opens no lift says nothing about the trails at noon.
  const night = open();
  night.use(report({ lifts: all(false) }, "03:10"), "03:10");
  night.pick(MIDDAY);
  assert.deepEqual(night.trails(false), ["t2"]);
  night.pick(NIGHT);
  assert.deepEqual(night.trails(false), []);
});

const snapshot = (clock, lifts) => ({
  at: at(clock, "2026-12-26").toISOString(),
  lifts,
  closedTrails: ["t1"],
  unreportedTrails: [],
});
const yesterday = (...snapshots) =>
  report({ lifts: all(false) }, "03:10", {
    previousDay: { date: "2026-12-26", snapshots },
  });

test("the day before shows its open lifts from Opening to End of Day, and its night is closed", () => {
  const { ops, use, scrub, lifts, trails } = open();
  use(
    yesterday(
      snapshot("03:20", all(false)),
      snapshot("12:00", all(true, "15:30")),
      snapshot("22:05", all(false)),
    ),
    "03:10",
  );
  for (const minute of [OPENING, MIDDAY, END_OF_DAY]) {
    scrub(minute);
    assert.deepEqual(lifts(true), LIFTS, String(minute));
    assert.deepEqual(trails(true), ["t2"], String(minute));
    assert.equal(ops.rest(true), null);
  }
  for (const minute of [180, NIGHT]) {
    scrub(minute);
    assert.deepEqual(lifts(true), [], String(minute));
    assert.deepEqual(trails(true), [], String(minute));
  }
});

test("Opening shows the morning report, and only one of the night waits for the next", () => {
  const { use, scrub, lifts } = open();
  const morning = { ...all(false), cabin: lift(true) };
  use(
    yesterday(
      snapshot("06:50", all(false)),
      snapshot("08:00", morning),
      snapshot("12:00", all(true)),
    ),
    "03:10",
  );
  scrub(OPENING);
  assert.deepEqual(lifts(true), ["cabin"]);
  scrub(MIDDAY);
  assert.deepEqual(lifts(true), LIFTS);
});

test("a snapshot from just before the lifts open does not close the trails of that day", () => {
  const { ops, use, scrub, trails } = open();
  const early = {
    ...snapshot("09:00", {}),
    states: each("scheduled"),
  };
  use(yesterday(early), "03:10");
  for (const minute of [OPENING, MIDDAY, END_OF_DAY]) {
    scrub(minute);
    assert.deepEqual(trails(true), ["t2"], String(minute));
    assert.equal(ops.rest(true), null);
  }
});

test("snapshots of the night alone do not close the trails of that day", () => {
  const { use, scrub, trails } = open();
  use(yesterday(snapshot("22:05", all(false))), "03:10");
  scrub(MIDDAY);
  assert.deepEqual(trails(true), ["t2"]);
  scrub(NIGHT);
  assert.deepEqual(trails(true), []);
});

test("runs that close for the night stay on the map and hold as much snow as by day", () => {
  const { pack, ops, use, live, find } = open();
  use(report({ lifts: all(true, "16:00") }, "15:00"), "15:00");
  const day = runHolds(pack, false);
  live("20:00");
  assert.deepEqual(runHolds(pack, false), day);
  assert.equal(ops.visible(find("t2"), false, false), true);
  assert.equal(ops.visible(find("t1"), false, false), false);
});

test("closed for the night, no ground counts as open", () => {
  const { ops, use, live } = open();
  const today = { lifts: all(true, "16:00"), openAcres: 300, totalAcres: 900 };
  use(report(today, "15:00"), "15:00");
  assert.deepEqual(ops.acres(false), { open: 300, total: 900 });
  live("20:00");
  assert.deepEqual(ops.acres(false), { open: 0, total: 900 });
});
