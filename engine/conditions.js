import SunCalc from "suncalc";

const iso = (seconds) => new Date(seconds * 1000).toISOString();

const fields =
  "temperature_2m,wind_speed_10m,snowfall,cloud_cover,weather_code,visibility";

// Open-Meteo snowfall is the sum over the hour ending at the reported instant.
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

function skyReport(sample, nws = "", observation) {
  const code = sample.weather_code;
  const snowing =
    sample.snowfall > 0 ||
    [71, 73, 75, 77, 85, 86].includes(code) ||
    (/snow|flurr/i.test(nws) && !/chance|possible/i.test(nws));
  const present =
    observation?.presentWeather?.map((p) => p.weather).join(" ") || "";
  const wet =
    !snowing &&
    ([
      51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 97, 99,
    ].includes(code) ||
      /rain|drizzle/i.test(present) ||
      (/rain|drizzle/i.test(nws) && !/chance|possible/i.test(nws)));
  const visibility = sample.visibility ?? observation?.visibility?.value;
  const fog =
    !snowing &&
    !wet &&
    ([45, 48].includes(code) ||
      /fog/i.test(present + " " + nws) ||
      (Number.isFinite(visibility) && visibility >= 0 && visibility < 1000));

  const nwsCloud = /overcast|^cloudy|fog/i.test(nws)
    ? 100
    : /mostly cloudy/i.test(nws)
      ? 80
      : /partly/i.test(nws)
        ? 50
        : /clear|sunny/i.test(nws)
          ? 10
          : null;
  const cloud = Math.round(
    nwsCloud == null
      ? sample.cloud_cover
      : 0.75 * sample.cloud_cover + 0.25 * nwsCloud,
  );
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
  return { cloud, snowing, wet, fog, visibility, description, nws };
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

  function summarize(models, forecast, observations = []) {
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
    const nearest = observations
      .filter(
        (o) =>
          o.textDescription &&
          Math.abs(Date.parse(o.timestamp) / 1000 - previousTime) < 3600,
      )
      .sort(
        (a, b) =>
          Math.abs(Date.parse(a.timestamp) / 1000 - previousTime) -
          Math.abs(Date.parse(b.timestamp) / 1000 - previousTime),
      )[0];

    function report(current) {
      const indices = current ? dayIndices(today) : previous;
      const snowIndices = current ? last24 : previous.map((i) => i + 1);
      const sample = (model) => (current ? model.current : hourly(model, noon));
      return {
        time: iso(current ? now : previousTime),
        summit: band(summit, indices, snowIndices, sample(summit)),
        base: band(base, indices, snowIndices, sample(base)),
        ...skyReport(
          sample(summit),
          current ? forecast : nearest?.textDescription,
          current
            ? observations.find(
                (o) => Math.abs(Date.parse(o.timestamp) - now * 1000) < 3600000,
              )
            : nearest,
        ),
      };
    }

    const history = last24.map((i) => {
      const summitHour = hourly(summit, i),
        baseHour = hourly(base, i);
      const values = (row) => [
        row.temperature_2m,
        row.wind_speed_10m,
        row.snowfall,
        row.cloud_cover,
        row.weather_code,
      ];
      const station = observations.find(
        (o) =>
          Date.parse(o.timestamp) / 1000 <= times[i] &&
          Date.parse(o.timestamp) / 1000 > times[i] - 3600 &&
          o.textDescription,
      );
      return {
        time: iso(times[i]),
        summit: values(summitHour),
        base: values(baseHour),
        station: station?.textDescription || null,
      };
    });
    return {
      today: report(true),
      previous: report(false),
      history,
      fields: ["°F", "mph", "snow in", "cloud %", "WMO"],
    };
  }

  const { summit: top, base: foot, nws: links } = mountain.weather ?? {};
  // A pack must not be able to point a visitor's browser at another server.
  const nws =
    links &&
    [links.forecast, links.observations].every((url) =>
      url?.startsWith("https://api.weather.gov/"),
    )
      ? links
      : null;
  const pair = (read) => [read(top), read(foot)].join();
  const meteo = () =>
    "https://api.open-meteo.com/v1/forecast?latitude=" +
    pair((s) => s.coordinates[0]) +
    "&longitude=" +
    pair((s) => s.coordinates[1]) +
    "&elevation=" +
    pair((s) => s.elevation_m) +
    "&current=" +
    fields +
    "&hourly=" +
    fields +
    "&past_days=2&forecast_days=2&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch&timeformat=unixtime";

  async function fetchWeather({ signal, fetch: get = fetch } = {}) {
    async function read(url) {
      const timeout = AbortSignal.timeout(20000);
      const response = await get(url, {
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
      if (!response.ok)
        throw new Error("Weather service returned " + response.status);
      return response.json();
    }
    // The model is enough on its own. NWS only refines the sky description.
    const [models, forecast, observations] = await Promise.all([
      read(meteo()),
      nws ? read(nws.forecast).catch(() => null) : null,
      nws ? read(nws.observations).catch(() => null) : null,
    ]);
    const now = models[0].current.time * 1000;
    if (Math.abs(Date.now() - now) > 3600000)
      throw new Error("Weather sample expired");
    const period = forecast?.properties.periods.find(
      (p) =>
        Date.parse(p.startTime) <= Date.now() &&
        Date.parse(p.endTime) > Date.now(),
    );
    return summarize(
      models,
      period?.shortForecast,
      observations?.features.map((o) => o.properties),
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
