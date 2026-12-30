// The avalanche forecast for a mountain: its zone, its rating and its age.
import test from "node:test";
import assert from "node:assert/strict";
import { fetchForecast, forecastAt } from "../engine/avalanche.js";
import { avalancheOrg } from "./fixtures/avalanche.mjs";
import { load } from "./packs.mjs";

// The service leaves out that its times are UTC, so run where that matters.
process.env.TZ = "America/Denver";
const now = new Date("2026-12-29T18:00:00Z"),
  issued = "2026-12-29T14:00:00Z",
  expires = "2026-12-30T14:00:00Z";
const zones = [
  // The southern edge runs between the center of Snowbird and its summit.
  {
    id: 1,
    center: "UAC",
    name: "Salt Lake",
    bounds: [-111.95, 40.5535, -111.45, 40.95],
    level: 2,
  },
  {
    id: 2,
    center: "BTAC",
    name: "Tetons",
    bounds: [-111.1, 43.4, -110.6, 44.1],
    level: 1,
    bands: [null, 1, 1],
  },
  {
    id: 3,
    center: "ESAC",
    name: "Eastside Region",
    bounds: [-119.3, 37.3, -118.6, 38.1],
    level: 3,
    bands: [2, 3, 3],
  },
  {
    id: 4,
    center: "CAIC",
    name: "CAIC zone",
    bounds: [-106.4, 39.3, -105.8, 39.8],
    level: 4,
    bands: [2, 3, 4],
  },
  {
    id: 5,
    center: "MWAC",
    name: "Presidential Range",
    bounds: [-71.42, 44.2, -71.23, 44.35],
  },
].map((z) => ({ issued, expires, ...z }));

const at = async (mountain, service = avalancheOrg(zones), time = now) =>
  forecastAt(
    await fetchForecast(mountain, { fetch: service.fetch, now: time }),
    time,
  );
const mountain = (slug) => load(slug).mountain;
/** An invented mountain at one place. */
const hill = (lat, lon, more) => ({
  country: "US",
  center: [lat, lon],
  ...more,
});
const range = {
  id: 9,
  center: "XAC",
  name: "Test Range",
  bounds: [-111, 43, -110, 44],
  issued,
  expires,
  level: 3,
};
const only = (change) =>
  avalancheOrg([{ ...range, bands: [1, 2, 3], ...change }]);
const inside = hill(43.5, -110.5);

for (const [slug, center, zone, level] of [
  ["snowbird", "UAC Avalanche Center", "Salt Lake", 2],
  ["jackson-hole", "BTAC Avalanche Center", "Tetons", 1],
  ["mammoth-mountain", "ESAC Avalanche Center", "Eastside Region", 3],
  // This center does not name its zones.
  ["breckenridge", "CAIC Avalanche Center", null, 4],
])
  test(slug + " gets the rating of the center that covers it", async () => {
    const forecast = await at(mountain(slug));
    assert.equal(forecast.center, center);
    assert.equal(forecast.zone, zone);
    assert.equal(forecast.level, level);
  });

for (const slug of ["sugarloaf", "killington"])
  test(slug + " is outside every zone, so it has no forecast", async () => {
    assert.equal(await at(mountain(slug)), null);
  });

test("a mountain outside the United States asks nobody and has no forecast", async () => {
  const service = avalancheOrg(zones);
  const abroad = hill(50.06, -122.96, { country: "CA" });
  assert.equal(await at(abroad, service), null);
  assert.deepEqual(service.calls, []);
});

test("a hole in a zone is not part of it", async () => {
  const service = only({ holes: [[-110.6, 43.4, -110.4, 43.6]] });
  assert.equal(await at(inside, service), null);
  assert.equal((await at(hill(43.2, -110.5), service)).level, 3);
});

test("elevation bands run from the top down, and a band without a rating stays empty", async () => {
  const bands = async (slug) =>
    (await at(mountain(slug))).bands.map((b) => [b.name, b.level]);
  assert.deepEqual(await bands("breckenridge"), [
    ["Upper", 4],
    ["Middle", 3],
    ["Lower", 2],
  ]);
  assert.deepEqual(await bands("jackson-hole"), [
    ["Upper", 1],
    ["Middle", 1],
    ["Lower", null],
  ]);
});

test("a center that sends no bands still shows its overall rating", async () => {
  const forecast = await at(mountain("snowbird"));
  assert.equal(forecast.level, 2);
  assert.deepEqual(forecast.bands, []);
});

test("bands of another forecast never stand beside the rating", async () => {
  const other = (change) => ({
    center: "XAC",
    product_type: "forecast",
    danger_rating: 3,
    published_time: issued,
    expires_time: expires,
    forecast_zone: [{ id: 9 }],
    danger: [{ lower: 4, middle: 4, upper: 4, valid_day: "current" }],
    ...change,
  });
  const service = avalancheOrg([range], {
    also: [
      other({ forecast_zone: [{ id: 8 }] }),
      other({ expires_time: issued }),
      other({ danger_rating: 4 }),
      other({ product_type: "weather" }),
    ],
  });
  const forecast = await at(inside, service);
  assert.equal(forecast.level, 3);
  assert.deepEqual(forecast.bands, []);
});

test("a forecast that someone began to write the evening before keeps its bands", async () => {
  const service = only({
    issued: "2026-12-29T02:00:00Z",
    drafted: "2026-12-28T23:54:00Z",
  });
  assert.equal((await at(inside, service)).bands.length, 3);
});

test("a corrected forecast replaces the bands of the first one", async () => {
  const product = (published_time, lower) => ({
    center: "XAC",
    product_type: "forecast",
    danger_rating: 3,
    published_time,
    expires_time: expires,
    forecast_zone: [{ id: 9 }],
    danger: [{ lower, middle: 3, upper: 3, valid_day: "current" }],
  });
  const service = avalancheOrg([range], {
    also: [
      product("2026-12-29T14:00:00Z", 1),
      product("2026-12-29T16:00:00Z", 2),
    ],
  });
  const { bands } = await at(inside, service);
  assert.deepEqual(bands.at(-1), { name: "Lower", level: 2 });
});

test("bands that contradict the overall rating are left out", async () => {
  const forecast = await at(inside, only({ bands: [3, 4, 5] }));
  assert.equal(forecast.level, 3);
  assert.deepEqual(forecast.bands, []);
});

test("one broken record does not cost other mountains their rating", async () => {
  const service = avalancheOrg([{ ...range, id: 8, geometry: null }, range], {
    also: [
      {
        center: "XAC",
        product_type: "forecast",
        danger_rating: 3,
        expires_time: expires,
        forecast_zone: null,
        danger: null,
      },
    ],
  });
  assert.equal((await at(inside, service)).level, 3);
  const { fetch } = only();
  const garbled = async (url) =>
    /map-layer/.test(url) ? fetch(url) : Response.json({ error: "busy" });
  assert.equal((await at(inside, { fetch: garbled })).level, 3);
});

test("the rating stays when the bands are out of reach", async () => {
  const service = avalancheOrg(zones, { broken: /avalanche_center_id/ });
  const forecast = await at(mountain("mammoth-mountain"), service);
  assert.equal(forecast.level, 3);
  assert.deepEqual(forecast.bands, []);
});

test("a rating ends when its forecast expires, and the link stays", async () => {
  const kept = await fetchForecast(inside, { fetch: only().fetch, now });
  assert.equal(forecastAt(kept, new Date("2026-12-30T13:59:00Z")).level, 3);
  const late = forecastAt(kept, new Date(expires));
  assert.equal(late.level, null);
  assert.deepEqual(late.bands, []);
  assert.equal(late.link, "https://example.org/forecast/9");
});

test("issue and expiry times are read as UTC", async () => {
  const forecast = await at(inside, only());
  assert.equal(forecast.issued.toISOString(), "2026-12-29T14:00:00.000Z");
  assert.equal(forecast.expires.toISOString(), "2026-12-30T14:00:00.000Z");
});

for (const [name, change] of [
  ["a center that gives no rating", { level: undefined, bands: undefined }],
  ["a rating without dates", { issued: undefined, expires: undefined }],
  ["a number that is not on the danger scale", { level: 7 }],
])
  test(name + " never turns into a rating", async () => {
    const forecast = await at(inside, only(change));
    assert.equal(forecast.level, null);
    assert.deepEqual(forecast.bands, []);
    assert.equal(forecast.center, "XAC Avalanche Center");
  });

test("a zone out of season says nothing", async () => {
  const past = {
    issued: "2026-04-10T14:00:00Z",
    expires: "2026-04-11T14:00:00Z",
  };
  assert.equal(await at(inside, only({ offSeason: true, ...past })), null);
  assert.equal(
    await at(inside, only({ offSeason: true, level: undefined })),
    null,
  );
});

test("a current forecast counts even if its zone is still marked off season", async () => {
  assert.equal((await at(inside, only({ offSeason: true }))).level, 3);
});

test("only web links leave the page", async () => {
  const forecast = await at(inside, only({ link: "javascript:alert(1)" }));
  assert.equal(forecast.link, "https://example.org/");
});

test("a service out of reach is an error, not a rating", async () => {
  await assert.rejects(
    at(inside, avalancheOrg(zones, { broken: /map-layer/ })),
  );
  const down = async () => new Response("", { status: 503 });
  await assert.rejects(fetchForecast(inside, { fetch: down, now }));
});
