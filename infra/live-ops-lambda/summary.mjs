// One row for each resort in GET /api/ops/summary. The map's own rules decide what a report says, so
// the table and the panel of a map always agree.
import { rough } from '../../engine/acreage.js'
import { operations } from '../../engine/operations.js'
import { localDate, localMinutes } from '../../pipeline/live/ops/dates.mjs'

const EMPTY = { lifts: {}, closedTrails: [], unreportedTrails: [] }

/** A report as the map reads it, or null when the map would refuse it or it is of an earlier day. */
function reading({ fetchedAt, reportedOn, today }, { timeZone, lifts, lit }, now) {
  const ops = operations(null, { lifts, lit })
  const at = (read) => (time) => read(new Date(time), timeZone)
  const isUsed = ops.use({ fetchedAt, reportedOn, today }, now, at(localDate), at(localMinutes))
  return isUsed && !ops.outdated ? ops : null
}

const SECOND = 1000
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
/**
 * Most resorts are read once a day, so a row must not carry the counts of midday into the night. A
 * map is different: it reads the resort again when somebody opens it.
 */
const LONGEST = 6 * HOUR
/** While lifts wait to open, a row without open trails lasts only this long. */
const SHORTEST = HOUR

/** The time since midnight at the resort. */
function sinceMidnight(time, { timeZone }) {
  const clock = new Intl.DateTimeFormat('en-GB', { timeZone, timeStyle: 'medium' }).format(time)
  const [hours, minutes, seconds] = clock.split(':').map(Number)
  return ((hours * 60 + minutes) * 60 + seconds) * SECOND
}
const inSeconds = (time) => Math.floor(+new Date(time) / SECOND) * SECOND
/** When a report stops describing the day: after six hours, or at midnight at the resort. */
function endOf(fetchedAt, map) {
  const start = inSeconds(fetchedAt)
  return new Date(start + Math.min(LONGEST, DAY - sinceMidnight(start, map))).toISOString()
}
/**
 * When the map closes what is open now, or opens what is closed, without a new report. It moves the
 * clock of `ops`, so ask it everything else first.
 */
function turnOf(ops, map, now) {
  const start = inSeconds(now)
  const passed = sinceMidnight(start, map)
  const before = ops.rest()
  const isTurn = (minute) => {
    ops.at(minute)
    return ops.rest() !== before
  }
  for (let minute = Math.floor(passed / MINUTE) + 1; minute * MINUTE < Math.min(passed + LONGEST, DAY); minute++)
    if (isTurn(minute)) return new Date(start + minute * MINUTE - passed).toISOString()
  return null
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
  const overnight = ops.rest() === 'night'
  const isWaiting = ops.rest() === 'lifts' && lifts.some((lift) => ['scheduled', 'hold'].includes(ops.state(lift)))
  const reported = ops.acres()
  let acres
  if (reported) acres = { acresOpen: reported.open, acresTotal: reported.total, acresEstimated: false }
  // One closed run in a report says little about the rest, so there is no estimate of nothing, unless
  // all runs are closed because no lift runs.
  else if ((running.size || (trails.length && ops.rest())) && map.ground.length) {
    const sum = (patches) => rough(patches.reduce((total, [size]) => total + size, 0))
    acres = {
      acresOpen: sum(map.ground.filter(([, ids]) => ids.some((id) => running.has(id)))),
      acresTotal: sum(map.ground),
      acresEstimated: true,
    }
  }
  const counts = {
    ...(trails.length && { trailsOpen: running.size, trailsTotal: trails.length }),
    ...(lifts.length && { liftsOpen: open(lifts).length, liftsTotal: lifts.length }),
    ...acres,
    ...(overnight && { overnight }),
    reportedOn,
    fetchedAt,
  }
  const ends = [endOf(fetchedAt, map), turnOf(ops, map, now)]
  if (isWaiting) ends.push(new Date(inSeconds(fetchedAt) + SHORTEST).toISOString())
  return { ...counts, validUntil: ends.filter(Boolean).sort()[0] }
}
