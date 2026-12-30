// Weather from the national service of the mountain's country: the National
// Weather Service in the United States, and Environment and Climate Change
// Canada. Both allow commercial use and answer browsers directly. The readings
// become two hourly series, one for the summit and one for the base.

const HOUR = 3600000;
const NWS = "https://api.weather.gov/";
const ECCC = "https://api.weather.gc.ca/collections/";
// The average cooling of the air with height, in °C per meter.
const LAPSE = 0.0065;
// How long a report of the clouds stands in for hours without one.
const SKY = 12 * HOUR;
// Clouds spread far, but a shower or fog bank does not. In kilometers.
const LOCAL = 75;

const known = (value) => value != null;
const number = (value) => (Number.isFinite(value) ? value : null);
const utc = (ms) => new Date(ms).toISOString().slice(0, 19) + "Z";
const hourOf = (ms) => Math.floor(ms / HOUR) * HOUR;

/**
 * One forecast cell or station. `hours` holds a reading per hour: `temp` in °C,
 * `wind` and `gust` in km/h, `cloud` in %, `visibility` in m, and `snow` or its `liquid`
 * in mm over the hour that ends then. `falling` is snow, rain, freezing rain,
 * mixed or none.
 */
function source(elevation, { station = false, km = 0 } = {}) {
  const hours = new Map();
  return {
    elevation,
    station,
    km,
    hours,
    /** Add what is known, without replacing an earlier value. */
    add(time, reading) {
      const old = hours.get(time) ?? {};
      for (const key in reading)
        if (known(reading[key])) old[key] ??= reading[key];
      hours.set(time, old);
    },
  };
}
function find(sources, time, key) {
  for (const from of sources) {
    const reading = from.hours.get(time);
    if (known(reading?.[key])) return { from, reading, value: reading[key] };
  }
}

/** Fill gaps of up to `longest` hours, on a line or with the nearest value. */
function fill(values, longest, line = true) {
  const at = values.flatMap((v, i) => (known(v) ? [i] : []));
  return values.map((value, i) => {
    if (known(value)) return value;
    const near = at
      .filter((k) => Math.abs(k - i) <= longest)
      .sort((a, b) => Math.abs(a - i) - Math.abs(b - i))[0];
    if (near === undefined) return null;
    const before = at.findLast((k) => k < i),
      after = at.find((k) => k > i);
    if (!line || before === undefined || after === undefined)
      return values[near];
    const share = (i - before) / (after - before);
    return values[before] + share * (values[after] - values[before]);
  });
}

/** Whether what falls is snow in air of `temp`, given what a source saw. */
function snowy(kind, seenAt, temp) {
  if (kind === "snow") return temp <= 2;
  if (kind === "freezing") return false;
  // Rain in freezing air is freezing rain, not snow.
  if (kind === "rain" && seenAt <= 0) return false;
  return temp <= 1;
}

/** The hours at one height. `air` and `sky` list the sources, best first. */
function series(elevation, times, air, sky = air) {
  const temps = fill(
    times.map((time) => {
      const found = find(air, time, "temp");
      return found && found.value - LAPSE * (elevation - found.from.elevation);
    }),
    6,
  );
  const blowing = (time, key) => {
    // A gust counts only where the wind was measured. Another station's gust can
    // come from the coast.
    const found = find(air, time, "wind"),
      value = found?.reading[key];
    if (!known(value)) return undefined;
    // A forecast cell knows its terrain. A station's wind follows the usual
    // 1/7 power law, because the air moves faster higher up.
    if (!found.from.station) return value;
    const rise = elevation - found.from.elevation;
    return value * (1 + Math.abs(rise) / 10) ** (Math.sign(rise) / 7);
  };
  const winds = fill(
    times.map((time) => blowing(time, "wind")),
    6,
  );
  const clouds = fill(
    times.map((time) => find(sky, time, "cloud")?.value),
    SKY / HOUR,
    false,
  );
  // Fog in a valley says nothing about a summit far above it.
  const level = sky.filter(
    (s) => !s.station || Math.abs(s.elevation - elevation) <= 300,
  );
  return times.map((time, i) => {
    const temp = temps[i];
    const seen = find(sky, time, "falling");
    const wet = seen && seen.value !== "none";
    const snowing = wet && snowy(seen.value, seen.reading.temp, temp);
    const visibility = find(level, time, "visibility")?.value ?? null;
    const fog =
      find(level, time, "fog") || (known(visibility) && visibility < 1000);
    const cloud = wet ? Math.max(90, clouds[i] ?? 0) : clouds[i];

    const snow = find(sky, time, "snow"),
      liquid = find(sky, time, "liquid");
    const gust = blowing(time, "gust");
    let depth = 0;
    if (snow) depth = snowy("snow", 0, temp) ? snow.value : 0;
    // Snow is usually about ten times as deep as its water.
    else if (liquid && snowy(wet && seen.value, liquid.reading.temp, temp))
      depth = 10 * liquid.value;

    return {
      temperature_2m: known(temp) ? (temp * 9) / 5 + 32 : null,
      wind_speed_10m: known(winds[i]) ? winds[i] / 1.609344 : null,
      // Many stations send a gust only when there is one.
      wind_gusts: known(gust) && gust > winds[i] ? gust / 1.609344 : null,
      snowfall: depth / 25.4,
      // Without any of these, no snow only means that nobody looked.
      precipitation_known: +!!(snow || liquid || seen),
      cloud_cover: cloud,
      weather_code: wet
        ? snowing
          ? 73
          : 63
        : fog
          ? 45
          : [12, 50, 88].filter((limit) => cloud >= limit).length,
      visibility,
      station: find(sky, time, "words")?.value ?? null,
    };
  });
}

/** What a short forecast or report in English says about the sky. */
function words(text) {
  // The second sentence only names risks, and snow on the ground is not falling.
  const phrase = text.split(".")[0].replace(/(blowing|drifting) snow/gi, "");
  const has = (pattern) => pattern.test(phrase);
  const snow = has(/snow|flurr|ice (pellets|crystals)/i),
    rain = has(/rain|drizzle/i) || (has(/shower|storm/i) && !snow);
  const sure = !has(/chance|possible|risk|vicinity/i);
  const [, cloud] = [
    [/mostly cloudy|mainly cloudy/i, 80],
    [/cloudy periods|partly|mix of/i, 50],
    [/few clouds/i, 25],
    [/overcast|cloudy/i, 100],
    [/mainly|mostly/i, 15],
    [/sunny|clear|fair/i, 5],
  ].find(([pattern]) => has(pattern)) ?? [null, null];
  return {
    cloud,
    falling:
      sure && (snow || rain)
        ? snow && rain
          ? "mixed"
          : snow
            ? "snow"
            : has(/freezing/i)
              ? "freezing"
              : "rain"
        : null,
    // Mist is thinner than fog. Reports that mean either also give a distance.
    fog: (sure && has(/fog/i) && !has(/mist|patch|shallow/i)) || null,
  };
}

/** Each start of an hour in an interval such as 2026-12-27T13:00Z/P1DT6H. */
function span(interval) {
  const [start, length] = interval.split("/");
  const [, days = 0, hours = 0] = length.match(
    /^P(?:(\d+)D)?(?:T(?:(\d+)H)?)?/,
  );
  const from = hourOf(Date.parse(start));
  return Array.from({ length: 24 * days + +hours }, (_, i) => from + i * HOUR);
}
const LIKELY =
  /likely|definite|numerous|widespread|areas|occasional|frequent|intermittent|periods/;

function cell({ properties }, now) {
  // Offices update their forecasts several times a day.
  if (!(now - Date.parse(properties.updateTime) < 24 * HOUR))
    throw new Error("The US forecast is out of date");
  const from = source(properties.elevation.value);
  for (const [layer, key] of [
    ["temperature", "temp"],
    ["windSpeed", "wind"],
    ["windGust", "gust"],
    ["skyCover", "cloud"],
    ["visibility", "visibility"],
  ])
    for (const { validTime, value } of properties[layer]?.values ?? [])
      for (const time of span(validTime)) from.add(time, { [key]: value });
  for (const { validTime, value } of properties.weather?.values ?? []) {
    const text = value
      .filter((w) => w.weather && LIKELY.test(w.coverage))
      .map((w) => w.weather.replaceAll("_", " "))
      .join(", ");
    const { falling, fog } = words(text);
    for (const time of span(validTime)) from.add(time, { falling, fog });
  }
  for (const { validTime, value } of properties.snowfallAmount?.values ?? []) {
    const hours = span(validTime);
    // The amount covers the whole interval, and an hour is named by its end.
    for (const time of hours)
      from.add(time + HOUR, { snow: value / hours.length });
  }
  return from;
}

const LAYERS = { CLR: 0, SKC: 0, FEW: 20, SCT: 40, BKN: 75, OVC: 100, VV: 100 };
const measured = (quantity) =>
  // X failed the quality checks and Q is questionable.
  "XQ".includes(quantity?.qualityControl ?? "-")
    ? null
    : number(quantity?.value);

function airport(reports) {
  const rows = reports
    .map((r) => r.properties)
    .map((p) => ({ ...p, ms: Date.parse(p.timestamp) }));
  const from = source(number(rows[0]?.elevation?.value), { station: true });
  if (from.elevation === null) return null;
  const off = (row) => Math.abs(row.ms - Math.round(row.ms / HOUR) * HOUR);
  // The report closest to the hour speaks for it.
  for (const row of rows.sort((a, b) => off(a) - off(b))) {
    const time = Math.round(row.ms / HOUR) * HOUR;
    const text = row.textDescription || "";
    const seen = words(
      [text, ...(row.presentWeather ?? []).map((w) => w.weather)]
        .join(", ")
        .replaceAll("_", " "),
    );
    const layers = (row.cloudLayers ?? []).flatMap(
      (layer) => LAYERS[layer.amount] ?? [],
    );
    from.add(time, {
      temp: measured(row.temperature),
      wind: measured(row.windSpeed),
      gust: measured(row.windGust),
      visibility: measured(row.visibility),
      cloud: layers.length ? Math.max(...layers) : seen.cloud,
      falling: seen.falling ?? (text ? "none" : null),
      fog: seen.fog,
      words: text || null,
    });
  }
  // A total grows until the hourly report, so the largest one is complete.
  const totals = new Map();
  for (const row of rows) {
    const liquid = measured(row.precipitationLastHour),
      time = Math.ceil(row.ms / HOUR) * HOUR;
    if (liquid !== null)
      totals.set(time, Math.max(liquid, totals.get(time) ?? 0));
  }
  for (const [time, liquid] of totals) from.add(time, { liquid });
  return from;
}

async function american({ summit, base, nws }, { now, days, read }) {
  const { times, since } = days(now);
  const official = (url) => {
    // Neither a pack nor a reply may send a visitor's browser elsewhere.
    if (!url?.startsWith(NWS)) throw new Error("Not a link to the NWS");
    return url;
  };
  async function reports(station) {
    const list = station + "/observations?limit=500&start=" + utc(times[0]);
    const { features } = await read(official(list));
    // Stations that report every five minutes need a second page.
    if (features.length === 500) {
      const { timestamp } = features.at(-1).properties;
      const older = await read(list + "&end=" + utc(Date.parse(timestamp)));
      features.push(...older.features);
    }
    return airport(features);
  }
  // A station may be down. The next one takes over.
  const attempt = (station) => reports(station).catch(() => null);
  const usual = nws?.observations.split("/observations")[0];
  const [top, foot, nearest] = await Promise.all([
    ...[summit, base].map(({ coordinates }) =>
      read(NWS + "points/" + coordinates.map((v) => +v.toFixed(4)).join()),
    ),
    usual && attempt(usual),
  ]);
  const links = [top, foot].map((p) => official(p.properties.forecastGridData));
  const loaded = new Map(
    [...new Set(links)].map((link) => [
      link,
      read(link).then((reply) => cell(reply, now)),
    ]),
  );
  const replies = await Promise.allSettled(
    links.map((link) => loaded.get(link)),
  );
  // One cell can stand in for the other, adjusted for height.
  const cells = replies.flatMap((reply) => reply.value ?? []);
  if (!cells.length) throw replies[0].reason;

  const stations = nearest ? [nearest] : [];
  // The hours before yesterday are welcome, but nothing waits for them.
  const past = times.filter((time) => time >= since && time <= now);
  const complete = () =>
    past.every((time) =>
      [0, 1, -1, 2, -2].some((h) =>
        find([...cells, ...stations], time + h * HOUR, "temp"),
      ),
    );
  // Many stations see snow but cannot measure it.
  const gauged = () =>
    past.every(
      (time) =>
        ["none", undefined].includes(find(stations, time, "falling")?.value) ||
        find(cells, time, "snow") ||
        find(stations, time, "liquid"),
    );
  if (!complete() || !gauged()) {
    const { features } = await read(
      official(top.properties.observationStations),
    );
    const others = features.map((f) => f.id).filter((id) => id !== usual);
    for (const id of others.slice(0, 3)) {
      const next = await attempt(id);
      if (next) stations.push(next);
      if (complete() && gauged()) break;
    }
  }
  return {
    times,
    current: hourOf(now),
    time: now,
    bands: [summit, base].map((band, i) =>
      series(band.elevation_m, times, [cells[i] ?? cells[0], ...stations]),
    ),
  };
}

// Code tables 6.5 of the ECCC SWOB guide. Codes for the past hour are left out.
const CODES = {
  snow: "78-84 86-90 104-108 324 345-346 374-378 382 390-392 415-417",
  mixed: "76-77 92-96 102-103 152-155 322 340-342 371-372 379-381 385 410-413",
  rain: "50-75 97-101 323 325 343-344 347-348 350-370 386-389",
  fog: "48-49 138 141 330 332-335",
  none: "125 128-132 300-305 409",
};
const present = new Map(
  Object.entries(CODES).flatMap(([kind, list]) =>
    list.split(" ").flatMap((range) => {
      const [from, to = from] = range.split("-").map(Number);
      return Array.from({ length: to - from + 1 }, (_, i) => [from + i, kind]);
    }),
  ),
);
const COVER = {
  ...{ 0: 0, 1: 20, 2: 40, 3: 75, 4: 100 },
  ...{ 32: 10, 33: 25, 34: 40, 35: 50, 36: 60, 37: 75, 38: 90, 39: 100 },
  ...{ 40: 100, 42: 0, 43: 10, 45: 0, 46: 100, 48: 0, 50: 0 },
};
// Other networks share their data under terms of their own.
const NETWORKS = ["MSC", "NAV CANADA"];
const clouds = [1, 2, 3, 4].map((i) => "cld_amt_code_" + i);
const checked = [
  "air_temp",
  "avg_wnd_spd_10m_pst10mts",
  "avg_wnd_spd_10m_pst2mts",
  "max_wnd_gst_spd_10m_pst10mts",
  "pcpn_amt_pst1hr",
];
const wanted = [
  "date_tm-value",
  "stn_nam-value",
  "data_pvdr-value",
  "prsnt_wx_1",
  "tot_cld_amt",
  "vis",
  "avg_vis_pst10mts",
  ...clouds,
  ...checked.flatMap((name) => [name, name + "-qa"]),
];

/** Kilometers between [latitude, longitude] and [longitude, latitude]. */
const distance = ([lat, lon], [x, y]) =>
  111.2 * Math.hypot(y - lat, (x - lon) * Math.cos((lat * Math.PI) / 180));
const box = ([lat, lon], size) =>
  [lon - 1.4 * size, lat - size, lon + 1.4 * size, lat + size]
    .map((v) => +v.toFixed(2))
    .join();

function surface(features, place) {
  const stations = new Map();
  for (const { geometry, properties: p } of features) {
    const name = p["stn_nam-value"],
      [x, y, z] = geometry?.coordinates ?? [];
    if (!NETWORKS.includes(p["data_pvdr-value"]) || !Number.isFinite(z))
      continue;
    const km = distance(place, [x, y]);
    if (!stations.has(name))
      stations.set(name, source(z, { station: true, km }));
    const pass = (key) =>
      [undefined, null, 100].includes(p[key + "-qa"]) ? number(p[key]) : null;
    const local = km <= LOCAL;
    const kind = local && present.get(p.prsnt_wx_1),
      liquid = pass("pcpn_amt_pst1hr"),
      cover = clouds.flatMap((key) => COVER[p[key]] ?? []),
      far = number(p.vis) ?? number(p.avg_vis_pst10mts);
    stations
      .get(name)
      .add(Math.round(Date.parse(p["date_tm-value"]) / HOUR) * HOUR, {
        temp: pass("air_temp"),
        wind: pass(checked[1]) ?? pass(checked[2]),
        gust: pass(checked[3]),
        cloud:
          number(p.tot_cld_amt) ?? (cover.length ? Math.max(...cover) : null),
        visibility: far === null || !local ? null : 1000 * far,
        liquid,
        fog: kind === "fog" || null,
        // Gauges register a tenth now and then in dry air.
        falling: kind
          ? kind === "fog"
            ? "none"
            : kind
          : liquid >= 0.2
            ? "mixed"
            : null,
      });
  }
  return [...stations.values()];
}

async function canadian({ summit, base }, { now, days, read }) {
  // Stations report late, so just after midnight the last hour is yesterday's.
  const { times, since } = days(now - 3 * HOUR);
  const place = summit.coordinates;
  const reports = (size, network = "") =>
    read(
      `${ECCC}swob-realtime/items?f=json&limit=5000&bbox=${box(place, size)}` +
        `&datetime=${utc(times[0])}/${utc(now)}&properties=${wanted.join()}` +
        `&_is-minutely_obs-value=false${network}`,
    ).then(({ features }) => surface(features, place));
  const [stations, pages] = await Promise.all([
    reports(0.9),
    // Without a city page the sky comes from the stations alone.
    read(
      `${ECCC}citypageweather-realtime/items?f=json&limit=50&bbox=${box(place, 0.6)}`,
    ).catch(() => null),
  ]);
  const past = times.filter((time) => time >= since && time <= now);
  // A station that misses many hours would mix its climate with another's.
  const steady = (s) =>
    past.filter((time) => known(s.hours.get(time)?.temp)).length >=
    0.7 * past.length;
  const current = past.findLast((time) =>
    find(stations.filter(steady), time, "temp"),
  );
  if (!current || now - current > 3 * HOUR)
    throw new Error("No recent Canadian station reports nearby");

  const city = (pages?.features ?? [])
    .filter((f) => now - Date.parse(f.properties.lastUpdated) < 6 * HOUR)
    .map((f) => ({
      ...f.properties,
      km: distance(place, f.geometry.coordinates),
    }))
    .sort((a, b) => a.km - b.km)[0];
  const english = (value) => value?.en;
  const forecast = city?.hourlyForecastGroup?.hourlyForecasts ?? [];
  const observed = english(city?.currentConditions?.condition);
  const phrase = observed ?? english(forecast[0]?.condition);
  const sky = [...stations];
  const watched = (time) =>
    past.some((t) => Math.abs(t - time) <= SKY && find(sky, t, "cloud"));
  // Clouds spread far, and in the north only airports report them.
  if (!past.every(watched))
    sky.push(...(await reports(2.2, "&data_pvdr-value=NAV%20CANADA")));
  if (phrase) {
    const seen = words(phrase);
    // A forecast ranks behind everything that was seen nearby.
    const page = source(summit.elevation_m, {
      km: observed ? city.km : Math.max(LOCAL, city.km),
    });
    if (observed) seen.falling ??= "none";
    page.add(current, seen);
    sky.push(page);
  }
  sky.sort((a, b) => a.km - b.km);

  const start =
    number(english(city?.currentConditions?.temperature?.value)) ??
    number(english(forecast[0]?.temperature.value));
  const bands = [summit, base].map(({ elevation_m }) => {
    // 100 m of height differ about as much as 10 km of distance.
    const score = (s) => s.km + Math.abs(s.elevation - elevation_m) / 10;
    const air = stations.filter(steady).sort((a, b) => score(a) - score(b));
    // The rest of the day follows the change that the city forecast expects.
    const seen = find(air, current, "temp");
    const temp = seen.value - LAPSE * (elevation_m - seen.from.elevation);
    const later = source(elevation_m);
    for (const { timestamp, temperature } of forecast) {
      const time = Date.parse(timestamp),
        change = number(english(temperature.value)) - start;
      if (time > current && start !== null)
        later.add(time, { temp: temp + change });
    }
    // Without a forecast the day stays as it is now.
    for (const time of times) if (time > current) later.add(time, { temp });
    return series(elevation_m, times, [...air, later], sky);
  });
  return { times, current, time: current, bands };
}

/**
 * Hourly models for the summit and base of `mountain`. `days(from)` gives the
 * `times` to read, until the end of today. Those before `since`, the start of
 * the day before `from`, may stay empty. `read(url)` returns JSON.
 */
export async function hourlyModels(mountain, tools) {
  const service = { US: american, CA: canadian }[mountain.country];
  if (!service || !mountain.weather)
    throw new Error("No weather service covers this mountain");
  const { times, current, time, bands } = await service(
    mountain.weather,
    tools,
  );
  const now = times.indexOf(current);
  return bands.map((rows) => ({
    current: { ...rows[now], time: Math.floor(time / 1000) },
    hourly: {
      time: times.map((t) => t / 1000),
      ...Object.fromEntries(
        Object.keys(rows[0]).map((key) => [key, rows.map((row) => row[key])]),
      ),
    },
  }));
}
