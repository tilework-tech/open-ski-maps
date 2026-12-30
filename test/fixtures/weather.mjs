// Stand-ins for the two weather services, with the shape of their real replies.
const HOUR = 3600000;
const stamp = (ms) => new Date(ms).toISOString();
const read = (value, ms) => (typeof value === "function" ? value(ms) : value);
const top = (ms) => Math.floor(ms / HOUR) * HOUR;

/** A forecast grid cell. Values are numbers in metric units, or functions of time. */
function grid(cell, now) {
  const first = top(now) - 8 * HOUR;
  const layer = (value, uom, hours = 1, count = 72) => ({
    uom: "wmoUnit:" + uom,
    values:
      value === undefined
        ? []
        : Array.from({ length: count / hours }, (_, i) => {
            const at = first + i * hours * HOUR;
            return {
              validTime:
                stamp(at).replace(".000Z", "+00:00") + "/PT" + hours + "H",
              value: read(value, at),
            };
          }),
  });
  return {
    properties: {
      updateTime: stamp(now - (cell.age ?? 2) * HOUR),
      elevation: { unitCode: "wmoUnit:m", value: cell.elevation },
      temperature: layer(cell.temperature, "degC"),
      windSpeed: layer(cell.wind ?? 10, "km_h-1"),
      windGust: layer(cell.gust, "km_h-1"),
      skyCover: layer(cell.cloud ?? 50, "percent"),
      visibility: layer(cell.visibility, "m"),
      snowfallAmount: layer(cell.snowfall ?? 0, "mm", 6),
      weather: layer(
        (ms) => [
          {
            coverage: null,
            weather: null,
            intensity: null,
            ...read(cell.weather, ms),
          },
        ],
        "",
      ),
    },
  };
}

function observations(station, url, now) {
  const query = new URL(url).searchParams;
  const start = Date.parse(query.get("start") ?? 0),
    end = Date.parse(query.get("end") ?? stamp(now)),
    limit = +(query.get("limit") ?? 500);
  // The real service refuses more.
  if (limit > 500) return new Response("", { status: 400 });
  const rows = [];
  const step = (station.every ?? 60) * 60000;
  for (
    let at = top(now) - 4 * 60000;
    at >= start && rows.length < limit;
    at -= step
  ) {
    if (at > end) continue;
    const silent = station.silent && read(station.silent, at);
    const quantity = (value, unit) => ({
      unitCode: "wmoUnit:" + unit,
      value: silent ? null : (read(value, at) ?? null),
    });
    rows.push({
      geometry: { type: "Point", coordinates: [-73, 46] },
      properties: {
        timestamp: stamp(at),
        elevation: { unitCode: "wmoUnit:m", value: station.elevation },
        textDescription: silent ? "" : read(station.text ?? "Clear", at),
        presentWeather: silent ? [] : (read(station.present, at) ?? []),
        temperature: quantity(station.temperature, "degC"),
        windSpeed: quantity(station.wind ?? 10, "km_h-1"),
        windGust: quantity(station.gust, "km_h-1"),
        visibility: quantity(station.visibility ?? 16093, "m"),
        precipitationLastHour: quantity(station.precipitation, "mm"),
        cloudLayers: [],
      },
    });
  }
  return { features: rows };
}

/**
 * api.weather.gov with one or two grid cells and stations in order of distance.
 * `summit` is the latitude that belongs to the first cell.
 */
export function nws({ now, cells, stations, summit }) {
  const root = "https://api.weather.gov/";
  return (url) => {
    const path = url.slice(root.length).split("?")[0];
    const point = path.match(/^points\/([-\d.]+),/);
    if (point) {
      // The first cell holds the summit, and the last one the base.
      const cell = +point[1] === summit ? 0 : cells.length - 1;
      return {
        properties: {
          forecastGridData: root + "gridpoints/XYZ/" + cell + ",1",
          observationStations: root + "gridpoints/XYZ/" + cell + ",1/stations",
        },
      };
    }
    if (path.endsWith("/stations"))
      return {
        features: stations.map((_, i) => ({ id: root + "stations/K" + i })),
      };
    const cell = path.match(/^gridpoints\/XYZ\/(\d)/);
    if (cell) return grid(cells[cell[1]], now);
    // A pack names its own station, which stands in for the nearest one.
    const station = path.match(/^stations\/[KP](\w+)\/observations/);
    if (station)
      return observations(stations[station[1]] ?? stations[0], url, now);
  };
}

/** api.weather.gc.ca with surface stations and the nearest city forecast. */
export function eccc({ now, stations, city }) {
  return (url) => {
    const { pathname, searchParams } = new URL(url);
    if (pathname.includes("/swob-realtime/")) {
      const start = Date.parse(searchParams.get("datetime").split("/")[0]);
      const [west, south, east, north] = searchParams
        .get("bbox")
        .split(",")
        .map(Number);
      const network = searchParams.get("data_pvdr-value");
      return {
        features: stations.flatMap((s) => {
          const [x, y] = s.at ?? [-73, 46];
          if (x < west || x > east || y < south || y > north) return [];
          if (network && network !== (s.provider ?? "MSC")) return [];
          const rows = [];
          for (
            let at = top(now) - (s.age ?? 0) * HOUR;
            at >= start;
            at -= HOUR
          ) {
            const value = (v) => read(v, at) ?? null;
            rows.push({
              geometry: {
                type: "Point",
                coordinates: [...(s.at ?? [-73, 46]), s.elevation],
              },
              properties: {
                "date_tm-value": stamp(at),
                "stn_nam-value": s.name,
                "data_pvdr-value": s.provider ?? "MSC",
                air_temp: value(s.temperature),
                "air_temp-qa": 100,
                avg_wnd_spd_10m_pst10mts: value(s.wind ?? 10),
                max_wnd_gst_spd_10m_pst10mts: value(s.gust),
                pcpn_amt_pst1hr: value(s.precipitation ?? 0),
                "pcpn_amt_pst1hr-qa": s.precipitationQuality ?? 100,
                cld_amt_code_1: value(s.cloud === undefined ? 4 : s.cloud),
                prsnt_wx_1: value(s.present),
                vis: value(s.visibility),
              },
            });
          }
          return rows;
        }),
      };
    }
    if (pathname.includes("/citypageweather-realtime/")) {
      if (!city) return undefined;
      const both = (value) => ({ en: value, fr: value });
      return {
        features: [
          {
            geometry: { type: "Point", coordinates: city.at ?? [-73, 46] },
            properties: {
              lastUpdated: stamp(now - (city.age ?? 0) * HOUR),
              currentConditions: {
                timestamp: both(stamp(top(now))),
                ...(city.condition && { condition: both(city.condition) }),
                temperature: { value: both(read(city.temperature, now)) },
              },
              hourlyForecastGroup: {
                hourlyForecasts: Array.from({ length: 24 }, (_, i) => {
                  const at = top(now) + (i + 1) * HOUR;
                  return {
                    timestamp: stamp(at).replace(".000Z", "Z"),
                    condition: both(read(city.forecast ?? "Cloudy", at)),
                    temperature: { value: both(read(city.temperature, at)) },
                  };
                }),
              },
            },
          },
        ],
      };
    }
  };
}

/** A `fetch` that answers from `reply` and keeps every address it was asked for. */
export function network(reply) {
  const calls = [];
  async function fetch(input) {
    const url = String(input);
    calls.push(url);
    const body = await reply(url);
    if (body instanceof Response) return body;
    return body === undefined
      ? new Response("", { status: 404 })
      : Response.json(body);
  }
  return {
    fetch,
    calls,
    hosts: () => [...new Set(calls.map((url) => new URL(url).host))],
  };
}
