import SunCalc from "suncalc";
import { usableWeather } from "./pack.js";
import { hourlyModels } from "./weather.js";

const HOUR = 3600000;
const round = (value, parts = 10) => Math.round(value * parts) / parts;
const iso = (seconds) => new Date(seconds * 1000).toISOString();

// Snowfall is the sum over the hour ending at the reported instant.
function band(model, indices, snowIndices, sample) {
  const temperatures = indices.map((i) => model.hourly.temperature_2m[i]);
  const snow = snowIndices.map((i) => model.hourly.snowfall[i]);
  const temp = sample.temperature_2m,
    wind = sample.wind_speed_10m;
  if (
    indices.length < 23 ||
    indices.length > 25 ||
    ![
      ...temperatures,
      ...snow,
      temp,
      wind,
      sample.cloud_cover,
      sample.weather_code,
      sample.snowfall,
    ].every(Number.isFinite)
  )
    throw new Error("Incomplete weather data");
  return {
    temp: Math.round(temp),
    wind: Math.round(wind),
    snow: Math.round(10 * snow.reduce((a, b) => a + b, 0)) / 10,
    low: Math.round(Math.min(...temperatures)),
    high: Math.round(Math.max(...temperatures)),
  };
}

function skyReport(sample) {
  const code = sample.weather_code;
  const snowing = code === 73,
    wet = code === 63,
    fog = code === 45;
  const cloud = Math.round(sample.cloud_cover);
  const description = snowing
    ? "Snow"
    : wet
      ? "Rain"
      : fog
        ? "Fog"
        : cloud >= 70
          ? "Overcast"
          : cloud >= 20
            ? "Partly cloudy"
            : "Clear";
  return {
    cloud,
    snowing,
    wet,
    fog,
    visibility:
      sample.visibility == null ? undefined : Math.round(sample.visibility),
    description,
  };
}

function hourly(model, i) {
  return Object.fromEntries(
    Object.entries(model.hourly).map(([key, values]) => [key, values[i]]),
  );
}

/** Sun, weather and dates for one mountain.json. */
export function conditions(mountain) {
  const [latitude, longitude] = mountain.center;
  const timeZone = mountain.timezone;
  const dateKey = new Intl.DateTimeFormat("sv-SE", { timeZone });
  const hour = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "2-digit",
    hourCycle: "h23",
  });
  const stamp = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
    timeZoneName: "shortGeneric",
  });
  const weekday = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    timeZone,
  });

  function sky(date, weather) {
    const at = new Date(date);
    function degrees({ altitude, azimuth }) {
      return {
        alt: (altitude * 180) / Math.PI,
        az: ((azimuth * 180) / Math.PI + 540) % 360,
      };
    }
    const sun = degrees(SunCalc.getPosition(at, latitude, longitude));
    const moon = degrees(SunCalc.getMoonPosition(at, latitude, longitude));
    moon.illumination = SunCalc.getMoonIllumination(at).fraction;
    let mode = "bluebird";
    if (sun.alt < -6) mode = "night";
    else if (weather.snowing) mode = "snowstorm";
    else if (weather.wet) mode = "rain";
    else if (weather.fog) mode = "fog";
    else if (weather.cloud >= 70) mode = "overcast";
    else if (sun.alt < 0) mode = "alpenglow";
    else if (sun.alt < 7) mode = "golden";
    return { sun, moon, mode };
  }

  function summarize(models) {
    const [summit, base] = models;
    const now = summit.current.time;
    const times = summit.hourly.time;
    const localDays = times.map((time) => dateKey.format(time * 1000));
    const today = dateKey.format(now * 1000);
    const yesterday = localDays[localDays.indexOf(today) - 1];
    const dayIndices = (day) =>
      times.map((_, i) => i).filter((i) => localDays[i] === day);
    const last24 = times
      .map((_, i) => i)
      .filter((i) => times[i] <= now && times[i] > now - 86400);
    if (last24.length !== 24 || !yesterday)
      throw new Error("Incomplete hourly coverage");
    const previous = dayIndices(yesterday);
    const noon = previous.find((i) => hour.format(times[i] * 1000) === "12");
    const previousTime = times[noon];

    function report(current) {
      const indices = current ? dayIndices(today) : previous;
      const snowIndices = current ? last24 : previous.map((i) => i + 1);
      const sample = (model) => (current ? model.current : hourly(model, noon));
      return {
        time: iso(current ? now : previousTime),
        summit: band(summit, indices, snowIndices, sample(summit)),
        base: band(base, indices, snowIndices, sample(base)),
        ...skyReport(sample(summit)),
      };
    }

    const history = last24.map((i) => {
      const summitHour = hourly(summit, i),
        baseHour = hourly(base, i);
      const values = (row) => [
        round(row.temperature_2m),
        round(row.wind_speed_10m),
        round(row.snowfall, 100),
        row.cloud_cover,
        row.weather_code,
      ];
      return {
        time: iso(times[i]),
        summit: values(summitHour),
        base: values(baseHour),
        station: summitHour.station ?? null,
      };
    });
    return {
      today: report(true),
      previous: report(false),
      history,
      fields: ["°F", "mph", "snow in", "cloud %", "WMO"],
    };
  }

  /** The hours from the start of the day before `from` until the end of today. */
  function days(from) {
    const today = dateKey.format(from),
      last = dateKey.format(Date.now());
    const hours = Array.from(
      { length: 80 },
      (_, i) => (Math.floor(from / HOUR) + i - 50) * HOUR,
    );
    const yesterday = hours
      .map((time) => dateKey.format(time))
      .findLast((day) => day < today);
    return hours.filter((time) => {
      const day = dateKey.format(time);
      return day >= yesterday && day <= last;
    });
  }

  /**
   * Read the weather now. `feed` is the address of a folder of ready reports,
   * one JSON file per mountain. An old or missing one is read from the service.
   */
  async function fetchWeather({ signal, fetch: get = fetch, feed } = {}) {
    async function read(url, tries = 3) {
      const timeout = AbortSignal.timeout(20000);
      const response = await get(url, {
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
      if (response.ok) return response.json();
      if (tries > 1 && (response.status === 429 || response.status >= 500)) {
        // NWS outages usually clear within five seconds.
        await new Promise((resolve) => setTimeout(resolve, 6000 / tries));
        signal?.throwIfAborted();
        return read(url, tries - 1);
      }
      throw new Error("Weather service returned " + response.status);
    }
    if (feed) {
      const ready = usableWeather(
        await read(feed + mountain.slug + ".json", 1).catch(() => null),
      );
      if (
        ready &&
        Math.abs(Date.now() - Date.parse(ready.today.time)) < 2 * HOUR
      )
        return ready;
      signal?.throwIfAborted();
    }
    return summarize(
      await hourlyModels(mountain, { now: Date.now(), days, read }),
    );
  }

  // The model report describes the sample. The two overrides affect rendering only.
  function atmosphere(
    date,
    report,
    timeChoice = "Live",
    weatherChoice = "Live",
    enabled = true,
  ) {
    const ephemeris = sky(date, report);
    const alt = ephemeris.sun.alt;
    const solar =
      alt < -6
        ? "Night"
        : alt < 0
          ? "Alpenglow"
          : alt < 7
            ? "Golden Hour"
            : +hour.format(new Date(date)) < 10
              ? "Morning"
              : "Midday";
    const time = timeChoice === "Live" ? solar : timeChoice;
    const measured = report.snowing
      ? "Snow"
      : report.wet
        ? "Rain"
        : report.fog
          ? "Fog"
          : report.cloud >= 70
            ? "Overcast"
            : report.cloud >= 20
              ? "Partly cloudy"
              : "Clear";
    const weather = !enabled
      ? "Clear"
      : weatherChoice === "Live"
        ? measured
        : weatherChoice;
    const clear = weather === "Clear",
      fog = weather === "Fog",
      rain = weather === "Rain",
      snow = weather === "Snow",
      partly = weather === "Partly cloudy";
    return {
      ...ephemeris,
      time,
      weather,
      solar,
      grooming:
        time === "Night" ||
        time === "Morning" ||
        (timeChoice === "Live" && +hour.format(new Date(date)) < 10),
      style:
        time === "Morning"
          ? 1
          : ["Golden Hour", "Midday", "Alpenglow", "Night"].indexOf(time),
      fogDensity: clear || partly ? 0 : fog ? 0.000105 : 0.000035,
      haze: clear ? 0 : partly ? 0.55 : 1,
      deck: clear || partly ? 0 : 1,
      cloudiness: clear
        ? 0
        : partly
          ? report.cloud / 160
          : fog
            ? 0.87
            : snow
              ? 0.82
              : rain
                ? 0.72
                : 0.55,
      veil: +fog,
      wet: +rain,
      precipitation: rain ? "rain" : snow ? "snow" : null,
    };
  }

  return {
    atmosphere,
    summarize,
    fetchWeather,
    day: (time) => dateKey.format(new Date(time)),
    label: (time) => stamp.format(new Date(time)),
    zone: stamp.formatToParts(new Date()).find((p) => p.type === "timeZoneName")
      .value,
    weekend: (time) => /Sat|Sun/.test(weekday.format(new Date(time))),
  };
}
