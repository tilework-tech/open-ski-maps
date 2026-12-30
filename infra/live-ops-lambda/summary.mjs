// One row for each resort in GET /api/ops/summary. The map's own rules decide what a report says, so
// the table and the panel of a map always agree.
import { rough } from '../../engine/acreage.js'
import { operations } from '../../engine/operations.js'
import { localDate } from '../../pipeline/live/ops/dates.mjs'

const EMPTY = { lifts: {}, closedTrails: [], unreportedTrails: [] }

/** A report as the map reads it, or null when the map would refuse it. */
function reading({ fetchedAt, reportedOn, today }, { timeZone }, now) {
  const ops = operations(null)
  return ops.use({ fetchedAt, reportedOn, today }, now, (time) => localDate(new Date(time), timeZone)) ? ops : null
}

const SECOND = 1000
const DAY = 24 * 60 * 60 * SECOND
/** The map uses a report for half a day at most, and never past midnight at the resort. */
function endOf(fetchedAt, { timeZone }) {
  const start = Math.floor(Date.parse(fetchedAt) / SECOND) * SECOND
  const clock = new Intl.DateTimeFormat('en-GB', { timeZone, timeStyle: 'medium' }).format(start)
  const [hours, minutes, seconds] = clock.split(':').map(Number)
  const sinceMidnight = ((hours * 60 + minutes) * 60 + seconds) * SECOND
  return new Date(start + Math.min(DAY / 2, DAY - sinceMidnight)).toISOString()
}

/** Whether a row still says something about today. */
export const isCurrent = ({ fetchedAt, reportedOn }, map, now) => !!reading({ fetchedAt, reportedOn, today: EMPTY }, map, now)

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
    validUntil: endOf(fetchedAt, map),
  }
}
