import {
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { localDate, reportDate } from "./dates.mjs";
import { closingTime } from "./hours.mjs";
import { matchFeatures } from "./match.mjs";
import { OPTED_OUT } from "./opt-out.mjs";
import { politeFetcher } from "./polite.mjs";
import {
  onPage,
  readAcres,
  readNotes,
  readSnow,
  readStatus,
  tidy,
} from "./read.mjs";
import { statusIn } from "./status.mjs";

/** A report older than this says nothing about today, unless its source is stricter. */
const OLDEST_REPORT_DAYS = 2;
/** Nobody waits longer than this, in minutes. */
const LONGEST_WAIT = 240;
/** Less than this share of the page or of the map means that one has changed. */
const LEAST_MATCHED = 0.5;

function save(file, value) {
  writeFileSync(file + ".new", JSON.stringify(value));
  renameSync(file + ".new", file);
}

/**
 * Reads the pages of a source: the report, and the others in `also` by their name.
 * Those hold extras, so one that fails is left out.
 */
export async function gather({ url, also = {}, invited = false }, get) {
  const text = await get(url, { invited });
  const others = await Promise.all(
    Object.entries(also).map(([name, address]) =>
      get(address, { invited }).then(
        (page) => [[name, page]],
        () => [],
      ),
    ),
  );
  return { text, extra: Object.fromEntries(others.flat()) };
}

/** The words that no reader knows, as [words, rows], the most frequent first. */
function unknownWords(rows) {
  const counts = new Map();
  for (const { said } of rows)
    if (said) counts.set(said, (counts.get(said) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
}

/**
 * Turns the pages of a source into the file for one mountain. `pack` holds its
 * lifts, its trails and its time zone.
 */
export function convert({ text, extra }, source, pack, now) {
  if (source.selectReport) text = source.selectReport(text);
  /** The date that a pattern or a function finds, with its age, or null. */
  const dated = (updated) => {
    const stamp =
      typeof updated === "function"
        ? updated(text, extra)
        : onPage(
            text,
            (page) => tidy(page.body.textContent).match(updated)?.[1],
          );
    return stamp
      ? reportDate(stamp, now, {
          dayFirst: source.dayFirst,
          timeZone: pack.timeZone,
        })
      : null;
  };
  let report;
  if (source.updated) {
    report = dated(source.updated);
    if (!report) throw new Error("The report has no date");
    if (report.age > (source.oldest ?? OLDEST_REPORT_DAYS))
      throw new Error(`The report is ${report.age} days old`);
  }
  const today = localDate(now, pack.timeZone);
  const rows = readStatus(text, source, extra).map(({ hours, ...row }) => ({
    ...row,
    open: typeof row.open === "boolean" ? row.open : null,
    closes: closingTime(hours, today) ?? undefined,
  }));
  const unknown = unknownWords(rows);
  if (rows.every((row) => statusIn(row) === "unknown"))
    throw new Error(
      "No status on the page" +
        (unknown.length ? `, only "${unknown[0][0]}"` : ""),
    );
  const {
    status,
    states,
    parkCounts,
    waits,
    closes,
    groomed,
    matched,
    unmatched,
    conflicts,
  } = matchFeatures(rows, pack, source.aliases);
  // A row that only says "groomed" is an extra, so a strange name there proves nothing.
  const extras = new Set(
      rows
        .filter((row) => row.groomed && statusIn(row) === "unknown")
        .map((row) => row.name),
    ),
    total = rows.length - unmatched.filter((name) => extras.has(name)).length,
    found = rows.length - unmatched.length,
    named = [...pack.lifts, ...pack.trails].filter((f) => f.name && !f.retired);
  if (
    !(status.size || states.size) ||
    (found < total * LEAST_MATCHED && matched < named.length * LEAST_MATCHED)
  )
    throw new Error(`Only ${found} of ${total} names match the map`);
  const lifts = pack.lifts.filter((f) => !f.retired),
    { trails } = pack;
  const notes = readNotes(text, source, extra),
    acres = readAcres(text, source, extra),
    // Zero beside an open run is a field that nobody filled in.
    blank = !acres?.openAcres && trails.some((f) => status.get(f.id));
  const isSnowOld =
    source.snow?.updated && !(dated(source.snow.updated)?.age <= 0);
  const parks = trails.filter((f) => f.park);
  const counts = parks
    .filter((f) => parkCounts.has(f.id))
    .map((f) => [f.id, parkCounts.get(f.id)]);
  const file = {
    illustrative: false,
    fetchedAt: now.toISOString(),
    reportedOn: source.undated ? undefined : report?.date,
    source: source.name,
    sourceUrl: source.page ?? source.url,
    today: {
      lifts: Object.fromEntries(
        lifts
          .filter((f) => status.has(f.id))
          .map((f) => {
            const open = status.get(f.id),
              wait = waits.get(f.id);
            // Nobody waits for a lift that stands still.
            const real = open && wait >= 0 && wait <= LONGEST_WAIT;
            return [
              f.id,
              {
                open,
                ...(real && { wait_min: Math.round(wait) }),
                // The hours of a closed lift say nothing about today.
                ...(open && closes.has(f.id) && { closes: closes.get(f.id) }),
              },
            ];
          }),
      ),
      // Older reports cannot know about parks newly added to the map.
      ...(parks.length && {
        openParks: parks.filter((f) => status.get(f.id)).map((f) => f.id),
      }),
      ...(counts.length && { parkCounts: Object.fromEntries(counts) }),
      closedTrails: trails
        .filter((f) => status.get(f.id) === false)
        .map((f) => f.id),
      unreportedTrails: trails
        .filter((f) => !status.has(f.id))
        .map((f) => f.id),
      // Scheduled, on hold or partly open. Those lifts are not in `lifts`, and those
      // trails are in `unreportedTrails`, for maps that do not know this field.
      states: states.size ? Object.fromEntries(states) : undefined,
      // A report without one groomed run may be one that leaves grooming out.
      groomedTrails: groomed.size
        ? trails.filter((f) => groomed.has(f.id)).map((f) => f.id)
        : undefined,
      resortNotes: notes.length ? notes : undefined,
      ...(blank ? null : acres),
    },
    snow: (!isSnowOld && readSnow(text, source, extra)) || undefined,
  };
  const isKnown = (f) => status.has(f.id) || states.has(f.id);
  const count = (features) => ({
    reported: features.filter(isKnown).length,
    open: features.filter((f) => status.get(f.id)).length,
    mapped: features.length,
  });
  return {
    file,
    lifts: count(lifts),
    trails: count(trails),
    groomed: file.today.groomedTrails?.length ?? null,
    snow: file.snow ?? null,
    acres: file.today.openAcres ?? null,
    unmatched,
    conflicts,
    unknown,
    unreported: [
      ...new Set(
        [...lifts, ...trails]
          .filter((f) => f.name && !isKnown(f))
          .map((f) => f.name),
      ),
    ],
  };
}

/**
 * Reads every approved source and writes one file per mountain to `out`, with
 * an index of them. A source that fails keeps its last file, which the website
 * stops using once it is too old. Files of mountains that are no longer approved
 * are removed. Returns one result per source.
 */
export async function refresh({
  sources,
  providers,
  packFor,
  out,
  now = new Date(),
  gap,
  optedOut = OPTED_OUT,
}) {
  mkdirSync(out, { recursive: true });
  const get = politeFetcher({ gap }),
    texts = new Map();
  const results = await Promise.all(
    sources.map(async (source) => {
      const { slug, provider, url } = source;
      try {
        if (optedOut.has(slug)) throw new Error("The resort opted out");
        if (providers[provider]?.status !== "wired")
          throw new Error("The provider is not approved: " + provider);
        if (!texts.has(url)) texts.set(url, gather(source, get));
        const pages = await texts.get(url);
        const { file, ...counts } = convert(pages, source, packFor(slug), now);
        save(join(out, slug + ".json"), file);
        return { slug, provider, ...counts };
      } catch (error) {
        // A network failure keeps its reason in the cause.
        const reason = error.cause?.code ? ` (${error.cause.code})` : "";
        return { slug, provider, error: error.message + reason };
      }
    }),
  );
  const approved = new Set(
    Object.values(providers).flatMap((p) =>
      p.status === "wired" ? p.mountains : [],
    ),
  );
  const mountains = {};
  for (const name of readdirSync(out).sort()) {
    const slug = name.slice(0, -5),
      file = join(out, name);
    if (!name.endsWith(".json") || slug === "index") continue;
    if (!approved.has(slug) || optedOut.has(slug)) {
      rmSync(file);
      continue;
    }
    try {
      mountains[slug] = JSON.parse(readFileSync(file, "utf8")).fetchedAt;
    } catch {
      // A damaged file from an earlier run stays out of the index.
    }
  }
  save(join(out, "index.json"), { mountains });
  return results;
}
