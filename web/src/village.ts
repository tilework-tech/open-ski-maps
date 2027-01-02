import { disconnected } from './offline'

type Fetch = typeof globalThis.fetch

/** The service tries a busy server again for up to 26 seconds, so this is long enough, in ms. */
const PATIENCE = 30000
const isJson = (response: Response) => /\bjson\b/.test(response.headers.get('content-type') ?? '')

/**
 * Reads the places in town around one mountain from `/api/village/<slug>`. Null means that this host
 * has no such service, and a failure that it is out of reach. `/live/village.json` says whether there
 * is one, because browsers log every request that is refused as an error.
 */
export function villageReader(get: Fetch = (...args) => globalThis.fetch(...args)) {
  return async (slug: string, signal: AbortSignal): Promise<object | null> => {
    if (disconnected()) throw new Error('No connection')
    const limits = { signal: AbortSignal.any([signal, AbortSignal.timeout(PATIENCE)]) }
    const file = await get('/live/village.json', limits)
    if (!file.ok || !isJson(file) || !(await file.json())?.ready) return null
    const response = await get('/api/village/' + slug, limits)
    if (!response.ok || !isJson(response)) throw new Error(response.status + ' from ' + response.url)
    const town = await response.json()
    if (!town || town.unavailable) throw new Error('OpenStreetMap is out of reach')
    return town
  }
}
export const readVillage = villageReader()
