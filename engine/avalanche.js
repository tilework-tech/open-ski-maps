// The regional avalanche forecast for a mountain, from the avalanche centers of
// the United States through Avalanche.org. This file uses no DOM.
import { contains } from "./geometry.js";

const API = "https://api.avalanche.org/v2/public/products";
const DAY = 86400000;

/** The public avalanche danger scale, with its official colors. */
export const dangerScale = {
  1: { name: "Low", color: "#50b848", ink: "#10192e" },
  2: { name: "Moderate", color: "#fff200", ink: "#10192e" },
  3: { name: "Considerable", color: "#f7941e", ink: "#10192e" },
  4: { name: "High", color: "#ed1c24", ink: "#ffffff" },
  5: { name: "Extreme", color: "#231f20", ink: "#ffffff" },
};
// Each center sets its own heights for these, so the card does not name any.
const BANDS = [
  ["Upper", "upper"],
  ["Middle", "middle"],
  ["Lower", "lower"],
];
const rated = (level) => (level in dangerScale ? Number(level) : null);

/** The service leaves the offset out of some times. All of them are UTC. */
function moment(text) {
  if (!text) return null;
  const date = new Date(/(Z|[+-]\d\d:?\d\d)$/.test(text) ? text : text + "Z");
  return Number.isNaN(+date) ? null : date;
}
function webLink(...links) {
  for (const link of links)
    if (URL.canParse(link) && /^https?:$/.test(new URL(link).protocol))
      return new URL(link).href;
  return null;
}

function covers({ type, coordinates }, place) {
  const polygons = type === "MultiPolygon" ? coordinates : [coordinates];
  return polygons.some(
    ([outline, ...holes]) =>
      contains(place, outline) && !holes.some((hole) => contains(place, hole)),
  );
}
/** Zones end at ridges, so the summit of a mountain can lie just outside. */
function zoneOf(features, { center, weather }) {
  const places = [
    center,
    weather?.summit.coordinates,
    weather?.base.coordinates,
  ];
  for (const [lat, lon] of places.filter(Boolean)) {
    const zone = features.find(
      (f) => f.geometry && covers(f.geometry, [lon, lat]),
    );
    if (zone) return zone;
  }
}

/**
 * The rating per elevation, from the product behind the overall rating. Some
 * centers send none, and bands that disagree with the rating are left out.
 */
function bandsOf(products, id, { level, expires }) {
  const [product] = products
    .filter(
      (p) =>
        p.product_type === "forecast" &&
        p.danger_rating === level &&
        +moment(p.expires_time) === +expires &&
        p.forecast_zone?.some((zone) => zone.id === id),
    )
    // A center may correct a forecast during the day.
    .sort((a, b) => moment(b.published_time) - moment(a.published_time));
  const today = product?.danger?.find((d) => d.valid_day === "current");
  const bands = BANDS.map(([name, key]) => ({
    name,
    level: rated(today?.[key]),
  }));
  return Math.max(...bands.map((band) => band.level)) === level ? bands : [];
}

/**
 * Read the forecast of the zone that covers `mountain`, or null where there is
 * none. `onRating` gets it as soon as the overall rating is known, before the
 * bands arrive. Rejects when the service does not answer. Pass the result through
 * `forecastAt` before showing it, because a forecast expires.
 */
export async function fetchForecast(
  mountain,
  { signal, fetch = globalThis.fetch, now = new Date(), onRating } = {},
) {
  // Canada's forecasts need a private key. See docs/avalanche-forecasts.md.
  if (mountain.country !== "US") return null;
  const read = async (url, patience) => {
    const limit = AbortSignal.timeout(patience);
    const reply = await fetch(url, {
      signal: signal ? AbortSignal.any([signal, limit]) : limit,
    });
    if (!reply.ok) throw new Error("Avalanche.org answered " + reply.status);
    return reply.json();
  };
  const { features } = await read(API + "/map-layer", 20000);
  const zone = zoneOf(features, mountain);
  if (!zone) return null;
  const p = zone.properties;
  const forecast = {
    center: p.center,
    // An unnamed zone carries the initials of its center instead.
    zone: p.name?.startsWith(p.center_id) ? null : p.name,
    level: rated(p.danger_level),
    bands: [],
    issued: moment(p.start_date),
    expires: moment(p.end_date),
    offSeason: p.off_season === true,
    link: webLink(p.link, p.center_link),
  };
  if (forecastAt(forecast, now)?.level) {
    onRating?.({ ...forecast });
    const day = (ms) => new Date(ms).toISOString().slice(0, 10);
    const query = new URLSearchParams({
      avalanche_center_id: p.center_id,
      // The service goes by the day a forecaster began to write.
      date_start: day(+forecast.issued - DAY),
      date_end: day(+forecast.issued + DAY),
    });
    try {
      const products = await read(API + "?" + query, 6000);
      forecast.bands = bandsOf(products, zone.id, forecast);
    } catch {
      // The overall rating stands on its own without them.
    }
  }
  return forecast;
}

/** What may be shown at `now`. A rating without a current forecast is removed. */
export function forecastAt(forecast, now) {
  if (!forecast) return null;
  const { issued, expires, level, offSeason } = forecast;
  if (level && issued <= now && now < expires) return forecast;
  return offSeason ? null : { ...forecast, level: null, bands: [] };
}
