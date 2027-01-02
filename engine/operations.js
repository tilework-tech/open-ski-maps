// Open, closed, groomed and waiting, from a live report. A pack may also hold a
// status of its own. A sample is none: only what somebody reported is shown,
// and a feature that nobody reported on has no status. On a day with a report,
// such a feature is drawn as closed, because nobody said that it is open. So is
// one that is scheduled, on hold or partly open.

import legacy from "../assets/grooming.json" with { type: "json" };
import { pathKey } from "./grooming-key.js";
const blocked = new Set(legacy.blocked);
/** Live status older than this no longer describes the day. */
const LONGEST_HOURS = 12;
const HOUR = 3600000;
const CM = 1 / 2.54;
/** A report older than this, in days, is not about today. */
const OLDEST_REPORT = 2;
/** Nobody waits longer than this, in minutes. */
const LONGEST_WAIT = 240;
/** A time of day such as 16:00. */
const CLOCK = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const DAY = 24 * HOUR;
/** The deepest snow anybody measured was about 465 inches. */
const DEEPEST = 500;
/** No ski area is larger than this, in acres. */
const LARGEST = 50000;
/** What a report can say about a lift or a run besides open and closed. */
const STATES = new Set(["scheduled", "hold", "partial"]);

const link = (url) => (/^https?:\/\//i.test(url ?? "") ? url : "");
const isObject = (value) =>
  !!value && typeof value === "object" && !Array.isArray(value);

/** Depths in inches. The feed measures in centimeters. */
function snowOf(report) {
  const depth = (cm, inches) => {
    const value = Number.isFinite(cm) ? Math.round(10 * cm * CM) / 10 : inches;
    return Number.isFinite(value) && value >= 0 && value <= DEEPEST
      ? value
      : undefined;
  };
  const snow = {
    base_in: depth(report?.baseDepth_cm, report?.base_in),
    baseMax_in: depth(report?.baseMax_cm, report?.baseMax_in),
    new24h_in: depth(report?.snowfall24h_cm, report?.new24h_in),
  };
  const known = Object.entries(snow).filter(([, v]) => v !== undefined);
  return known.length ? Object.fromEntries(known) : null;
}

/** The ground that the resort counts as open, in acres, or null. */
function acresOf({ openAcres: open, totalAcres: total }) {
  const real = (n) => Number.isFinite(n) && n >= 0 && n <= LARGEST;
  if (!real(open)) return null;
  return real(total) && total >= open && total > 0 ? { open, total } : { open };
}

/** Days between two dates such as 2026-12-27. */
const daysApart = (from, to) => (Date.parse(to) - Date.parse(from)) / DAY;

/**
 * One report in a safe form, or null when it is malformed. `complete` says that
 * a trail it does not mention is open. Otherwise that trail has no status.
 */
function report(day, complete = false) {
  if (
    !isObject(day?.lifts) ||
    !Object.values(day.lifts).every((l) => typeof l?.open === "boolean") ||
    ![day.closedTrails, day.unreportedTrails ?? []].every(Array.isArray)
  )
    return null;
  const closed = new Set(day.closedTrails),
    unreported = new Set(day.unreportedTrails);
  return {
    lifts: day.lifts,
    // Older reports have none.
    states: new Map(
      Object.entries(isObject(day.states) ? day.states : {}).filter(
        ([, state]) => STATES.has(state),
      ),
    ),
    closed,
    openParks: new Set(Array.isArray(day.openParks) ? day.openParks : []),
    parkCounts: isObject(day.parkCounts) ? day.parkCounts : {},
    tells:
      complete || day.unreportedTrails
        ? (id) => !unreported.has(id)
        : (id) => closed.has(id),
    groomed: Array.isArray(day.groomedTrails)
      ? new Set(day.groomedTrails)
      : null,
    notes: [day.resortNotes ?? []]
      .flat()
      .filter((note) => typeof note === "string" && note.trim())
      .map((note) => note.trim()),
    snow: snowOf(day.snow),
    acres: acresOf(day),
  };
}

/** The reports of the day before `now`, oldest first. */
function past(live, now, day) {
  const { date, snapshots } = live.previousDay ?? {};
  if (!Array.isArray(snapshots)) return [];
  if (daysApart(date, day(now)) !== 1) return [];
  return snapshots
    .map((snapshot) => {
      const at =
          typeof snapshot?.at === "string" ? Date.parse(snapshot.at) : NaN,
        checked = report(snapshot);
      return checked && at && day(at) === date ? { ...checked, at } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.at - b.at);
}

/**
 * What a report of an earlier day still tells. It can list open lifts all night,
 * so it says nothing about what is open or closed today. The rest is shown with
 * the day of the report.
 */
const withoutStatus = ({ groomedTrails, resortNotes, snow }) => ({
  lifts: {},
  closedTrails: [],
  groomedTrails,
  resortNotes,
  snow,
});

/** Live status in a safe form, or null when it is malformed or too old. */
function usable(live, now, day) {
  const fetched = Date.parse(live?.fetchedAt),
    age = (now - fetched) / HOUR;
  if (
    live?.illustrative ||
    !(age > -0.25 && age < LONGEST_HOURS) ||
    ![live.source ?? "", live.sourceUrl ?? "", live.reportedOn ?? ""].every(
      (text) => typeof text === "string",
    ) ||
    day(fetched) !== day(now) ||
    daysApart(live.reportedOn, day(now)) > OLDEST_REPORT
  )
    return null;
  if (!report(live.today)) return null;
  const outdated = daysApart(live.reportedOn, day(now)) > 0,
    today = report(outdated ? withoutStatus(live.today) : live.today);
  return {
    outdated,
    today: { ...today, snow: today.snow ?? snowOf(live.snow) },
    past: past(live, now, day),
    source: live.source ?? "",
    sourceUrl: link(live.sourceUrl),
    fetchedAt: live.fetchedAt,
    reportedOn: live.reportedOn ?? "",
  };
}

/** The status that a pack brings along, unless it is a sample. */
function own(raw) {
  const today = raw && !raw.illustrative ? report(raw.today, true) : null,
    previous = today && report(raw.previous, true);
  return {
    today,
    past: previous ? [previous] : [],
    source: today ? raw.source : "",
    sourceUrl: "",
    fetchedAt: null,
    reportedOn: "",
  };
}

export function operations(packed) {
  const usual = own(packed);
  let data = usual,
    version = 0,
    moment = null;
  /** What was reported about today, or by the chosen time of the day before. */
  function day(previous) {
    if (!previous) return data.today;
    const { past } = data;
    return past.findLast((r) => !(r.at > moment)) ?? past[0] ?? null;
  }
  /** "scheduled", "hold" or "partial", or null for any other status or none. */
  const state = (f, previous) => day(previous)?.states.get(f.id) ?? null;
  function reported(f, previous) {
    const now = day(previous);
    if (!now) return false;
    if (now.states.has(f.id)) return true;
    // An omitted ID can mean the park was mapped after this report.
    if (f.park)
      return (
        now.tells(f.id) && (now.closed.has(f.id) || now.openParks.has(f.id))
      );
    return f.type === "lift" ? Object.hasOwn(now.lifts, f.id) : now.tells(f.id);
  }
  /**
   * Whether a feature is drawn as closed. Ask `reported` and `state` as well
   * before saying that somebody closed it.
   */
  function closed(f, previous) {
    if (f.retired || state(f, previous)) return true;
    const now = day(previous);
    if (!reported(f, previous)) return !!now || !!f.outOfService;
    return f.type === "lift" ? !now.lifts[f.id].open : now.closed.has(f.id);
  }
  /** Whether the day before has no saved report that tells about a feature. */
  const unrecorded = (f, previous) =>
    !!previous && !day(true) && !f.retired && !f.outOfService;
  /** The trails that a live report calls groomed. */
  const groomingList = (previous) =>
    data === usual ? undefined : day(previous)?.groomed;
  /** Checking a whole path takes a while, and maps ask in every frame. */
  const verified = new WeakMap();
  function verifiedPath(f) {
    if (!verified.has(f)) verified.set(f, legacyPath(f));
    return verified.get(f);
  }
  function legacyPath(f) {
    const entry = legacy.verified[f.id];
    if (!entry) return null;
    const key = pathKey(f.path);
    if (Array.isArray(entry))
      return key === entry[0] ? f.path.slice(entry[1], entry[2]) : null;
    return entry === key ? f.path : null;
  }
  /** Where snow shows corduroy and machines work: all or a part of a run. */
  function groomedPath(f, previous = false) {
    if (
      f.type !== "trail" ||
      f.retired ||
      f.outOfService ||
      f.area ||
      f.glade ||
      (f.grooming !== undefined &&
        f.grooming !== "unknown" &&
        f.grooming !== "classic")
    )
      return null;
    const fallback = f.grooming === undefined;
    if (fallback && blocked.has(f.id)) return null;
    const list = groomingList(previous);
    if (list) return list.has(f.id) ? f.path : null;
    if (!fallback) return f.grooming === "classic" ? f.path : null;
    return verifiedPath(f);
  }
  /**
   * What is known about the grooming of a run. "reported" and "unlisted" come
   * from a live report with a list of groomed runs. "typical" is static map data
   * and says nothing about the day. "unknown" is an open question, and null
   * means that the question does not arise.
   */
  function grooming(f, previous) {
    if (f.type !== "trail" || f.retired || f.outOfService) return null;
    const list = groomingList(previous);
    if (list?.has(f.id)) return "reported";
    if (f.area || f.glade) return null;
    // A run without a status may be on the list under a name nobody matched.
    // One section of a partly open run may be groomed without the rest.
    if (list?.size)
      return reported(f, previous) && state(f, previous) !== "partial"
        ? "unlisted"
        : "unknown";
    return groomedPath(f, previous) ? "typical" : "unknown";
  }
  return {
    groomingList,
    groomedPath,
    grooming,
    /** The part of a run to mark as groomed on the map, or null. */
    groomedLine: (f, previous) =>
      grooming(f, previous) === "reported" && !f.area
        ? f.path
        : groomedPath(f, previous),
    groomed: (f, previous) => groomedPath(f, previous) === f.path,
    /**
     * Shows live status. Status that is malformed, too old or missing leaves
     * the map without any, and so does a new day. `dayOf` gives the day of a
     * time at the resort. Returns whether the map now shows live status.
     */
    use(next, now = new Date(), dayOf = () => "") {
      const checked = usable(next, +now, dayOf);
      data = checked ?? usual;
      version++;
      return !!checked;
    },
    /** Moves the day before to a time, in ms. Returns whether that changes it. */
    scrub(time) {
      const before = day(true);
      moment = time;
      const changes = day(true) !== before;
      if (changes) version++;
      return changes;
    },
    /** Whether live status is on the map after its day has ended. */
    expired: (now, dayOf) =>
      data !== usual &&
      (dayOf(data.fetchedAt) !== dayOf(now) ||
        now - Date.parse(data.fetchedAt) > LONGEST_HOURS * HOUR),
    /** Grows whenever the status may look different. */
    get version() {
      return version;
    },
    get live() {
      return data !== usual;
    },
    /** Whether the live report is of an earlier day, and so without any status. */
    get outdated() {
      return !!data.outdated;
    },
    /** Whether there is any report about that day. */
    known: (previous) => !!day(previous),
    get source() {
      return data.source;
    },
    get sourceUrl() {
      return data.sourceUrl;
    },
    get fetchedAt() {
      return data.fetchedAt;
    },
    /** The day that the source gives its report, as 2026-12-27, if it has one. */
    get reportedOn() {
      return data.reportedOn;
    },
    closed,
    unrecorded,
    /** Whether a feature may look open: chairs move, skiers ski, lamps are lit. */
    running: (f, previous) => !closed(f, previous) && !unrecorded(f, previous),
    /** Whether the source says anything about a feature that day. */
    reported,
    state,
    /** Recorded park totals or counts by type. Missing fields are unknown. */
    parkCounts(f, previous) {
      if (!f.park || !reported(f, previous)) return null;
      const counts = day(previous).parkCounts[f.id];
      if (!isObject(counts)) return null;
      const known = [
        "total",
        "jumps",
        "jibs",
        "rails",
        "halfpipes",
        "superpipes",
      ].filter((key) => Number.isSafeInteger(counts[key]) && counts[key] >= 0);
      return known.length
        ? Object.fromEntries(known.map((key) => [key, counts[key]]))
        : null;
    },
    /** { base_in, baseMax_in, new24h_in }, each only if reported, or null. */
    snow: (previous) => day(previous)?.snow ?? null,
    /** { open, total } in acres, as the resort reports them, or null. */
    acres: (previous) => day(previous)?.acres ?? null,
    /** What the resort wrote, as plain text. */
    notes: (previous) => day(previous)?.notes ?? [],
    /** When the report was read that applies to the day before, in ms. */
    get snapshotAt() {
      return day(true)?.at ?? null;
    },
    wait(f, previous) {
      const minutes = day(previous)?.lifts[f.id]?.wait_min;
      return !closed(f, previous) &&
        Number.isFinite(minutes) &&
        minutes >= 0 &&
        minutes <= LONGEST_WAIT
        ? minutes
        : null;
    },
    /**
     * When the resort closes a lift that it reports open, as 16:00 in the time of
     * the resort, or null. It is a plan of the resort, never an estimate.
     */
    closes(f, previous) {
      if (f.type !== "lift" || !reported(f, previous) || closed(f, previous))
        return null;
      const time = day(previous).lifts[f.id].closes;
      return typeof time === "string" && CLOCK.test(time) ? time : null;
    },
    visible: (f, previous, all) => all || !closed(f, previous),
  };
}
