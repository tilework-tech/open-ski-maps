// Open, closed and wait times, from operations.sample.json or from live status
// with the same shape. In a sample, a feature that the file does not mention
// counts as open. In live status it counts as not reported.

/** Live status older than this no longer describes the day. */
const LONGEST_HOURS = 12;

const link = (url) => (/^https?:\/\//i.test(url ?? "") ? url : "");

/** Live status in a safe form, or null when it is malformed or too old. */
function usable(live, now, day) {
  const age = (now - Date.parse(live?.fetchedAt)) / 3600000,
    today = live?.today;
  if (
    live?.illustrative ||
    !(age > -0.25 && age < LONGEST_HOURS) ||
    !today?.lifts ||
    Array.isArray(today.lifts) ||
    !Object.values(today.lifts).every((l) => typeof l?.open === "boolean") ||
    ![today.closedTrails, today.unreportedTrails ?? []].every(Array.isArray) ||
    ![live.source ?? "", live.sourceUrl ?? "", live.reportedOn ?? ""].every(
      (text) => typeof text === "string",
    ) ||
    day(live.fetchedAt) !== day(now)
  )
    return null;
  return {
    today,
    source: live.source ?? "",
    sourceUrl: link(live.sourceUrl),
    fetchedAt: live.fetchedAt,
    reportedOn: live.reportedOn ?? "",
  };
}

export function operations(sample) {
  let data = sample,
    live = false,
    sets = new Map();
  // Live status covers today only, and says nothing about the day before.
  const day = (previous) =>
    previous && (live || data?.previous) ? data.previous : data?.today;
  const has = (list, id) => {
    if (!sets.has(list)) sets.set(list, new Set(list));
    return sets.get(list).has(id);
  };
  function closed(f, previous) {
    if (f.retired) return true;
    const today = day(previous);
    if (!today) return false;
    if (f.type === "lift") return today.lifts[f.id]?.open === false;
    return has(today.closedTrails, f.id);
  }
  return {
    /**
     * Replaces the sample with live status. Status that is malformed or too old
     * brings the sample back, and so does a new day. `dayOf` gives the day of a
     * time at the resort. Returns whether the map now shows live status.
     */
    use(next, now = new Date(), dayOf = () => "") {
      const checked = usable(next, now, dayOf);
      live = !!checked;
      data = checked ?? sample;
      sets = new Map();
      return live;
    },
    get live() {
      return live;
    },
    get known() {
      return !!data;
    },
    get illustrative() {
      return data?.illustrative ?? false;
    },
    get source() {
      return data?.source ?? "";
    },
    get sourceUrl() {
      return data?.sourceUrl ?? "";
    },
    get fetchedAt() {
      return data?.fetchedAt ?? null;
    },
    /** The day that the source gives its report, as 2026-12-27, if it has one. */
    get reportedOn() {
      return data?.reportedOn ?? "";
    },
    get hasPrevious() {
      return !!data?.previous;
    },
    closed,
    /** Whether the source says anything about a feature that day. */
    reported(f, previous) {
      const today = day(previous);
      if (!today) return false;
      if (!live) return true;
      return f.type === "lift"
        ? Object.hasOwn(today.lifts, f.id)
        : !has(today.unreportedTrails ?? [], f.id);
    },
    wait: (f, previous) =>
      closed(f, previous)
        ? null
        : (day(previous)?.lifts[f.id]?.wait_min ?? null),
    visible: (f, previous, all) => all || !closed(f, previous),
  };
}
