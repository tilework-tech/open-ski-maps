// One row for each resort in GET /api/ops/summary. The map's own rules decide what a report says, so
// the table and the panel of a map always agree.
import { rough } from '../../engine/acreage.js'
import { operations } from '../../engine/operations.js'
import { localDate } from '../../pipeline/live/ops/dates.mjs'

const EMPTY = { lifts: {}, closedTrails: [], unreportedTrails: [] }

/** A report as the map reads it, or null when the map would refuse it or it is of an earlier day. */
function reading({ fetchedAt, reportedOn, today }, { timeZone }, now) {
  const ops = operations(null)
  const isUsed = ops.use({ fetchedAt, reportedOn, today }, now, (time) => localDate(new Date(time), timeZone))
  return isUsed && !ops.outdated ? ops : null
}

const SECOND = 1000
const HOUR = 60 * 60 * SECOND
const DAY = 24 * HOUR
/**
 * Most resorts are read once a day, so a row must not carry the counts of midday into the night. A
 * map is different: it reads the resort again when somebody opens it.
 */
const LONGEST = 6 * HOUR
/** A lift that closes at 02:00 or earlier does so after midnight. */
const AFTER_MIDNIGHT = '02:00'

/** The time since midnight of a clock such as 16:00 or 16:00:30. */
const sinceMidnight = (clock) => {
  const [hours, minutes, seconds = 0] = clock.split(':').map(Number)
  return ((hours * 60 + minutes) * 60 + seconds) * SECOND
}
/**
 * When a row stops describing the day: after six hours, at midnight at the resort, or when the last
 * open lift closes. `closes` holds the closing times in the report. Those that had already passed do
 * not count, because the resort still reported an open lift.
 */
function endOf(fetchedAt, { timeZone }, closes = []) {
  const start = Math.floor(Date.parse(fetchedAt) / SECOND) * SECOND
  const read = sinceMidnight(new Intl.DateTimeFormat('en-GB', { timeZone, timeStyle: 'medium' }).format(start))
  // At noon 01:00 is still to come after midnight, but at 00:30 it is half an hour away.
  const ends = (time) => (time <= AFTER_MIDNIGHT && sinceMidnight(time) <= read ? DAY : sinceMidnight(time))
  const last = Math.max(...closes.map(ends))
  return new Date(start + Math.min(LONGEST, DAY - read, last > read ? last - read : DAY)).toISOString()
}

/** A saved row with the end of its life, or null when it says nothing about the day any more. */
export function current(row, map, now) {
  if (!reading({ ...row, today: EMPTY }, map, now)) return null
  const validUntil = [row.validUntil, endOf(row.fetchedAt, map)].sort()[0]
  return now < new Date(validUntil) ? { ...row, validUntil } : null
}

/**
 * The row of one snapshot, or null when it says nothing about today. A total counts what the resort
 * reported on, and a number that nobody reported is missing. After `validUntil` the row says nothing
 * about the day any more, also in a page that stays open. `ground` holds the patches of
 * engine/acreage.js, for resorts that report runs but no acres.
 */
export function summarize({ at: fetchedAt, reportedOn, ...today }, map, now) {
  const ops = reading({ fetchedAt, reportedOn, today }, map, now)
  if (!ops) return null
  const told = (type) => map[type + 's'].map((f) => ({ ...f, type })).filter((f) => !f.retired && ops.reported(f))
  const open = (features) => features.filter((f) => !ops.closed(f))
  const trails = told('trail'),
    lifts = told('lift')
  const running = new Set(open(trails).map((f) => f.id))
  const reported = ops.acres()
  let acres
  if (reported) acres = { acresOpen: reported.open, acresTotal: reported.total, acresEstimated: false }
  // One closed run in a report says little about the rest, so there is no estimate of nothing.
  else if (running.size && map.ground.length) {
    const sum = (patches) => rough(patches.reduce((total, [size]) => total + size, 0))
    acres = {
      acresOpen: sum(map.ground.filter(([, ids]) => ids.some((id) => running.has(id)))),
      acresTotal: sum(map.ground),
      acresEstimated: true,
    }
  }
  return {
    ...(trails.length && { trailsOpen: running.size, trailsTotal: trails.length }),
    ...(lifts.length && { liftsOpen: open(lifts).length, liftsTotal: lifts.length }),
    ...acres,
    reportedOn,
    fetchedAt,
    validUntil: endOf(
      fetchedAt,
      map,
      lifts.map((lift) => ops.closes(lift)).filter(Boolean),
    ),
  }
}
