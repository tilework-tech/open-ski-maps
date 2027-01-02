import SunCalc from "suncalc";
import { usableWeather } from "./pack.js";
import { snowCue } from "./cue.js";
import { hourlyModels } from "./weather.js";

const HOUR = 3600000;
// Yesterday's first chair needs the weather of the 24 hours before it.
const LOOKBACK = 16 * HOUR;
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
    ...(Number.isFinite(sample.wind_gusts) && {
      gust: Math.round(sample.wind_gusts),
    }),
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
  const wall = new Intl.DateTimeFormat("en-US", {
    ...{ year: "numeric", month: "numeric", day: "numeric" },
    ...{ hour: "numeric", minute: "numeric", hourCycle: "h23" },
    timeZone,
  });
  const clock = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  });
  const date = new Intl.DateTimeFormat("en-US", {
    ...{ weekday: "short", month: "short", day: "numeric" },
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

    const known = (i) =>
      [summit, base].every(({ hourly }) =>
        [
          hourly.temperature_2m,
          hourly.wind_speed_10m,
          hourly.cloud_cover,
        ].every((values) => Number.isFinite(values[i])),
      );
    const past = times
      .map((_, i) => i)
      .filter((i) => times[i] <= now && known(i));
    const history = past.map((i) => {
      const summitHour = hourly(summit, i),
        baseHour = hourly(base, i);
      const values = (row) => [
        round(row.temperature_2m),
        round(row.wind_speed_10m),
        round(row.snowfall, 100),
        Math.round(row.cloud_cover),
        row.weather_code,
        Number.isFinite(row.wind_gusts) ? round(row.wind_gusts) : null,
        row.precipitation_known ?? 0,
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
      fields: [
        ...["°F", "mph", "snow in", "cloud %", "WMO"],
        ...["gust mph", "precipitation known"],
      ],
    };
  }

  /**
   * The hours of the day before `from` and until the end of today, after some
   * hours that lead up to them. `since` is the start of that day before.
   */
  function days(from) {
    const today = dateKey.format(from),
      last = dateKey.format(Date.now());
    const hours = Array.from(
      { length: 100 },
      (_, i) => (Math.floor(from / HOUR) + i - 70) * HOUR,
    );
    const yesterday = hours
      .map((time) => dateKey.format(time))
      .findLast((day) => day < today);
    const since = hours.find((time) => dateKey.format(time) === yesterday);
    return {
      since,
      times: hours.filter(
        (time) => time >= since - LOOKBACK && dateKey.format(time) <= last,
      ),
    };
  }

  // Each `history` is read once, and never changes.
  const decoded = new WeakMap();
  function hoursOf(data) {
    const { history } = data ?? {};
    if (!Array.isArray(history)) return [];
    if (!decoded.has(history)) {
      const reading = (row) => {
        const [temp, wind, snow, cloud, code, gust, measured] = row;
        return { temp, wind, snow, cloud, code, gust, measured: !!measured };
      };
      const rows = history
        .filter((row) => [row?.summit, row?.base].every(Array.isArray))
        .map((row) => ({
          time: Date.parse(row.time),
          summit: reading(row.summit),
          base: reading(row.base),
        }))
        .filter((row) =>
          [
            row.time,
            ...[row.summit, row.base].flatMap((end) => [
              ...[end.temp, end.wind, end.snow, end.cloud, end.code],
            ]),
          ].every(Number.isFinite),
        );
      decoded.set(history, rows);
    }
    return decoded.get(history);
  }

  /** Snow over the 24 hours before `time`, or null where nobody measured it. */
  function snowfall(rows, name, time) {
    const last = rows.filter(
        (row) => row.time > time - 24 * HOUR && row.time <= time,
      ),
      seen = last.filter((row) => row[name].measured);
    if (last.length < 23 || seen.length < last.length - 2) return null;
    return round(last.reduce((sum, row) => sum + row[name].snow, 0));
  }
  /** Today's report. Snow that nobody measured is null, and not zero. */
  function current({ today, history }) {
    // Older snapshots do not say whether anybody measured.
    if (!today.summit || !(history?.at(-1)?.summit?.length > 6)) return today;
    const rows = hoursOf({ history }),
      time = Date.parse(today.time);
    const end = (name) =>
      snowfall(rows, name, time) === null
        ? { ...today[name], snow: null }
        : today[name];
    return { ...today, summit: end("summit"), base: end("base") };
  }

  /** The weather at `time`, between two hourly readings, or null without any. */
  function reportAt(data, time) {
    const rows = hoursOf(data);
    const after = rows.find((row) => row.time >= time),
      before = rows.findLast((row) => row.time <= time) ?? after,
      next = after ?? before;
    if (!before) return null;
    const gap = next.time - before.time,
      nearest = time - before.time <= next.time - time ? before : next;
    if (Math.abs(nearest.time - time) > 1.5 * HOUR) return null;
    const share = gap ? (time - before.time) / gap : 0;
    const between = (end, key) =>
      before[end][key] + share * (next[end][key] - before[end][key]);
    const end = (name) => {
      const { gust } = nearest[name];
      return {
        temp: Math.round(between(name, "temp")),
        wind: Math.round(between(name, "wind")),
        ...(Number.isFinite(gust) && { gust: Math.round(gust) }),
        snow: snowfall(rows, name, time),
      };
    };
    return {
      time: iso(time / 1000),
      summit: end("summit"),
      base: end("base"),
      ...skyReport({
        cloud_cover: between("summit", "cloud"),
        weather_code: nearest.summit.code,
      }),
      hourly: true,
    };
  }

  /** The moment, in ms, that clocks at the mountain show `minutes` past midnight. */
  function instant(day, minutes) {
    const wanted = Date.parse(day + "T00:00:00Z") + minutes * 60000;
    function offset(time) {
      const parts = Object.fromEntries(
        wall.formatToParts(time).map(({ type, value }) => [type, +value]),
      );
      const { year, month, day: date, hour: h, minute } = parts;
      return Date.UTC(year, month - 1, date, h, minute) - time;
    }
    const guess = wanted - offset(wanted),
      time = wanted - offset(guess);
    if (offset(time) === offset(guess)) return time;
    // The clocks skip these minutes, so stay where they go forward.
    let after = Math.max(time, guess);
    while (offset(after - 60000) === offset(after)) after -= 60000;
    return after;
  }

  /** What clocks at the mountain show at `time`, in minutes past midnight. */
  function minutes(time) {
    const { hour: h, minute } = Object.fromEntries(
      wall
        .formatToParts(new Date(time))
        .map(({ type, value }) => [type, +value]),
    );
    return h * 60 + minute;
  }

  /** What the weather suggests about the snow at `time`, or null. */
  const cue = (data, time, { past = false } = {}) =>
    snowCue(hoursOf(data), time, {
      hour: (ms) => +hour.format(ms),
      day: (ms) => dateKey.format(ms),
      past,
    });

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
    const local = Object.fromEntries(
      wall
        .formatToParts(new Date(date))
        .map(({ type, value }) => [type, +value]),
    );
    const style =
      time === "Morning"
        ? 1
        : ["Golden Hour", "Midday", "Alpenglow", "Night"].indexOf(time);
    return {
      localHour: local.hour + local.minute / 60,
      ...ephemeris,
      time,
      weather,
      solar,
      grooming:
        time === "Night" ||
        time === "Morning" ||
        (timeChoice === "Live" && +hour.format(new Date(date)) < 10),
      // The kind of light of the hour, and the one that the map is drawn in.
      // Without the weather, that is the same soft daylight at any hour.
      style,
      light: enabled ? style : 1,
      diffuse: !enabled,
      fogDensity: clear || partly ? 0 : fog ? 0.000035 : 0.000018,
      haze: clear ? 0 : partly ? 0.38 : fog ? 0.5 : snow ? 0.48 : 0.42,
      deck: clear || partly ? 0 : fog ? 0.55 : 0.4,
      // How gray the sky is, and how much of that lies over the mountain.
      overhead: clear
        ? 0
        : partly
          ? report.cloud / 160
          : fog || snow
            ? 0.85
            : rain
              ? 0.72
              : 0.55,
      cloudiness: clear
        ? 0
        : partly
          ? report.cloud / 300
          : rain
            ? 0.42
            : snow
              ? 0.32
              : 0.27,
      // Night fog is dark blue on dark blue, so it takes more to show.
      veil: !fog ? 0 : style === 3 ? 0.62 : 0.36,
      wet: +rain,
      precipitation: rain ? "rain" : snow ? "snow" : null,
    };
  }

  return {
    atmosphere,
    summarize,
    fetchWeather,
    reportAt,
    current,
    instant,
    minutes,
    cue,
    clock: (time) => clock.format(new Date(time)),
    date: (time) => date.format(new Date(time)),
    day: (time) => dateKey.format(new Date(time)),
    label: (time) => stamp.format(new Date(time)),
    zone: stamp.formatToParts(new Date()).find((p) => p.type === "timeZoneName")
      .value,
  };
}
