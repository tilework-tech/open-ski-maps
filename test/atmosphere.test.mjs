import test from "node:test";
import assert from "node:assert/strict";
import { conditions } from "../engine/conditions.js";
import { invented, load } from "./packs.mjs";
const at = conditions(load("killington").mountain).atmosphere;

for (const period of ["Morning", "Midday", "Night", "Golden Hour", "Alpenglow"])
  test(
    period + " is independent of weather, and Clear or Off removes it",
    () => {
      const sky = (choice, on = true) =>
        at(
          "2026-12-27T06:00Z",
          { cloud: 100, snowing: true },
          period,
          choice,
          on,
        );
      assert.equal(sky("Live").precipitation, "snow");
      assert.ok(sky("Fog").veil > 0);
      assert.equal(sky("Rain").precipitation, "rain");
      for (const s of [
        sky("Clear"),
        ...["Fog", "Rain", "Snow", "Live", "Overcast"].map((c) =>
          sky(c, false),
        ),
      ]) {
        assert.equal(s.time, period);
        for (const key of [
          "fogDensity",
          "haze",
          "deck",
          "veil",
          "cloudiness",
          "wet",
        ])
          assert.equal(s[key], 0, key);
        assert.equal(s.precipitation, null);
      }
    },
  );
test("live light follows the sun at the mountain", () => {
  assert.equal(at("2026-12-27T14:00Z", { cloud: 95 }).time, "Morning");
  assert.equal(at("2026-12-27T17:00Z", { cloud: 95 }).time, "Midday");
  const night = at("2026-12-27T06:00Z", { snowing: true });
  assert.equal(night.time, "Night");
  assert.equal(night.precipitation, "snow");
});
test("the same instant is day on one mountain and night on another", () => {
  const raw = structuredClone(invented.mountain);
  raw.center = [-43.5, 170.2];
  raw.timezone = "Pacific/Auckland";
  const south = conditions(raw).atmosphere;
  assert.equal(south("2026-12-27T01:00Z", { cloud: 0 }).time, "Midday");
  assert.equal(at("2026-12-27T01:00Z", { cloud: 0 }).time, "Night");
});

function models(elevation) {
  const time = Array.from(
    { length: 96 },
    (_, i) => Date.UTC(2026, 11, 25, 5) / 1000 + i * 3600,
  );
  const now = time[50] + 900;
  const fill = (v) => time.map(() => v);
  const hourly = {
    time,
    temperature_2m: time.map((_, i) => elevation + (i % 24)),
    wind_speed_10m: fill(10),
    snowfall: fill(0.1),
    cloud_cover: fill(90),
    weather_code: fill(3),
    visibility: fill(20000),
  };
  return {
    hourly,
    current: {
      time: now,
      temperature_2m: elevation,
      wind_speed_10m: 8,
      snowfall: 0,
      cloud_cover: 90,
      weather_code: 3,
      visibility: 20000,
    },
  };
}
test("a Canadian mountain reports both days without any NWS service", () => {
  const { summarize } = conditions(invented.mountain);
  const { today, previous } = summarize([models(5), models(20)]);
  assert.equal(today.summit.temp, 5);
  assert.equal(today.base.temp, 20);
  assert.equal(today.summit.snow, 2.4);
  assert.equal(previous.summit.low, 5);
  assert.equal(previous.summit.high, 28);
  assert.equal(today.description, "Overcast");
});
test("incomplete weather is refused instead of shown", () => {
  const { summarize } = conditions(invented.mountain);
  const bad = models(5);
  bad.hourly.temperature_2m[40] = null;
  assert.throws(() => summarize([bad, models(20)]), /incomplete/i);
});
