// Answers GET /api/village/<slug> with the places in town around one mountain. It asks OpenStreetMap
// when somebody wants to see them, at most once in two weeks, and keeps the answer. The responses are
// described in docs/village-places.md.
import { villagePlaces, villageQuery } from './places.mjs'

/**
 * The operator allows any project to use this server. overpass-api.de asks apps like this one to stay
 * away, so never add it here.
 */
const SERVER = 'https://overpass.private.coffee/api/interpreter'
const AGENT = 'open-ski-maps-village/1.0 (+https://openskimaps.com; https://github.com/tilework-tech/open-ski-maps)'

const KEEP_MS = 14 * 24 * 60 * 60 * 1000
/** A visitor waits for all tries together, and CloudFront gives up after 30 seconds. */
export const BUDGET_MS = 9000
/** One of the servers behind that address can be busy, and says so at once. */
const TRIES = 4
const BUSY = [502, 503, 504]

const FRESH = 'public, max-age=86400, stale-while-revalidate=604800'
const NO_MAP = 'public, max-age=3600'
/** So long nobody asks again after a failure. */
const FAILED = 'public, max-age=600'

const reply = (statusCode, body, cache) => ({
  statusCode,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache },
  body: JSON.stringify(body),
})

/** `maps` is what build.mjs writes. `store` keeps one file for each mountain: `read` gives it or null. */
export function createHandler({
  maps,
  store,
  fetch = globalThis.fetch,
  now = () => new Date(),
  log = console.error,
  budget = BUDGET_MS,
  pause = 600,
}) {
  async function ask(query) {
    const signal = AbortSignal.timeout(budget)
    for (let turn = 1; ; turn++) {
      const response = await fetch(SERVER, {
        method: 'POST',
        headers: { 'user-agent': AGENT },
        body: new URLSearchParams({ data: query }),
        signal,
      })
      if (response.ok) {
        const answer = await response.json()
        // Overpass reports a timeout inside a normal answer, which then lacks places.
        if (answer.remark || !Array.isArray(answer.elements)) throw new Error('Overpass: ' + (answer.remark ?? 'no elements'))
        return answer.elements
      }
      if (!BUSY.includes(response.status) || turn === TRIES) throw new Error(`Overpass answered ${response.status}`)
      await new Promise((done) => setTimeout(done, pause * turn))
      signal.throwIfAborted()
    }
  }

  async function saved(slug) {
    try {
      return await store.read(slug)
    } catch (error) {
      log(`${slug}: the kept places could not be read: ${error.message}`)
      return null
    }
  }

  return async function handler(event) {
    const { method } = event.requestContext.http
    if (method !== 'GET' && method !== 'HEAD') return reply(405, { error: 'Only GET is allowed' }, NO_MAP)
    const [, slug] = event.rawPath.match(/^\/api\/village\/([a-z0-9-]{1,80})$/) ?? []
    if (!slug) return reply(400, { error: 'The address names no mountain' }, NO_MAP)
    if (!Object.hasOwn(maps, slug)) return reply(200, null, NO_MAP)

    const time = now(),
      kept = await saved(slug)
    if (kept && time - Date.parse(kept.fetchedAt) < KEEP_MS) return reply(200, kept, FRESH)
    let elements
    try {
      elements = await ask(villageQuery(maps[slug], Math.floor(BUDGET_MS / 1000) - 1))
    } catch (error) {
      log(`${slug}: ${error.message}`)
      // An error status would fill the console of the page, which shows a message anyway.
      return reply(200, kept ?? { slug, unavailable: true }, FAILED)
    }
    const file = {
      slug,
      fetchedAt: time.toISOString(),
      license: 'ODbL-1.0',
      attribution: '© OpenStreetMap contributors',
      attributionUrl: 'https://www.openstreetmap.org/copyright',
      places: villagePlaces(elements, maps[slug]),
    }
    await store.write(slug, file).catch((error) => log(`${slug}: the places could not be kept: ${error.message}`))
    return reply(200, file, FRESH)
  }
}
