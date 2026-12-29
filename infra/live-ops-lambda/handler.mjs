// Answers GET /api/ops/<slug> with the lift and trail status of one mountain. It reads the resort's
// public report when somebody asks, at most once in ten minutes, and keeps a snapshot for each hour.
// The response is described in docs/live-feeds.md.
import { localDate } from '../../pipeline/live/ops/dates.mjs'
import { OPTED_OUT } from '../../pipeline/live/ops/opt-out.mjs'
import { politeFetcher } from '../../pipeline/live/ops/polite.mjs'
import { convert, gather } from '../../pipeline/live/ops/refresh.mjs'

const FRESH_MS = 10 * 60 * 1000
/** CloudFront waits 30 seconds, and the page must still be read and saved after this. */
const BUDGET_MS = 18 * 1000
const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

/** The moments that the map marks on its timeline, in minutes after midnight at the resort. */
const MOMENTS = { opening: 8.5 * 60, midday: 12.5 * 60, endOfDay: 15.5 * 60, night: 19.5 * 60 }
/** A snapshot further away than this does not show the moment. */
const MOMENT_REACH = 90

const LIVE = 'public, max-age=600, stale-while-revalidate=3600'
const NO_FEED = 'public, max-age=3600'
const UNREACHABLE = 'public, max-age=120'

const reply = (statusCode, body, cache) => ({
  statusCode,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache },
  body: JSON.stringify(body),
})

/** Minutes after midnight at the resort. */
function minutesOf(time, timeZone) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit' }).format(new Date(time))
  const [hours, minutes] = parts.split(':').map(Number)
  return hours * 60 + minutes
}

/** Yesterday's snapshots, where the one nearest to each moment of the day carries its name. */
function previousDay(day, date, timeZone) {
  if (!day?.snapshots.length) return null
  const minutes = day.snapshots.map((snapshot) => minutesOf(snapshot.at, timeZone))
  const names = new Map()
  for (const [moment, target] of Object.entries(MOMENTS)) {
    const [nearest] = minutes
      .map((minute, i) => [Math.abs(minute - target), i])
      .filter(([distance, i]) => distance <= MOMENT_REACH && !names.has(i))
      .sort((a, b) => a[0] - b[0])
    if (nearest) names.set(nearest[1], moment)
  }
  return {
    date,
    snapshots: day.snapshots.map(({ reportedOn, ...snapshot }, i) => ({ ...snapshot, moment: names.get(i) })),
  }
}

/** Adds a snapshot in its place. A later one replaces an earlier one of the same hour. */
function withSnapshot(day, snapshot) {
  const hour = (s) => Math.floor(Date.parse(s.at) / HOUR_MS)
  const others = (day?.snapshots ?? []).filter((s) => hour(s) !== hour(snapshot))
  return { snapshots: [...others, snapshot].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)) }
}

/**
 * `maps` holds the time zone and the features of each mountain. `store` keeps one file for each
 * mountain and day: `read` gives { day, version } or null, and `write` gives false when the file is no
 * longer at the version that the caller read.
 */
export function createHandler({ sources, providers, maps, store, optedOut = OPTED_OUT, now = () => new Date(), log = console.error, gap = 1000 }) {
  const feeds = new Map(sources.map((source) => [source.slug, source]))

  /** The history of a day. Without it people still get the status of now. */
  async function load(slug, date) {
    try {
      return await store.read(slug, date)
    } catch (error) {
      log(`${slug}: the history could not be read: ${error.message}`)
      return null
    }
  }

  async function save(slug, date, saved, change) {
    try {
      if (await store.write(slug, date, change(saved?.day), saved?.version)) return
      // Someone else wrote in between. Their snapshot stays too.
      const latest = await store.read(slug, date)
      if (!(await store.write(slug, date, change(latest?.day), latest?.version))) log(`${slug}: the history changed twice, so this snapshot is lost`)
    } catch (error) {
      log(`${slug}: the history could not be written: ${error.message}`)
    }
  }

  /** Reads the report. Gives a snapshot, or what went wrong. */
  async function look(source, map, time) {
    let pages
    try {
      // One fetcher for each visit, so that a failure to read robots.txt is not remembered.
      pages = await gather(source, politeFetcher({ gap, timeout: 8000, budget: BUDGET_MS }))
    } catch (error) {
      log(`${source.slug}: ${error.message}`)
      return { problem: 'unreachable' }
    }
    try {
      const { file } = convert(pages, source, map, time)
      return { snapshot: { at: file.fetchedAt, reportedOn: file.reportedOn, ...file.today, snow: file.snow } }
    } catch (error) {
      log(`${source.slug}: ${error.message}`)
      return { problem: 'silent' }
    }
  }

  return async function handler(event) {
    const { method } = event.requestContext.http
    if (method !== 'GET' && method !== 'HEAD') return reply(405, { error: 'Only GET is allowed' }, NO_FEED)
    const [, slug] = event.rawPath.match(/^\/api\/ops\/([a-z0-9-]{1,80})$/) ?? []
    if (!slug) return reply(400, { error: 'The address names no mountain' }, NO_FEED)
    const source = feeds.get(slug)
    if (!source || optedOut.has(slug) || providers[source.provider]?.status !== 'wired') return reply(200, null, NO_FEED)

    const map = maps[slug]
    const time = now()
    const date = localDate(time, map.timeZone)
    const dayBefore = new Date(Date.parse(date) - DAY_MS).toISOString().slice(0, 10)
    const [saved, before] = await Promise.all([load(slug, date), load(slug, dayBefore)])

    let latest = saved?.day.snapshots.at(-1)
    let problem = saved?.day.failed?.problem
    const isRecent = (stamp) => stamp && time - Date.parse(stamp) < FRESH_MS
    if (!isRecent(latest?.at) && !isRecent(saved?.day.failed?.at)) {
      const found = await look(source, map, time)
      problem = found.problem
      if (found.snapshot) {
        latest = found.snapshot
        await save(slug, date, saved, (day) => withSnapshot(day, found.snapshot))
      } else {
        await save(slug, date, saved, (day) => ({ snapshots: day?.snapshots ?? [], failed: { at: time.toISOString(), problem } }))
      }
    }

    if (!latest) {
      if (problem === 'silent') return reply(200, null, LIVE)
      return reply(503, { slug, error: 'The report of the resort could not be read' }, UNREACHABLE)
    }
    const { at, reportedOn, ...today } = latest
    return reply(
      200,
      {
        slug,
        illustrative: false,
        fetchedAt: at,
        reportedOn,
        source: source.name,
        sourceUrl: source.page ?? source.url,
        today,
        previousDay: previousDay(before?.day, dayBefore, map.timeZone),
        snow: today.snow ?? null,
      },
      LIVE,
    )
  }
}
