import { conditions } from "../../engine/conditions.js";
import { json } from "./http.mjs";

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
  let notice;
  const [lat, lon] = stations.summit.coordinates;
  const { timezone } = await json(
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m&timezone=auto`,
  ).catch((error) => {
    // Time zones do not change, so the last build's answer is as good.
    if (lastZone) return { timezone: lastZone };
    throw new Error("Open-Meteo gave no time zone: " + error.message);
  });
  if (config.weather?.nws !== undefined) {
    if (config.weather.nws) stations.nws = config.weather.nws;
  } else if (config.country === "US")
    try {
      const { properties } = await json(
        `https://api.weather.gov/points/${lat.toFixed(4)},${lon.toFixed(4)}`,
      );
      const { features } = await json(properties.observationStations);
      const [nearest] = features;
      stations.nws = {
        forecast: properties.forecastHourly,
        observations: nearest.id + "/observations?limit=240",
        label: `NWS ${properties.gridId} and ${nearest.properties.name}`,
      };
    } catch (error) {
      // Open-Meteo alone is enough. NWS only refines the sky description.
      notice = "NWS stations were not found: " + error.message;
    }
  return { stations, timezone, notice };
}
export const snapshot = (mountain) => conditions(mountain).fetchWeather();
