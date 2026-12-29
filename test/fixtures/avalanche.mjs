// Avalanche.org with invented forecasts. The zones are rough boxes around the
// real regions, drawn for these tests.
const API = "https://api.avalanche.org/v2/public/products";
const box = ([west, south, east, north]) => [
  [west, south],
  [east, south],
  [east, north],
  [west, north],
  [west, south],
];

/**
 * `zones` lists { id, center, name, bounds, level, bands, issued, expires,
 * offSeason, link, drafted }. `bands` is [lower, middle, upper], for centers that send
 * them. `also` adds products that belong to a center. The service lists the
 * products that were drafted between two days, whenever they were published.
 */
export function avalancheOrg(zones, { also = [], broken } = {}) {
  const calls = [];
  const reply = (url) => {
    calls.push(url);
    const { pathname, searchParams } = new URL(url);
    if (pathname.endsWith("/map-layer"))
      return {
        type: "FeatureCollection",
        features: zones.map((z) => ({
          type: "Feature",
          id: z.id,
          properties: {
            name: z.name,
            center: z.center + " Avalanche Center",
            center_id: z.center,
            center_link: "https://example.org/",
            timezone: "America/Denver",
            off_season: !!z.offSeason,
            danger_level: z.level ?? -1,
            link: z.link ?? "https://example.org/forecast/" + z.id,
            // The service sends UTC and does not say so.
            start_date: z.issued?.replace("Z", "") ?? null,
            end_date: z.expires?.replace("Z", "") ?? null,
          },
          geometry:
            z.geometry !== undefined
              ? z.geometry
              : {
                  type: "MultiPolygon",
                  coordinates: [[box(z.bounds), ...(z.holes ?? []).map(box)]],
                },
        })),
      };
    const center = searchParams.get("avalanche_center_id"),
      [from, to] = ["date_start", "date_end"].map((k) => searchParams.get(k));
    const drafted = (time) =>
      from <= time.slice(0, 10) && time.slice(0, 10) <= to;
    return [
      ...also.filter((p) => p.center === center),
      ...zones
        .filter((z) => z.center === center && drafted(z.drafted ?? z.issued))
        .map((z) => ({
          product_type: "forecast",
          danger_rating: z.level ?? -1,
          published_time: z.issued?.replace("Z", "+00:00"),
          expires_time: z.expires?.replace("Z", "+00:00"),
          forecast_zone: [{ id: z.id, name: z.name }],
          danger: z.bands
            ? [
                { lower: 5, middle: 5, upper: 5, valid_day: "tomorrow" },
                {
                  lower: z.bands[0],
                  middle: z.bands[1],
                  upper: z.bands[2],
                  valid_day: "current",
                },
              ]
            : [],
        })),
    ];
  };
  return {
    calls,
    reply,
    async fetch(url) {
      if (broken?.test(url)) {
        calls.push(String(url));
        throw new TypeError("Failed to fetch");
      }
      return Response.json(reply(String(url)));
    },
  };
}
