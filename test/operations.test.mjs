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
const open = (change) => {
  const raw = resort(change),
    pack = createPack(raw),
    { day } = conditions(pack.mountain);
  return {
    ops: pack.ops,
    find: (id) => pack.find(id),
    use: (status, at = now) => pack.ops.use(status, new Date(at), day),
  };
};
const IDS = ["tram", "cabin", "bubble", "old", "t1", "t2", "t4", "b2"];
const everything = ({ ops, find }) =>
  [false, true].map((previous) => ({
    known: ops.known(previous),
    features: IDS.map((id) => [
      ops.closed(find(id), previous),
      ops.reported(find(id), previous),
      ops.wait(find(id), previous),
      ops.groomingList(previous) ?? null,
    ]),
  }));

test("a sample in a pack is never a status", () => {
  const { operations } = resort();
  const map = open({ operations: { ...operations, illustrative: true } });
  assert.deepEqual(
    everything(map),
    everything(open({ operations: undefined })),
  );
  for (const { known, features } of everything(map)) {
    assert.equal(known, false);
    for (const status of features)
      assert.deepEqual(status, [false, false, null, null]);
  }
});

test("live status says what is open, closed and not reported today", () => {
  const { ops, find, use } = open({ operations: undefined });
  assert.equal(use(live()), true);
  assert.equal(ops.live, true);
  assert.equal(ops.closed(find("tram"), false), true);
  assert.equal(ops.closed(find("cabin"), false), false);
  assert.equal(ops.closed(find("t1"), false), true);
  for (const [id, today] of [
    ["tram", true],
    ["cabin", true],
    ["bubble", false],
    ["t1", true],
    ["b2", false],
  ])
    assert.equal(ops.reported(find(id), false), today, id);
  // It says nothing about the day before.
  assert.equal(ops.known(true), false);
  assert.equal(ops.closed(find("tram"), true), false);
});

test("a trail that the report does not list has no status", () => {
  const { ops, find, use } = open({ operations: undefined });
  const { lifts, closedTrails } = live().today;
  use(live({ today: { lifts, closedTrails } }));
  assert.equal(ops.reported(find("t1"), false), true);
  assert.equal(ops.closed(find("t1"), false), true);
  assert.equal(ops.reported(find("t2"), false), false);
});
test("what a report leaves out is drawn as closed, on the days that have a report", () => {
  const { ops, find, use } = open({ operations: undefined });
  const shut = (previous) =>
    ["cabin", "bubble", "t1", "t2", "t3"].filter((id) =>
      ops.closed(find(id), previous),
    );
  // Without any report the map claims nothing.
  assert.deepEqual([shut(false), shut(true)], [[], []]);
  const today = { ...live().today, unreportedTrails: ["t2"] };
  use(live({ today }));
  assert.deepEqual(shut(false), ["bubble", "t1", "t2"]);
  assert.deepEqual(shut(true), [], "nobody reported on yesterday");
  assert.equal(ops.visible(find("t2"), false, false), false);
  assert.equal(ops.visible(find("t2"), false, true), true);
  use(
    live({
      today,
      previousDay: {
        date: "2026-12-26",
        snapshots: [
          {
            at: "2026-12-26T17:30:00Z",
            lifts: { bubble: { open: true } },
            closedTrails: ["t3"],
            unreportedTrails: ["t1"],
          },
        ],
      },
    }),
  );
  assert.deepEqual(shut(true), ["cabin", "t1", "t3"]);
});
test("a state is reported and drawn as closed, and nothing about it looks open", () => {
  const { ops, find, use } = open({ operations: undefined });
  const { today } = live();
  const states = { bubble: "scheduled", old: "hold", t2: "partial" };
  use(live({ today: { ...today, unreportedTrails: ["b2", "t2"], states } }));
  for (const [id, state] of Object.entries(states)) {
    const f = find(id);
    assert.equal(ops.state(f, false), state, id);
    assert.equal(ops.reported(f, false), true, id);
    assert.equal(ops.closed(f, false), true, id);
    assert.equal(ops.running(f, false), false, id);
    assert.equal(ops.visible(f, false, false), false, id);
  }
  for (const id of ["cabin", "tram", "t1", "t4", "b2"])
    assert.equal(ops.state(find(id), false), null, id);
  assert.equal(ops.closed(find("cabin"), false), false);
});
test("a state never opens anything, whatever else the report says about it", () => {
  const { ops, find, use } = open({ operations: undefined });
  const lifts = { cabin: { open: true, wait_min: 5, closes: "16:00" } };
  const states = { cabin: "hold", t2: "partial" };
  use(
    live({
      today: { lifts, closedTrails: [], unreportedTrails: [], states },
    }),
  );
  for (const id of ["cabin", "t2"]) {
    assert.equal(ops.closed(find(id), false), true, id);
    assert.equal(ops.state(find(id), false), states[id]);
  }
  assert.equal(ops.wait(find("cabin"), false), null);
  assert.equal(ops.closes(find("cabin"), false), null);
});
test("a park can be on hold", () => {
  const raw = resort({ operations: undefined });
  raw.trails.features.find((f) => f.id === "t2").park = true;
  const pack = createPack(raw),
    { day } = conditions(pack.mountain),
    park = pack.find("t2");
  const { today } = live();
  const unreported = { ...today, unreportedTrails: ["t2"] };
  pack.ops.use(live({ today: unreported }), now, day);
  assert.equal(pack.ops.reported(park, false), false);
  pack.ops.use(
    live({ today: { ...unreported, states: { t2: "hold" } } }),
    now,
    day,
  );
  assert.equal(pack.ops.reported(park, false), true);
  assert.equal(pack.ops.closed(park, false), true);
  assert.equal(pack.ops.state(park, false), "hold");
});
test("a status that was saved before states existed, or has strange ones, still counts", () => {
  const { ops, find, use } = open({ operations: undefined });
  const { today } = live();
  for (const states of [
    undefined,
    null,
    "hold",
    ["hold"],
    { bubble: "open", b2: "<b>hold</b>", old: 3, tram: "constructor" },
  ]) {
    assert.equal(use(live({ today: { ...today, states } })), true);
    assert.equal(ops.state(find("tram"), false), null);
    for (const id of ["bubble", "b2", "old"]) {
      assert.equal(ops.state(find(id), false), null);
      assert.equal(ops.reported(find(id), false), false);
      assert.equal(ops.closed(find(id), false), true);
    }
    assert.equal(ops.closed(find("cabin"), false), false);
  }
});
test("the day before has states of its own", () => {
  const { ops, find, use } = open({ operations: undefined });
  use(
    live({
      previousDay: {
        date: "2026-12-26",
        snapshots: [
          {
            at: "2026-12-26T17:30:00Z",
            lifts: {},
            closedTrails: [],
            unreportedTrails: ["t2"],
            states: { bubble: "hold", t2: "partial" },
          },
        ],
      },
    }),
  );
  assert.equal(ops.state(find("bubble"), true), "hold");
  assert.equal(ops.state(find("t2"), true), "partial");
  assert.equal(ops.state(find("bubble"), false), null);
});
test("open acres are shown only as a number that could be real", () => {
  const { ops, use } = open({ operations: undefined });
  const acres = (change) => {
    use(live({ today: { ...live().today, ...change } }));
    return ops.acres(false);
  };
  assert.deepEqual(acres({ openAcres: 229, totalAcres: 1360 }), {
    open: 229,
    total: 1360,
  });
  assert.deepEqual(acres({ openAcres: 82 }), { open: 82 });
  for (const bad of [
    {},
    { totalAcres: 1360 },
    { openAcres: "82" },
    { openAcres: -1 },
    { openAcres: 1e9 },
  ])
    assert.equal(acres(bad), null, JSON.stringify(bad));
  // A total below the open part is a mistake, and the open part still counts.
  assert.deepEqual(acres({ openAcres: 900, totalAcres: 80 }), { open: 900 });
  assert.equal(ops.acres(true), null);
});
test("only a wait that could be real is shown", () => {
  const { ops, find, use } = open({ operations: undefined });
  const wait = (wait_min) => {
    use(
      live({
        today: { ...live().today, lifts: { cabin: { open: true, wait_min } } },
      }),
    );
    return ops.wait(find("cabin"), false);
  };
  assert.equal(wait(12), 12);
  for (const bad of [1e9, -5, "12", { a: 1 }, null])
    assert.equal(wait(bad), null);
});
test("a closing time belongs to an open lift, and must be a time", () => {
  const { ops, find, use } = open({ operations: undefined });
  const closes = (lifts) => {
    use(live({ today: { ...live().today, lifts } }));
    return ops.closes(find("cabin"), false);
  };
  for (const time of ["16:00", "08:30", "00:00", "23:59"])
    assert.equal(closes({ cabin: { open: true, closes: time } }), time);
  for (const bad of ["24:00", "4:00 PM", "16:60", "4:00", "<b>", 16, {}, null])
    assert.equal(closes({ cabin: { open: true, closes: bad } }), null);
  // Reports that were saved before this field existed have none.
  assert.equal(closes({ cabin: { open: true } }), null);
  assert.equal(closes({ cabin: { open: false, closes: "16:00" } }), null);
  assert.equal(closes({ tram: { open: true, closes: "16:00" } }), null);
  // Nobody reported about the day before.
  assert.equal(ops.closes(find("tram"), false), "16:00");
  assert.equal(ops.closes(find("tram"), true), null);
});
test("a closing time of yesterday comes from yesterday's report", () => {
  const { ops, find, use } = open({ operations: undefined });
  const [morning] = snapshots;
  use(
    live({
      previousDay: {
        date: "2026-12-26",
        snapshots: [
          { ...morning, lifts: { cabin: { open: true, closes: "15:30" } } },
        ],
      },
    }),
  );
  assert.equal(ops.closes(find("cabin"), true), "15:30");
  assert.equal(ops.closes(find("cabin"), false), null);
});
test("a report from days ago is not today's, however lately it was read", () => {
  const { use } = open({ operations: undefined });
  assert.equal(use(live({ reportedOn: "2026-12-27" })), true);
  assert.equal(use(live({ reportedOn: "2026-12-26" })), true);
  assert.equal(use(live({ reportedOn: "2026-02-10" })), false);
});
test("a report of an earlier day opens and closes nothing today", () => {
  const { ops, find, use } = open({ operations: undefined });
  const today = {
    lifts: {
      tram: { open: false },
      cabin: { open: true, wait_min: 5, closes: "16:00" },
    },
    states: { bubble: "scheduled" },
    closedTrails: ["t1"],
    unreportedTrails: [],
    groomedTrails: ["t2"],
    openAcres: 200,
    resortNotes: ["Bring wax."],
  };
  const told = () =>
    IDS.filter((id) => ops.reported(find(id)) || ops.state(find(id)));
  const snow = { baseDepth_cm: 50.8 };
  for (const reportedOn of ["2026-12-26", "2026-12-25"]) {
    assert.equal(use(live({ reportedOn, today, snow })), true);
    assert.deepEqual(told(), []);
    assert.equal(ops.running(find("cabin")), false);
    assert.equal(ops.wait(find("cabin")), null);
    assert.equal(ops.closes(find("cabin")), null);
    assert.equal(ops.acres(), null);
    // Everything else is shown with the day of the report.
    assert.equal(ops.reportedOn, reportedOn);
    assert.equal(ops.source, "Testberg");
    assert.deepEqual(ops.notes(), ["Bring wax."]);
    assert.equal(ops.snow().base_in, 20);
    assert.equal(ops.grooming(find("t2")), "reported");
  }
  // A report of today, of tomorrow or without a date still counts.
  for (const reportedOn of ["2026-12-27", "2026-12-28", undefined]) {
    use(live({ reportedOn, today, snow }));
    assert.equal(ops.running(find("cabin")), true, reportedOn);
    assert.equal(ops.closed(find("tram")), true);
    assert.ok(told().includes("t1"));
  }
});
test("a map knows when the day of its status is over", () => {
  const { ops, use } = open({ operations: undefined }),
    { day } = conditions(createPack(resort()).mountain);
  const over = (time) => ops.expired(new Date(time), day);
  assert.equal(over("2026-12-27T18:00:00Z"), false);
  use(live());
  assert.equal(over("2026-12-27T18:00:00Z"), false);
  assert.equal(over("2026-12-28T05:01:00Z"), true);
});

const others = { bubble: { open: true }, old: { open: true } };
const snapshots = [
  {
    at: "2026-12-26T13:40:00Z",
    lifts: { ...others, tram: { open: false }, cabin: { open: false } },
    closedTrails: ["t1", "t2"],
    unreportedTrails: [],
    resortNotes: ["Tram on wind hold"],
    snow: { baseDepth_cm: 50, snowfall24h_cm: null },
    moment: "opening",
  },
  {
    at: "2026-12-26T17:30:00Z",
    lifts: { ...others, tram: { open: true }, cabin: { open: true } },
    closedTrails: ["t2"],
    unreportedTrails: [],
    groomedTrails: ["t1"],
    resortNotes: ["Tram is spinning", 7, " "],
    snow: { baseDepth_cm: 56, snowfall24h_cm: 8 },
  },
];
test("yesterday follows the report that was current at the chosen time", () => {
  const { ops, find, use } = open({ operations: undefined });
  use(live({ previousDay: { date: "2026-12-26", snapshots } }));
  const at = (time) => {
    ops.scrub(Date.parse(time));
    return {
      shut: IDS.filter((id) => ops.closed(find(id), true)),
      base: ops.snow(true)?.base_in,
      notes: ops.notes(true),
    };
  };
  assert.equal(ops.known(true), true);
  assert.deepEqual(at("2026-12-26T14:00:00Z"), {
    shut: ["tram", "cabin", "t1", "t2"],
    base: 19.7,
    notes: ["Tram on wind hold"],
  });
  assert.deepEqual(at("2026-12-26T20:30:00Z"), {
    shut: ["t2"],
    base: 22,
    notes: ["Tram is spinning"],
  });
  // Before the first report of the day, that one is the best there is.
  assert.deepEqual(at("2026-12-26T09:00:00Z").shut, [
    "tram",
    "cabin",
    "t1",
    "t2",
  ]);
  // Today does not move along.
  assert.equal(ops.closed(find("tram"), false), true);
});
test("a day that nobody recorded is unknown, and nothing runs", () => {
  const { ops, find, use } = open({ operations: undefined });
  use(live());
  for (const id of ["tram", "cabin", "bubble", "t1", "t2"]) {
    assert.equal(ops.unrecorded(find(id), true), true, id);
    assert.equal(ops.running(find(id), true), false, id);
    assert.equal(ops.unrecorded(find(id), false), false, id);
  }
  assert.equal(ops.running(find("cabin"), false), true);
  assert.equal(ops.running(find("tram"), false), false);
  // What closed for good or for the season needs no report.
  for (const lasting of [{ retired: true }, { outOfService: "Repairs" }])
    assert.equal(
      ops.unrecorded({ id: "x", type: "lift", ...lasting }, true),
      false,
    );
  use(live({ previousDay: { date: "2026-12-26", snapshots } }));
  ops.scrub(Date.parse("2026-12-26T14:00:00Z"));
  for (const id of IDS) assert.equal(ops.unrecorded(find(id), true), false, id);
  ops.scrub(Date.parse("2026-12-26T20:30:00Z"));
  assert.equal(ops.running(find("cabin"), true), true);
  assert.equal(ops.running(find("t2"), true), false);
});
test("yesterday is the day before on the calendar, also when the clocks change", () => {
  // Half past midnight, after a day of 23 hours.
  const { ops, use } = open({ operations: undefined });
  const at = "2027-03-14T17:00:00Z";
  use(
    live({
      fetchedAt: "2027-03-15T04:20:00Z",
      previousDay: { date: "2027-03-14", snapshots: [{ ...snapshots[0], at }] },
    }),
    "2027-03-15T04:30:00Z",
  );
  assert.equal(ops.known(true), true);
});
test("history from another day, or without a usable report, is left out", () => {
  for (const previousDay of [
    { date: "2026-12-24", snapshots },
    { date: "2026-12-26", snapshots: [] },
    { date: "2026-12-26", snapshots: [{ ...snapshots[0], at: "noon" }] },
    { date: "2026-12-26", snapshots: [{ ...snapshots[0], at: 5 }] },
    { date: "2026-12-26", snapshots: { length: 2 } },
    { date: "2026-12-26" },
    "yesterday",
  ]) {
    const { ops, use } = open({ operations: undefined });
    assert.equal(use(live({ previousDay })), true);
    assert.equal(ops.known(true), false, JSON.stringify(previousDay));
  }
});
test("a snow report is read in centimeters, and keeps only plausible numbers", () => {
  const { ops, use } = open({ operations: undefined });
  const snow = (report) => {
    use(live({ snow: report }));
    return ops.snow(false);
  };
  assert.deepEqual(
    snow({ baseDepth_cm: 61, baseMax_cm: 102, snowfall24h_cm: 5 }),
    { base_in: 24, baseMax_in: 40.2, new24h_in: 2 },
  );
  assert.deepEqual(snow({ baseDepth_cm: null, snowfall24h_cm: 0 }), {
    new24h_in: 0,
  });
  // An older report may still use inches.
  assert.deepEqual(snow({ base_in: 24, new24h_in: 2 }), {
    base_in: 24,
    new24h_in: 2,
  });
  assert.equal(
    snow({ baseDepth_cm: "24<b>", snowfall24h_cm: -3, baseMax_cm: 90000 }),
    null,
  );
  assert.equal(snow({ baseDepth_cm: null, snowfall24h_cm: null }), null);
});
test("a single resort note counts as a list of one", () => {
  const { ops, use } = open({ operations: undefined });
  use(live({ today: { ...live().today, resortNotes: "Dress warm" } }));
  assert.deepEqual(ops.notes(false), ["Dress warm"]);
});

test("status that is old, dated ahead, illustrative or malformed is refused", () => {
  const before = everything(open({ operations: undefined }));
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
    const map = open({ operations: undefined });
    assert.equal(map.use(bad), false, JSON.stringify(bad));
    assert.deepEqual(everything(map), before);
  }
});
test("a map has no status again when live status ends", () => {
  const map = open({ operations: undefined }),
    before = everything(map);
  map.use(live());
  assert.notDeepEqual(everything(map), before);
  map.use(live(), "2026-12-28T18:00:00Z");
  assert.deepEqual(everything(map), before);
});

test("a source link that is not a web address is dropped", () => {
  const { ops, use } = open();
  use(live({ sourceUrl: "javascript:alert(1)" }));
  assert.equal(ops.sourceUrl, "");
  use(live());
  assert.equal(ops.sourceUrl, "https://example.com/report");
});

test("a retired lift stays closed under live status", () => {
  const raw = resort();
  raw.lifts.features.find((l) => l.id === "cabin").retired = true;
  const pack = createPack(raw);
  const lifts = { cabin: { open: true, closes: "16:00" } };
  pack.ops.use(
    live({ today: { ...live().today, lifts } }),
    now,
    conditions(pack.mountain).day,
  );
  assert.equal(pack.ops.reported(pack.find("cabin"), false), true);
  assert.equal(pack.ops.closed(pack.find("cabin"), false), true);
  assert.equal(pack.ops.closes(pack.find("cabin"), false), null);
});
test("a run that people found out of service is closed until a report opens it", () => {
  const raw = resort({ operations: undefined });
  for (const layer of [raw.lifts, raw.trails])
    for (const f of layer.features)
      if (["cabin", "bubble", "t2"].includes(f.id))
        f.outOfService = "Idle for years";
  const pack = createPack(raw),
    shut = (previous) =>
      ["cabin", "bubble", "t2", "t3"].filter((id) =>
        pack.ops.closed(pack.find(id), previous),
      );
  assert.deepEqual(shut(false), ["cabin", "bubble", "t2"]);
  assert.deepEqual(shut(true), ["cabin", "bubble", "t2"]);
  // The report opens the cabin, and says nothing about the bubble.
  pack.ops.use(
    live({ today: { ...live().today, unreportedTrails: ["t2"] } }),
    now,
  );
  assert.deepEqual(shut(false), ["bubble", "t2"]);
});

test("status from last night does not count as today", () => {
  const { use } = open(),
    // Midnight at the resort is 05:00 here, and the date stays the same.
    status = live({ fetchedAt: "2026-12-28T03:00:00Z" });
  assert.equal(use(status, "2026-12-28T04:30:00Z"), true);
  assert.equal(use(status, "2026-12-28T05:30:00Z"), false);
});
