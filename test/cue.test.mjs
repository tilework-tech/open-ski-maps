// What a day of weather suggests about the snow, and when it says nothing.
import test from "node:test";
import assert from "node:assert/strict";
import { conditions } from "../engine/conditions.js";
import { invented } from "./packs.mjs";

const HOUR = 3600000;
const { cue } = conditions(invented.mountain);
// 10:00 in the morning at the invented resort, on Sunday.
const now = Date.parse("2026-12-27T15:00:00Z");
/**
 * A day of hourly weather up to `now`. `summit` and `base` give what differs
 * from a calm, cold and dry hour. Their argument is the hours before now.
 */
function weather(summit = () => ({}), base = summit, hours = 30) {
  const row = ({
    temp = 20,
    wind = 5,
    snow = 0,
    cloud = 30,
    code = 1,
    gust = null,
    measured = 1,
  }) => [temp, wind, snow, cloud, code, gust, measured];
  return {
    history: Array.from({ length: hours }, (_, i) => {
      const ago = hours - 1 - i;
      return {
        time: new Date(now - ago * HOUR).toISOString(),
        summit: row(summit(ago)),
        base: row(base(ago)),
      };
    }),
  };
}
// 38 °F from 1:00 to 4:00 yesterday afternoon, and 19 °F from midnight on.
const thaw = (ago) => ({
  temp: ago >= 18 && ago <= 21 ? 38 : ago <= 10 ? 19 : 30,
});
const at = (data, options) => cue(data, now, options);
const text = (found) => found.facts.join(" ");

test("a thaw and a hard freeze without new snow is likely icy", () => {
  const found = at(weather(() => ({ temp: 18 }), thaw));
  assert.match(found.label, /icy/i);
  assert.match(text(found), /yesterday afternoon/i);
  assert.match(text(found), /38°F at the base/);
  assert.match(text(found), /19°F/);
  assert.match(text(found), /no new snow/i);
  assert.doesNotMatch(text(found), /38°F at the summit/);
});
test("a look back at a day does not call the day before it yesterday", () => {
  const found = at(
    weather(() => ({ temp: 18 }), thaw),
    { past: true },
  );
  assert.match(text(found), /the afternoon before/i);
  assert.doesNotMatch(text(found), /yesterday/i);
});
test("rain that freezes is likely icy, at the height where it rained", () => {
  const found = at(
    weather(
      () => ({ temp: 15 }),
      (ago) => (ago >= 14 && ago <= 16 ? { temp: 33, code: 63 } : { temp: 22 }),
    ),
  );
  assert.match(found.label, /icy/i);
  assert.match(text(found), /rain.*at the base/i);
});
test("new snow covers an old crust", () => {
  const found = at(
    weather((ago) => ({
      ...thaw(ago),
      ...(ago < 6 && { snow: 0.9, code: 73 }),
    })),
  );
  assert.match(found.label, /fresh snow/i);
  assert.match(text(found), /5\.4″/);
});
test("fresh snow in a gale says that the wind may have moved it", () => {
  const found = at(
    weather((ago) => ({ wind: 40, ...(ago < 8 && { snow: 1, code: 73 }) })),
  );
  assert.match(found.label, /fresh snow/i);
  assert.match(text(found), /40 mph/);
});
test("snow that a thaw or rain fell on is not fresh", () => {
  const found = at(
    weather((ago) =>
      ago > 14
        ? { snow: 1, code: 73 }
        : ago > 3
          ? { temp: 40, code: 63 }
          : { temp: 27, snow: 0.05, code: 73 },
    ),
  );
  assert.doesNotMatch(found?.label ?? "", /fresh/i);
});
test("rain that is falling makes wet snow, and not spring snow", () => {
  const found = at(weather((ago) => (ago < 3 ? { temp: 38, code: 63 } : {})));
  assert.match(found.label, /wet snow/i);
  assert.match(text(found), /rain.*38°F/i);
});
test("hours of strong wind on cold, dry snow is likely wind-scoured", () => {
  const found = at(
    weather(
      (ago) => (ago < 9 ? { wind: 34, gust: 52 } : {}),
      () => ({}),
    ),
  );
  assert.match(found.label, /wind-scoured/i);
  assert.match(text(found), /34 mph.*summit/i);
  assert.match(text(found), /52 mph/);
});
test("a mild day softens the snow, and the text says where it still freezes", () => {
  const found = at(
    weather(
      () => ({ temp: 27 }),
      (ago) => ({ temp: ago < 3 ? 41 : 26 }),
    ),
  );
  assert.match(found.label, /softening/i);
  assert.match(text(found), /41°F.*base/i);
  assert.match(text(found), /27°F.*summit|summit.*27°F/i);
});
test("warm air at night does not make spring snow", () => {
  const data = weather(
    () => ({ temp: 41 }),
    () => ({ temp: 41 }),
    48,
  );
  assert.match(at(data).label, /softening/i);
  // 3:00 in the morning.
  assert.equal(cue(data, now - 7 * HOUR), null);
});
test("a cold, calm and dry day has no cue", () => {
  assert.equal(at(weather()), null);
});
test("gaps in what was observed mean no cue", () => {
  const icy = weather(() => ({ temp: 18 }), thaw);
  assert.ok(at(icy));
  // Less than a day of hours.
  assert.equal(at(weather(() => ({ temp: 18 }), thaw, 12)), null);
  // Nobody measured whether it snowed.
  assert.equal(
    at(
      weather(
        () => ({ temp: 18 }),
        (ago) => ({ ...thaw(ago), measured: 0 }),
      ),
    ),
    null,
  );
  // Snow fell, but nobody knows how much.
  assert.equal(
    at(
      weather(
        () => ({ temp: 18 }),
        (ago) => ({ ...thaw(ago), ...(ago < 4 && { code: 73 }) }),
      ),
    ),
    null,
  );
  // The report is hours old.
  assert.equal(cue(icy, now + 5 * HOUR), null);
  // Snapshots from before this rule existed hold fewer readings.
  const old = structuredClone(icy);
  for (const row of old.history)
    for (const end of ["summit", "base"]) row[end].length = 5;
  assert.equal(at(old), null);
  assert.equal(at({ today: {}, previous: {} }), null);
});
