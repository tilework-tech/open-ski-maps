// What the last day of weather suggests about the snow. Simple rules on hourly
// readings, with the numbers behind them. Nobody has looked at the snow.

const HOUR = 3600000;
const FREEZING = 32;
/** Well above freezing, so that the surface gets wet. */
const THAW = 35;
/** Cold enough to freeze a wet surface through, for three hours. */
const REFREEZE = 28;
const FRESH = 3;
/** Dry snow drifts from about 20 mph. Hours of more than that leave bare spots. */
const GALE = 25;
const SNOWING = 73,
  RAINING = 63;

const degrees = (temp) => Math.round(temp) + "°F";
const inches = (depth) => Math.round(10 * depth) / 10 + "″";

/**
 * `hours` are readings for the `summit` and the `base`, oldest first. `clock`
 * tells the `hour` and the `day` of a moment at the mountain, and whether the
 * text looks back at a `past` day. Returns { label, facts }, or null when the
 * readings suggest nothing or have gaps.
 */
export function snowCue(hours, time, clock) {
  const rows = hours.filter(
      (row) => row.time > time - 24 * HOUR && row.time <= time,
    ),
    now = rows.at(-1);
  if (
    rows.length < 22 ||
    time - now.time > 1.5 * HOUR ||
    rows.some((row) => !row.summit.measured || !row.base.measured)
  )
    return null;

  /** When it was, in words that fit the day on the screen. */
  function when(ms) {
    const h = clock.hour(ms);
    if (h < 5 || h >= 21) return "overnight";
    const part = h < 12 ? "morning" : h < 17 ? "afternoon" : "evening";
    if (clock.day(ms) === clock.day(time))
      return (clock.past ? "that " : "this ") + part;
    return clock.past ? `the ${part} before` : "yesterday " + part;
  }
  const place = (end) => "at the " + end;
  const sum = (end, from = 0) =>
    rows.slice(from).reduce((total, row) => total + row[end].snow, 0);
  /** Whether snow fell that no gauge measured. */
  const uncounted = (end, from = 0) =>
    rows.slice(from).some((r) => r[end].code === SNOWING && !r[end].snow);
  const last = (end, test) => rows.findLastIndex((row) => test(row[end]));
  const peak = (end, key, from = 0) =>
    rows.slice(from).reduce((a, b) => (b[end][key] > a[end][key] ? b : a));

  const wetted = (r) => r.temp >= THAW || r.code === RAINING;
  /** What a thaw or rain melted is no longer fresh. */
  const dry = (end) => sum(end, last(end, wetted) + 1);
  function fresh(end) {
    const depth = dry(end);
    if (depth < FRESH) return null;
    return `${inches(depth)} of new snow ${place(end)} in 24 hours.`;
  }
  function soft(end) {
    const h = clock.hour(time);
    if (now[end].temp < THAW || h < 9 || h >= 18) return null;
    return `${degrees(now[end].temp)} ${place(end)}, above freezing.`;
  }
  const raining = (end) =>
    now[end].code === RAINING && now[end].temp > FREEZING
      ? `Rain ${place(end)} at ${degrees(now[end].temp)}.`
      : null;
  function icy(end) {
    const wet = last(end, wetted);
    if (wet < 0 || now[end].temp > REFREEZE + 2) return null;
    const after = rows.slice(wet + 1),
      rain = rows.slice(0, wet + 1).filter((r) => r[end].code === RAINING);
    if (
      after.filter((r) => r[end].temp <= REFREEZE).length < 3 ||
      sum(end, wet + 1) >= 1 ||
      uncounted(end, wet + 1)
    )
      return null;
    const coldest = after.reduce((a, b) => (b[end].temp < a[end].temp ? b : a)),
      warmest = peak(end, "temp");
    const start = rain.length
      ? `Rain ${when(rain.at(-1).time)} ${place(end)}`
      : `Warm ${when(warmest.time)} (${degrees(warmest[end].temp)} ${place(end)})`;
    const snow = sum(end, wet + 1);
    return (
      `${start}, then a freeze to ${degrees(coldest[end].temp)} ` +
      `${when(coldest.time)} with ` +
      (snow >= 0.1 ? `only ${inches(snow)} of new snow.` : "no new snow.")
    );
  }
  function wind(end) {
    const from = Math.max(0, rows.length - 12),
      strong = rows.slice(from).filter((r) => r[end].wind >= GALE);
    if (strong.length < 3) return null;
    const { gust } = peak(end, "gust", from)[end];
    return (
      `Wind up to ${Math.round(peak(end, "wind", from)[end].wind)} mph` +
      (gust > GALE ? `, with gusts to ${Math.round(gust)} mph,` : "") +
      ` ${place(end)} in the last 12 hours.`
    );
  }
  const both = (rule) => ["summit", "base"].map(rule).filter(Boolean);

  // Where the two ends differ, one word cannot describe the whole mountain.
  const frozen = (end) => now[end].temp <= FREEZING;
  const split =
    frozen("summit") === frozen("base")
      ? []
      : [
          `It is ${degrees(now.summit.temp)} at the summit and ` +
            `${degrees(now.base.temp)} at the base, so the snow can change with height.`,
        ];
  const snow = both(fresh);
  if (snow.length) {
    const moved = both(wind);
    return {
      label: "Likely fresh snow",
      facts: [
        ...snow,
        ...(moved.length
          ? [...moved, "The wind may have moved some of it."]
          : []),
        ...split,
      ],
    };
  }
  const rain = both(raining);
  if (rain.length)
    return { label: "Likely wet snow", facts: [...rain, ...split] };
  const thawing = both(soft);
  if (thawing.length)
    return {
      label: "Likely softening / spring snow",
      facts: [...thawing, ...split],
    };
  const crust = both(icy);
  if (crust.length)
    return { label: "Likely to be icy", facts: [...crust, ...split] };
  const scoured = both((end) =>
    rows.slice(-12).every((r) => r[end].temp < FREEZING) && !uncounted(end)
      ? wind(end)
      : null,
  );
  if (scoured.length)
    return {
      label: "Likely wind-scoured",
      facts: [
        ...scoured,
        `Only ${inches(Math.max(dry("summit"), dry("base")))} of new snow in 24 hours.`,
        ...split,
      ],
    };
  return null;
}
