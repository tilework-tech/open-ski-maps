// Answers GET /api/ops/<slug> with the lift and trail status of one mountain. It reads the resort's
// public report when somebody asks, at most once in ten minutes, and keeps a snapshot for each hour.
// GET /api/ops/summary counts what is open at every resort, from those snapshots alone. Once a day a
// schedule reads all resorts. The responses are described in docs/live-feeds.md.
import { localDate } from '../../pipeline/live/ops/dates.mjs'
import { OPTED_OUT } from '../../pipeline/live/ops/opt-out.mjs'
import { politeFetcher } from '../../pipeline/live/ops/polite.mjs'
import { convert, gather } from '../../pipeline/live/ops/refresh.mjs'
import { current, summarize } from './summary.mjs'

const FRESH_MS = 10 * 60 * 1000
/** CloudFront waits 30 seconds, and the page must still be read and saved after this. */
const BUDGET_MS = 18 * 1000
/** The daily visit starts no request after this. The function's timeout leaves time to save the rest. */
export const RUN_MS = 240 * 1000
/** Resorts that the daily visit reads at once, each on its own website. More need much more memory. */
const READERS = 8
/** Files that a new summary reads at once. */
const FILES = 32
/** Changes to the summary that lose to another one are made again, at most this often. */
const TRIES = 6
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

/**
 * Yesterday's snapshots, where the one nearest to each moment of the day carries its name. A report
 * that was already a day old when it was read says nothing about that day.
 */
function previousDay(day, date, timeZone) {
  const snapshots = (day?.snapshots ?? []).filter(({ reportedOn }) => !reportedOn || reportedOn >= date)
  if (!snapshots.length) return null
  const minutes = snapshots.map((snapshot) => minutesOf(snapshot.at, timeZone))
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
    snapshots: snapshots.map(({ reportedOn, ...snapshot }, i) => ({ ...snapshot, moment: names.get(i) })),
  }
}

/** Adds a snapshot in its place. A later one replaces an earlier one of the same hour. */
function withSnapshot(day, snapshot) {
  const hour = (s) => Math.floor(Date.parse(s.at) / HOUR_MS)
  const others = (day?.snapshots ?? []).filter((s) => hour(s) !== hour(snapshot))
  return { snapshots: [...others, snapshot].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)) }
}

/** Does the work for every item, a few at a time, and gives the results in order. */
async function each(items, limit, work) {
  const results = [],
    queue = items.entries()
  const worker = async () => {
    for (const [i, item] of queue) results[i] = await work(item)
  }
  await Promise.all(Array.from({ length: limit }, worker))
  return results
}

/** Asks for each address once, for resorts that share a page. */
function once(get) {
  const asked = new Map()
  return (address, options) => {
    if (!asked.has(address)) asked.set(address, get(address, options))
    return asked.get(address)
  }
}

const isDailyVisit = (event) => event.source === 'aws.events' && event['detail-type'] === 'Scheduled Event'

/**
 * `maps` holds the time zone, the features and the patches of ground of each mountain. `store` keeps
 * one file for each mountain and day: `read` gives { day, version } or null, and `write` gives false
 * when the file is no longer at the version that the caller read. `readSummary` and `writeSummary` do
 * the same for the summary.
 */
export function createHandler({
  sources,
  providers,
  maps,
  store,
  optedOut = OPTED_OUT,
  now = () => new Date(),
  log = console.error,
  gap = 1000,
  run = RUN_MS,
}) {
  const feeds = new Map(
    sources.filter((s) => !optedOut.has(s.slug) && providers[s.provider]?.status === 'wired').map((source) => [source.slug, source]),
  )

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
  async function look(source, map, time, get) {
    let pages
    try {
      pages = await gather(source, get)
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

  /**
   * The latest status of today at a resort. It is read again when nobody did so in the last ten
   * minutes. `isNew` says that this visit found it. When time is `up`, a failure says nothing about
   * the resort.
   */
  async function visit(source, time, get, up = () => false) {
    const { slug } = source
    const map = maps[slug]
    const date = localDate(time, map.timeZone)
    const saved = await load(slug, date)
    const latest = saved?.day.snapshots.at(-1)
    const failed = saved?.day.failed
    const isRecent = (stamp) => stamp && time - Date.parse(stamp) < FRESH_MS
    if (isRecent(latest?.at) || isRecent(failed?.at)) return { latest, problem: failed?.problem }
    const { snapshot, problem } = await look(source, map, time, get)
    if (snapshot) {
      await save(slug, date, saved, (day) => withSnapshot(day, snapshot))
      return { latest: snapshot, isNew: true }
    }
    if (!up()) await save(slug, date, saved, (day) => ({ snapshots: day?.snapshots ?? [], failed: { at: time.toISOString(), problem } }))
    return { latest, problem }
  }

  /** The rows of the summary from the snapshots of today. No resort is read. Without all of them it fails. */
  async function collect(time) {
    const rows = await each([...feeds.keys()], FILES, async (slug) => {
      const saved = await store.read(slug, localDate(time, maps[slug].timeZone))
      const latest = saved?.day.snapshots.at(-1)
      return [slug, latest && summarize(latest, maps[slug], time)]
    })
    return Object.fromEntries(rows.filter(([, row]) => row))
  }

  /** Puts rows into the summary, and gives all of it. The newest row of a resort stays. */
  async function record(rows, time) {
    for (let turn = 0; turn < TRIES; turn++) {
      // Others write at the same moment, so they must not all come back together.
      if (turn) await new Promise((done) => setTimeout(done, Math.random() * 100 * turn))
      const saved = await store.readSummary()
      const resorts = saved ? { ...saved.summary.resorts } : await collect(time)
      for (const [slug, row] of Object.entries(rows)) if (!(resorts[slug]?.fetchedAt > row.fetchedAt)) resorts[slug] = row
      const summary = { updatedAt: time.toISOString(), resorts }
      if (await store.writeSummary(summary, saved?.version)) return summary
    }
    throw new Error(`The summary changed ${TRIES} times in between`)
  }

  async function summary(time) {
    let found
    try {
      found = (await store.readSummary())?.summary ?? (await record({}, time))
    } catch (error) {
      log(`The summary could not be read: ${error.message}`)
      return reply(503, { error: 'The summary could not be read' }, UNREACHABLE)
    }
    const resorts = Object.entries(found.resorts)
      .filter(([slug]) => feeds.has(slug))
      .map(([slug, row]) => [slug, current(row, maps[slug], time)])
      .filter(([, row]) => row)
    return reply(200, { updatedAt: found.updatedAt, resorts: Object.fromEntries(resorts) }, LIVE)
  }

  /**
   * Reads every resort. One fetcher for all keeps to one request at a time on each website. When the
   * summary cannot be saved this fails, and Lambda repeats it a minute later without a new visit.
   */
  async function dailyVisit() {
    const start = performance.now()
    const up = () => performance.now() - start >= run
    const get = once(politeFetcher({ gap, timeout: 8000, budget: run }))
    const rows = {}
    await each([...feeds.values()], READERS, async (source) => {
      const time = now()
      const { latest } = await visit(source, time, get, up)
      const row = latest && summarize(latest, maps[source.slug], time)
      if (row) rows[source.slug] = row
    })
    await record(rows, now())
    const result = { resorts: feeds.size, withStatus: Object.keys(rows).length, seconds: Math.round((performance.now() - start) / 1000) }
    log(`The daily visit: ${JSON.stringify(result)}`)
    return result
  }

  return async function handler(event) {
    if (isDailyVisit(event)) return dailyVisit()
    const { method } = event.requestContext.http
    if (method !== 'GET' && method !== 'HEAD') return reply(405, { error: 'Only GET is allowed' }, NO_FEED)
    const [, slug] = event.rawPath.match(/^\/api\/ops\/([a-z0-9-]{1,80})$/) ?? []
    if (!slug) return reply(400, { error: 'The address names no mountain' }, NO_FEED)
    const time = now()
    if (slug === 'summary') return summary(time)
    const source = feeds.get(slug)
    if (!source) return reply(200, null, NO_FEED)

    const map = maps[slug]
    const dayBefore = new Date(Date.parse(localDate(time, map.timeZone)) - DAY_MS).toISOString().slice(0, 10)
    const [{ latest, problem, isNew }, before] = await Promise.all([
      // One fetcher for each visit, so that a failure to read robots.txt is not remembered.
      visit(source, time, politeFetcher({ gap, timeout: 8000, budget: BUDGET_MS })),
      load(slug, dayBefore),
    ])
    if (isNew) {
      const row = summarize(latest, map, time)
      // The summary is an extra: without it people still get the status that they asked for.
      if (row) await record({ [slug]: row }, time).catch((error) => log(`${slug}: the summary could not be written: ${error.message}`))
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
