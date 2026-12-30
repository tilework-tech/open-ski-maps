// Live weather from the public services of the United States and Canada.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { conditions } from "../engine/conditions.js";
import { writeFeed } from "../pipeline/live/weather/run.mjs";
import { invented, folder, slugs } from "./packs.mjs";
import { eccc, network, nws } from "./fixtures/weather.mjs";

const HOUR = 3600000;
// 10:20 in the morning at the invented resort.
const now = Date.parse("2026-12-27T15:20:00Z");
const clock = (t, at = now) =>
  t.mock.timers.enable({ apis: ["Date"], now: at });
const mountain = (country, change = {}) => ({
  ...structuredClone(invented.mountain),
  country,
  weather: {
    summit: { coordinates: [46.01, -73], elevation_m: 1200 },
    base: { coordinates: [46, -73], elevation_m: 600 },
    ...(country === "US" && {
      nws: {
        forecast: "https://api.weather.gov/gridpoints/XYZ/0,1/forecast/hourly",
        observations:
          "https://api.weather.gov/stations/K0/observations?limit=240",
      },
    }),
  },
  ...change,
});

const american = (change = {}) =>
  nws({
    now,
    summit: 46.01,
    cells: [
      { elevation: 1000, temperature: -5, wind: 40, cloud: 90 },
      { elevation: 600, temperature: -1, wind: 8, cloud: 90 },
    ],
    stations: [{ elevation: 200, temperature: 0 }],
    ...change,
  });
const canadian = (change = {}) =>
  eccc({
    now,
    stations: [{ name: "VALLEY", elevation: 200, temperature: 0, cloud: 4 }],
    city: { temperature: 0 },
    ...change,
  });
async function live(country, reply, options) {
  const net = network(reply);
  const report = await conditions(mountain(country)).fetchWeather({
    fetch: net.fetch,
    ...options,
  });
  return { ...report, net };
}

test("a US summit is colder than its forecast cell when it stands above it", async (t) => {
  clock(t);
  const { today } = await live("US", american());
  // 200 m above a cell at -5 °C is -6.3 °C. The base is level with its cell.
  assert.equal(today.summit.temp, 21);
  assert.equal(today.base.temp, 30);
  assert.equal(today.summit.wind, 25);
  assert.equal(today.base.wind, 5);
  assert.equal(today.description, "Overcast");
  assert.ok(Math.abs(Date.parse(today.time) - now) < HOUR);
});
test("yesterday in the US comes from the station, adjusted to each height", async (t) => {
  clock(t);
  const { previous, history } = await live(
    "US",
    american({
      stations: [
        // Noon is 3 °C warmer than the rest of the day.
        {
          elevation: 200,
          temperature: (ms) => (new Date(ms).getUTCHours() === 16 ? 3 : 0),
        },
      ],
    }),
  );
  assert.equal(previous.time, "2026-12-26T17:00:00.000Z");
  assert.equal(previous.summit.low, 20);
  assert.equal(previous.summit.high, 26);
  assert.equal(previous.base.low, 27);
  assert.equal(previous.base.high, 33);
  // The summit is 6.5 °C colder than the station.
  assert.equal(history[0].summit[0], 20.3);
});
test("the same precipitation is snow on a freezing summit and rain at a mild base", async (t) => {
  clock(t);
  const wet = {
    elevation: 200,
    temperature: 5,
    // 2 mm an hour for five hours of yesterday.
    precipitation: (ms) =>
      ms > Date.parse("2026-12-26T14:00Z") &&
      ms <= Date.parse("2026-12-26T19:00Z")
        ? 2
        : 0,
    text: "Light Rain",
    present: [{ weather: "rain" }],
  };
  const us = await live("US", american({ stations: [wet] }));
  // 10 mm of water makes 10 cm of snow.
  assert.equal(us.previous.summit.snow, 3.9);
  assert.equal(us.previous.base.snow, 0);
  assert.equal(us.previous.description, "Snow");
  const ca = await live(
    "CA",
    canadian({ stations: [{ name: "VALLEY", ...wet, present: 364 }] }),
  );
  assert.equal(ca.previous.summit.snow, 3.9);
  assert.equal(ca.previous.base.snow, 0);
  assert.equal(ca.previous.description, "Snow");
});
test("snowfall that the US forecast spreads over six hours counts once", async (t) => {
  clock(t);
  const start = Date.parse("2026-12-27T07:00Z");
  const { today } = await live(
    "US",
    american({
      cells: [
        {
          elevation: 1200,
          temperature: 0,
          snowfall: (ms) => (ms === start ? 60 : 0),
        },
      ],
    }),
  );
  assert.equal(today.summit.snow, 2.4);
  // The base is 3.9 °C warmer, too warm for snow to settle.
  assert.equal(today.base.snow, 0);
});
test("the US sky follows what is falling, not what might", async (t) => {
  clock(t);
  const sky = async (cell) =>
    (
      await live(
        "US",
        american({ cells: [{ elevation: 1200, temperature: -5, ...cell }] }),
      )
    ).today;
  const snow = { coverage: "definite", weather: "snow" };
  assert.equal((await sky({ weather: snow })).description, "Snow");
  const chance = { coverage: "chance", weather: "snow" };
  assert.equal((await sky({ weather: chance })).snowing, false);
  assert.equal((await sky({ visibility: 400 })).description, "Fog");
  assert.equal((await sky({ visibility: undefined })).fog, false);
  assert.equal((await sky({ cloud: 5 })).description, "Clear");
});
test("a silent US station is replaced by the next one", async (t) => {
  clock(t);
  const { previous } = await live(
    "US",
    american({
      stations: [
        { elevation: 200, silent: true },
        { elevation: 1200, temperature: -10 },
      ],
    }),
  );
  assert.equal(previous.summit.low, 14);
});
test("US snow is measured at the next station when the nearest has no gauge", async (t) => {
  clock(t);
  const snowing = (ms) =>
    ms > Date.parse("2026-12-26T14:00Z") &&
    ms < Date.parse("2026-12-26T19:00Z");
  const station = {
    elevation: 1200,
    temperature: -5,
    present: (ms) => (snowing(ms) ? [{ weather: "snow" }] : []),
  };
  const { previous } = await live(
    "US",
    american({
      stations: [
        station,
        { ...station, precipitation: (ms) => (snowing(ms) ? 2 : null) },
      ],
    }),
  );
  assert.equal(previous.description, "Snow");
  assert.equal(previous.summit.snow, 3.9);
});
test("a US forecast that nobody updated since yesterday is not live", async (t) => {
  clock(t);
  const cells = [{ elevation: 1000, temperature: -5, age: 30 }];
  await assert.rejects(live("US", american({ cells })), /out of date/i);
});
test("freezing rain stays rain in the cold", async (t) => {
  clock(t);
  const rain = { coverage: "definite", weather: "freezing_rain" };
  const cells = [{ elevation: 1200, temperature: -3, weather: rain }];
  const us = await live("US", american({ cells }));
  assert.equal(us.today.description, "Rain");
  const ca = await live(
    "CA",
    canadian({
      city: { temperature: -3, condition: "Light Freezing Drizzle" },
    }),
  );
  assert.equal(ca.today.description, "Rain");
});
test("a US station that reports every five minutes still covers yesterday", async (t) => {
  const late = Date.parse("2026-12-28T04:30Z");
  clock(t, late);
  const { previous } = await live(
    "US",
    american({
      now: late,
      stations: [
        {
          elevation: 1200,
          every: 5,
          temperature: (ms) => (ms < Date.parse("2026-12-26T06:00Z") ? -20 : 0),
        },
      ],
    }),
  );
  assert.equal(previous.summit.low, -4);
});
test("a US service that is busy is asked again, and one that stays down is reported", async (t) => {
  clock(t);
  const reply = american();
  let failures = 3;
  const busy = (url) =>
    url.includes("/points/") && failures-- > 0
      ? new Response("", { status: 503 })
      : reply(url);
  assert.equal((await live("US", busy)).today.summit.temp, 21);
  await assert.rejects(
    live("US", () => new Response("", { status: 503 })),
    /503/,
  );
});
test("one US forecast cell stands in for the other while that one is down", async (t) => {
  clock(t);
  const reply = american();
  const { today } = await live("US", (url) =>
    url.endsWith("/0,1") ? new Response("", { status: 503 }) : reply(url),
  );
  // From the base cell, 600 m lower and at -1 °C.
  assert.equal(today.summit.temp, 23);
  assert.equal(today.base.temp, 30);
});
test("links in a pack or a reply never lead to another server", async (t) => {
  clock(t);
  const reply = american();
  const net = network((url) => {
    const body = reply(url);
    if (url.includes("/points/"))
      body.properties.observationStations = "https://example.com/stations";
    return body;
  });
  const m = mountain("US");
  m.weather.nws.observations = "https://api.weather.gov.example.com/x";
  await conditions(m)
    .fetchWeather({ fetch: net.fetch })
    .catch(() => {});
  assert.deepEqual(net.hosts(), ["api.weather.gov"]);
});

test("Canadian weather comes from stations, adjusted to each height", async (t) => {
  clock(t);
  const { today, previous } = await live(
    "CA",
    canadian({ stations: [{ name: "A", elevation: 200, temperature: 0 }] }),
  );
  assert.equal(today.summit.temp, 20);
  assert.equal(today.base.temp, 27);
  assert.equal(previous.summit.high, 20);
  // The wind is stronger above the station than at it.
  assert.ok(today.summit.wind > today.base.wind);
});
test("each end of a Canadian mountain prefers a station at its own height", async (t) => {
  clock(t);
  const { today } = await live(
    "CA",
    canadian({
      stations: [
        { name: "VALLEY", elevation: 600, temperature: -12 },
        // Warmer above than below: a lapse rate alone would miss it.
        { name: "PEAK", at: [-73.2, 46], elevation: 1200, temperature: -4 },
      ],
    }),
  );
  assert.equal(today.base.temp, 10);
  assert.equal(today.summit.temp, 25);
});
test("the rest of a Canadian day follows the change in the city forecast", async (t) => {
  clock(t);
  const { today } = await live(
    "CA",
    canadian({
      stations: [{ name: "A", elevation: 600, temperature: -10 }],
      // The city is 8 °C warmer now, and cools by 5 °C before midnight.
      city: { temperature: (ms) => (ms > now + 6 * HOUR ? -7 : -2) },
    }),
  );
  assert.equal(today.base.high, 14);
  assert.equal(today.base.low, 5);
});
test("Canadian stations are enough while the city pages are down", async (t) => {
  clock(t);
  const { today } = await live("CA", canadian({ city: null }));
  assert.equal(today.summit.temp, 20);
  assert.equal(today.description, "Overcast");
});
test("snow at a distant airport does not fall on a mountain that reports sun", async (t) => {
  clock(t);
  const stations = [
    { name: "A", elevation: 1200, temperature: -10, cloud: null },
    {
      name: "AIRPORT",
      provider: "NAV CANADA",
      at: [-73, 47.5],
      elevation: 1200,
      temperature: -10,
      present: 376,
      visibility: 0.5,
    },
  ];
  const { today, previous } = await live(
    "CA",
    canadian({ stations, city: { temperature: -10, condition: "Sunny" } }),
  );
  assert.equal(today.description, "Clear");
  assert.equal(previous.snowing || previous.fog, false);
});
test("a local report of snow outranks a closer forecast without any", async (t) => {
  clock(t);
  const stations = [
    {
      name: "A",
      at: [-73.3, 46],
      elevation: 1200,
      temperature: -10,
      present: 376,
    },
  ];
  const { today } = await live(
    "CA",
    canadian({ stations, city: { temperature: -10, forecast: "Cloudy" } }),
  );
  assert.equal(today.description, "Snow");
});
test("Canadian readings that failed quality control or come from other networks are ignored", async (t) => {
  clock(t);
  const good = { name: "A", elevation: 600, temperature: -10 };
  const { today, previous } = await live(
    "CA",
    canadian({
      stations: [
        { name: "ROAD", provider: "ON-MTO", elevation: 600, temperature: 30 },
        { ...good, precipitation: 609.6, precipitationQuality: 0 },
      ],
    }),
  );
  assert.equal(today.base.temp, 14);
  assert.equal(today.base.snow, 0);
  assert.equal(previous.base.snow, 0);
});
test("the Canadian sky uses the station, then the words of the city page", async (t) => {
  clock(t);
  const sky = async (station, city = {}) =>
    (
      await live(
        "CA",
        canadian({
          stations: [
            { name: "A", elevation: 600, temperature: -10, ...station },
          ],
          city: { temperature: -10, ...city },
        }),
      )
    ).today;
  assert.equal((await sky({ present: 376 })).description, "Snow");
  assert.equal(
    (await sky({ present: 125, cloud: 39 })).description,
    "Overcast",
  );
  assert.equal((await sky({ present: 125, cloud: 0 })).description, "Clear");
  const thick = { visibility: 0.4, cloud: 0 };
  assert.equal((await sky({ ...thick, elevation: 1100 })).description, "Fog");
  // A summit high above the fog stands in the sun.
  assert.equal((await sky(thick)).description, "Clear");
  // This station stopped seeing the sky a few hours ago.
  const blind = { cloud: (ms) => (ms < now - 3 * HOUR ? 4 : null) };
  for (const [words, expected] of [
    ["Light Snow", "Snow"],
    ["Mostly Cloudy", "Overcast"],
    ["A mix of sun and cloud", "Partly cloudy"],
    ["Mainly Sunny", "Clear"],
    ["Cloudy. Risk of freezing drizzle", "Overcast"],
  ])
    assert.equal(
      (await sky(blind, { condition: words })).description,
      expected,
      words,
    );
  const later = await sky(blind, { forecast: "Chance of flurries" });
  assert.equal(later.snowing, false);
});
test("a remote Canadian mountain takes only its sky from a distant airport", async (t) => {
  clock(t);
  const { today, previous } = await live(
    "CA",
    canadian({
      stations: [
        { name: "A", elevation: 600, temperature: -10, cloud: null },
        {
          name: "AIRPORT",
          provider: "NAV CANADA",
          at: [-73, 47.5],
          elevation: 600,
          temperature: 20,
          cloud: 34,
        },
      ],
      city: { temperature: -10, condition: "Sunny" },
    }),
  );
  assert.equal(previous.description, "Partly cloudy");
  assert.equal(today.description, "Clear");
  assert.equal(today.base.high, 14);
});
test("Canadian stations that stopped reporting are not shown as live", async (t) => {
  clock(t);
  const old = { name: "A", elevation: 600, temperature: -10, age: 7 };
  const none = /no recent canadian station/i;
  await assert.rejects(live("CA", canadian({ stations: [old] })), none);
  await assert.rejects(live("CA", canadian({ stations: [] })), none);
});
test("a zone that is half an hour off still gets two whole days", async (t) => {
  clock(t);
  // The day before yesterday ends at 03:30 UTC.
  const temperature = (ms) =>
    ms < Date.parse("2026-12-26T03:30Z")
      ? -30
      : ms === Date.parse("2026-12-26T04:00Z")
        ? -20
        : 0;
  const net = network(
    canadian({ stations: [{ name: "A", elevation: 600, temperature }] }),
  );
  const m = mountain("CA", { timezone: "America/St_Johns" });
  const { previous } = await conditions(m).fetchWeather({ fetch: net.fetch });
  assert.equal(previous.base.low, -4);
});
test("a country without a service has no live weather", async (t) => {
  clock(t);
  const net = network(() => ({}));
  await assert.rejects(
    conditions(mountain("NZ")).fetchWeather({ fetch: net.fetch }),
    /no weather service/i,
  );
  assert.deepEqual(net.calls, []);
});
test("every mountain gets live weather from its own government only", async (t) => {
  clock(t);
  for (const slug of slugs) {
    const m = JSON.parse(readFileSync(folder(slug) + "/mountain.json", "utf8"));
    const [lat, lon] = m.weather.summit.coordinates;
    const net = network(
      m.country === "US"
        ? american()
        : canadian({
            stations: [
              { name: "A", at: [lon, lat], elevation: 100, temperature: -3 },
            ],
            city: { at: [lon, lat], temperature: -3 },
          }),
    );
    const { today, previous } = await conditions(m).fetchWeather({
      fetch: net.fetch,
    });
    for (const day of [today, previous])
      for (const end of [day.summit, day.base])
        assert.ok(end.low >= -30 && end.high <= 60, slug);
    assert.deepEqual(
      net.hosts(),
      [m.country === "US" ? "api.weather.gov" : "api.weather.gc.ca"],
      slug,
    );
    // ECCC limits the requests of a whole site, and NWS asks for restraint.
    assert.ok(net.calls.length <= 5, slug);
  }
});

test("every hour of yesterday can be read back, and the time in between", async (t) => {
  clock(t);
  // US stations report a few minutes before the hour.
  const temperature = (ms) =>
    ({ 17: 0, 18: 5 })[new Date(ms + HOUR / 4).getUTCHours()] ?? -10;
  const falling = (ms) =>
    ms > Date.parse("2026-12-26T19:00Z") &&
    ms <= Date.parse("2026-12-26T21:00Z");
  const { reportAt } = conditions(mountain("US"));
  for (const [country, report] of [
    [
      "US",
      await live(
        "US",
        american({
          stations: [
            {
              elevation: 600,
              temperature,
              precipitation: (ms) => (falling(ms) ? 2.54 : 0),
              present: (ms) => (falling(ms) ? [{ weather: "snow" }] : []),
            },
          ],
        }),
      ),
    ],
    [
      "CA",
      await live(
        "CA",
        canadian({
          stations: [
            {
              name: "A",
              elevation: 600,
              temperature,
              precipitation: (ms) => (falling(ms) ? 2.54 : 0),
              present: (ms) => (falling(ms) ? 376 : 125),
            },
          ],
        }),
      ),
    ],
  ]) {
    const at = (time) => reportAt(report, Date.parse(time));
    assert.equal(at("2026-12-26T17:00Z").base.temp, 32, country);
    assert.equal(at("2026-12-26T18:00Z").base.temp, 41, country);
    // Halfway between two readings.
    assert.equal(at("2026-12-26T17:30Z").base.temp, 37, country);
    assert.equal(at("2026-12-26T17:00Z").snowing, false, country);
    assert.equal(at("2026-12-26T20:00Z").description, "Snow", country);
    // Snow adds up over the 24 hours before.
    assert.equal(at("2026-12-26T17:00Z").summit.snow, 0, country);
    assert.equal(at("2026-12-26T23:00Z").summit.snow, 2, country);
    // From the first lift of yesterday, a whole day before it is known.
    assert.equal(at("2026-12-26T13:30Z").summit.snow, 0, country);
    // Nothing was observed then.
    assert.equal(at("2026-12-20T17:00Z"), null, country);
    assert.equal(at("2026-12-28T17:00Z"), null, country);
  }
});
test("snow that nobody measured is unknown, not zero", async (t) => {
  clock(t);
  const report = await live(
    "CA",
    canadian({
      stations: [
        {
          name: "A",
          elevation: 600,
          temperature: -10,
          precipitation: () => null,
          cloud: 0,
        },
      ],
    }),
  );
  const { reportAt, current } = conditions(mountain("CA"));
  assert.equal(
    reportAt(report, Date.parse("2026-12-26T20:00Z")).base.snow,
    null,
  );
  assert.equal(current(report).base.snow, null);
  assert.equal(current(await live("US", american())).base.snow, 0);
});
test("wind gusts are reported wherever a service measures them", async (t) => {
  clock(t);
  const us = await live(
    "US",
    american({
      cells: [{ elevation: 1200, temperature: -5, wind: 40, gust: 80 }],
    }),
  );
  assert.equal(us.today.summit.gust, 50);
  const ca = await live(
    "CA",
    canadian({
      stations: [
        { name: "A", elevation: 1200, temperature: -5, wind: 32, gust: 64 },
      ],
    }),
  );
  assert.equal(ca.today.summit.gust, 40);
  const none = await live("US", american());
  assert.equal(none.today.summit.gust, undefined);
  // Stations often send a gust only when there is one. The nearest station has
  // calm air, so the storm at a lighthouse far below says nothing here.
  const calm = await live(
    "CA",
    canadian({
      stations: [
        { name: "Valley", elevation: 600, temperature: -5, wind: 0 },
        {
          name: "Lighthouse",
          at: [-73.4, 45.6],
          elevation: 5,
          temperature: 4,
          wind: 50,
          gust: 65,
        },
      ],
    }),
  );
  assert.equal(calm.today.summit.gust, undefined);
});
test("a time of day is found on every day, also when the clocks change", () => {
  const { instant } = conditions(mountain("US"));
  const iso = (day, minutes) => new Date(instant(day, minutes)).toISOString();
  assert.equal(iso("2026-12-26", 510), "2026-12-26T13:30:00.000Z");
  // Clocks go forward at 2:00 on March 8, and back at 2:00 on November 1.
  assert.equal(iso("2026-03-08", 750), "2026-03-08T16:30:00.000Z");
  assert.equal(iso("2026-11-01", 750), "2026-11-01T17:30:00.000Z");
  assert.equal(iso("2026-11-01", 0), "2026-11-01T04:00:00.000Z");
  // Time never runs backward, also not through the hour that does not exist.
  for (let minutes = 5; minutes < 1440; minutes += 5)
    assert.ok(
      instant("2026-03-08", minutes) >= instant("2026-03-08", minutes - 5),
      String(minutes),
    );
});

test("a fresh feed is used alone, and any other falls back to the service", async (t) => {
  clock(t);
  const feed = "https://maps.example/live/weather/";
  const report = await live("US", american());
  const { net, ...ready } = report;
  ready.today.summit.temp = 1;
  const service = american();
  const from = (body) =>
    live("US", (url) => (url.startsWith(feed) ? body : service(url)), { feed });
  const fresh = await from(ready);
  assert.equal(fresh.today.summit.temp, 1);
  assert.deepEqual(fresh.net.calls, [feed + "testberg.json"]);
  const old = structuredClone(ready);
  old.today.time = new Date(now - 5 * HOUR).toISOString();
  const damaged = structuredClone(ready);
  delete damaged.today.summit.temp;
  const early = structuredClone(ready);
  early.today.time = new Date(now + 5 * HOUR).toISOString();
  for (const body of [old, early, damaged, undefined, new Response("<html>")])
    assert.equal((await from(body)).today.summit.temp, 21);
});
test("the feed command writes one file per mountain and outlives a failure", async (t) => {
  clock(t);
  const out = join(mkdtempSync(join(tmpdir(), "feed-")), "live/weather");
  const reply = american();
  const net = network((url) =>
    url.includes("api.weather.gc.ca")
      ? new Response("", { status: 404 })
      : reply(url),
  );
  const result = await writeFeed({
    out,
    mountains: [
      mountain("CA", { slug: "three" }),
      mountain("US", { slug: "one" }),
      mountain("US", { slug: "two" }),
    ],
    fetch: net.fetch,
  });
  assert.deepEqual(readdirSync(out).sort(), ["one.json", "two.json"]);
  assert.deepEqual(result.written, ["one", "two"]);
  assert.deepEqual(
    result.failed.map((f) => f.slug),
    ["three"],
  );
  const file = JSON.parse(readFileSync(join(out, "one.json"), "utf8"));
  assert.equal(file.today.summit.temp, 21);
  // Mountains that share a forecast cell or a station share the request.
  const us = net.calls.filter((url) => url.includes("api.weather.gov"));
  assert.equal(new Set(us).size, us.length);
  assert.ok(existsSync(join(out, "two.json")));
});
