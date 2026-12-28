import { conditions } from "../../engine/conditions.js";
import { json, request } from "./http.mjs";

// ECCC names the standard time of each climate station.
const zones = {
  NST: "America/St_Johns",
  AST: "America/Halifax",
  EST: "America/Toronto",
  CST: "America/Winnipeg",
  MST: "America/Edmonton",
  PST: "America/Vancouver",
};
async function canadianZone(lat, lon) {
  const { features } = await json(
    "https://api.weather.gc.ca/collections/climate-stations/items?f=json&limit=500&bbox=" +
      [lon - 1, lat - 0.7, lon + 1, lat + 0.7].map((v) => v.toFixed(2)),
  );
  const far = ({ geometry: { coordinates: c } }) =>
    Math.hypot(c[1] - lat, (c[0] - lon) * Math.cos((lat * Math.PI) / 180));
  const [nearest] = features.sort((a, b) => far(a) - far(b));
  const zone = zones[nearest?.properties.TIMEZONE];
  if (!zone) throw new Error("no climate station nearby");
  return zone;
}

/** Weather points for the top and bottom of the resort, plus NWS links in the US. */
export async function weatherStations(config, frame, view, lastZone) {
  const point = ([x, z]) => frame.locate(x, z).map((v) => +v.toFixed(5));
  const stations = {
    summit: {
      coordinates: point(view.top),
      elevation_m: view.elevation.summit_m,
      ...config.weather?.summit,
    },
    base: {
      coordinates: point(view.bottom),
      elevation_m: view.elevation.base_m,
      ...config.weather?.base,
    },
  };
  let notice,
    timezone = config.timezone;
  const [lat, lon] = stations.summit.coordinates;
  try {
    if (config.country === "US") {
      const { properties } = await json(
        `https://api.weather.gov/points/${+lat.toFixed(4)},${+lon.toFixed(4)}`,
      );
      timezone ??= properties.timeZone;
      const { features } = await json(properties.observationStations);
      const [nearest] = features;
      stations.nws = {
        forecast: properties.forecastHourly,
        observations: nearest.id + "/observations?limit=240",
        label: `NWS ${properties.gridId} and ${nearest.properties.name}`,
      };
    } else if (config.country === "CA")
      timezone ??= await canadianZone(lat, lon);
    else if (!timezone) throw new Error("add timezone to config.json");
  } catch (error) {
    // Time zones do not change, so the last build's answer is as good.
    timezone ??= lastZone;
    if (!timezone) throw new Error("No time zone was found: " + error.message);
    notice = "The weather service did not answer: " + error.message;
  }
  // A person may choose another station, or null for the nearest at run time.
  if (config.weather?.nws !== undefined) {
    delete stations.nws;
    if (config.weather.nws) stations.nws = config.weather.nws;
  }
  return { stations, timezone, notice };
}
export const snapshot = (mountain) =>
  conditions(mountain).fetchWeather({ fetch: (url) => request(url) });
