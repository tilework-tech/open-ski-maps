import { disconnected } from './offline'

type Fetch = typeof globalThis.fetch
type Reader = (slug: string, signal?: AbortSignal) => Promise<object | null | undefined>

/** A source that takes longer than this, in ms, is out of reach. */
const PATIENCE = 20000
const isJson = (response: Response) => /\bjson\b/.test(response.headers.get('content-type') ?? '')

/**
 * Reads live lift and trail status for one mountain. `/api/ops/<slug>` reads the resort's report on
 * demand. Where it has none, a file that somebody published in `/live/ops` stands in. Null means that
 * neither has any, and undefined that something was broken or out of reach. Neither is an error,
 * because the map works without it.
 */
export function statusReader(get: Fetch = (...args) => globalThis.fetch(...args)): Reader {
  const fetch = (url: string, signal?: AbortSignal) => {
    const late = AbortSignal.timeout(PATIENCE)
    return get(url, { signal: signal ? AbortSignal.any([signal, late]) : late })
  }
  // A host without the service answers with a page. One question per visit is enough to know.
  let served = true

  async function onDemand(slug: string, signal?: AbortSignal) {
    if (!served) return null
    const response = await fetch('/api/ops/' + slug, signal)
    if (response.ok && isJson(response)) return response.json()
    if (!response.ok && response.status !== 404) throw new Error(response.status + ' from ' + response.url)
    if (!isJson(response)) served = false
    return null
  }
  async function file(name: string, signal?: AbortSignal) {
    const response = await fetch('/live/ops/' + name + '.json', signal)
    if (response.status === 404) return null
    if (!response.ok) throw new Error(response.status + ' from ' + response.url)
    return response.json()
  }
  // The index lists the mountains that have a file, so the others cost no failed request.
  async function published(slug: string, signal?: AbortSignal) {
    const index = await file('index', signal)
    return Object.hasOwn(index?.mountains ?? {}, slug) ? file(slug, signal) : null
  }
  return async (slug, signal) => {
    let broken = false
    for (const read of [onDemand, published])
      try {
        const status = await read(slug, signal)
        if (status) return status
      } catch {
        broken = true
      }
    return broken ? undefined : null
  }
}
const read = statusReader()

/** What is open at one resort. A field that the resort did not report is missing. */
export interface OpenCounts {
  trailsOpen?: number
  trailsTotal?: number
  liftsOpen?: number
  liftsTotal?: number
  acresOpen?: number
  acresTotal?: number
  /** Whether the acres are counted from the mapped runs, because the resort gives none. */
  acresEstimated?: boolean
  /** Whether the lifts have closed for the night, and so the trails too. */
  overnight?: boolean
  reportedOn?: string
  fetchedAt: string
  /** When the report stops describing the day at the resort. */
  validUntil: string
}
/** By the slug of the mountain. A mountain without a report today is missing. */
export type OpenToday = Record<string, OpenCounts>

/** Reads what is open today at every resort. Undefined means that the service is missing or out of reach. */
export async function readOpenToday(get: Fetch = (...args) => globalThis.fetch(...args)): Promise<OpenToday | undefined> {
  try {
    const response = await get('/api/ops/summary', { signal: AbortSignal.timeout(PATIENCE) })
    return response.ok && isJson(response) ? (await response.json())?.resorts : undefined
  } catch {
    return undefined
  }
}

interface LiveMap {
  ready: Promise<unknown>
  operations(live?: object | null, how?: { saved: boolean }): boolean
}
interface Sources {
  reader?: Reader
  online?: () => boolean
  /** The status that this device kept, for a visit without a connection. */
  recall?: () => Promise<object | null | undefined>
  /** Gets each status that was read. */
  note?: (status: object) => void
}
/** Shows live status on a map when there is any, and keeps it current until the signal aborts. */
export function keepLive(
  map: LiveMap,
  slug: string,
  signal: AbortSignal,
  { reader = read, online = () => !disconnected(), recall, note }: Sources = {},
) {
  let latest: object | null = null
  const refresh = async () => {
    // The map takes seconds to draw, so ask in the meantime.
    const [status] = await Promise.all([online() ? reader(slug, signal) : undefined, map.ready])
    if (signal.aborted) return
    if (status) note?.(status)
    // After a failed request the last status stays until the engine finds it too old.
    if (status !== undefined) latest = status
    else latest ??= (await recall?.()) ?? null
    if (!signal.aborted) map.operations(latest ?? status, { saved: status === undefined })
  }
  // A map that could not load says so itself.
  const update = () => void refresh().catch(() => {})
  update()
  const timer = setInterval(update, 600000)
  signal.addEventListener('abort', () => clearInterval(timer))
  for (const event of ['online', 'offline']) globalThis.addEventListener?.(event, update, { signal })
}
