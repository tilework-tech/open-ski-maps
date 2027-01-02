import type { PostHog } from 'posthog-js-lite'
import { disconnected } from './offline'

type Properties = Record<string, string | number | boolean>

interface DebugToggle {
  enable(): boolean
  disable(): boolean
  status(): boolean
}

declare global {
  interface Window {
    openSkiAnalytics: DebugToggle
  }
}

const LIVE_HOSTS = ['openskimaps.com', 'www.openskimaps.com']
const CAMPAIGN_PARAMETERS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content']
const DEBUG_KEY = 'openskimaps.analytics.debug'

/** The page of a person has their name in its address. */
const cleanPath = (path: string) => path.replace(/^\/u\/.*/, '/u')
function cleanPageUrl(value: unknown): string {
  const url = new URL(String(value))
  const query = new URLSearchParams([...url.searchParams].filter(([name]) => CAMPAIGN_PARAMETERS.includes(name)))
  return url.origin + cleanPath(url.pathname) + (query.size ? `?${query}` : '')
}

const originOf = (value: unknown): string => (URL.canParse(String(value)) ? new URL(String(value)).origin : '')

function debugToggle(): DebugToggle {
  let enabled = false
  try {
    enabled = localStorage.getItem(DEBUG_KEY) === 'true'
  } catch {
    // Storage can be blocked. The toggle then lasts for one page view.
  }
  const set = (value: boolean) => {
    enabled = value
    try {
      localStorage.setItem(DEBUG_KEY, String(value))
    } catch {
      // See above.
    }
    return enabled
  }
  return { enable: () => set(true), disable: () => set(false), status: () => enabled }
}

/**
 * Anonymous usage analytics for the official site. Any other host, or a build without a key,
 * never loads the SDK. `window.openSkiAnalytics` only controls console output.
 */
export function startAnalytics({ key, host }: { key?: string; host?: string }) {
  const debug = debugToggle()
  window.openSkiAnalytics = debug

  let live = Boolean(key) && LIVE_HOSTS.includes(location.hostname)
  let client: PostHog | undefined
  let queue: [string, Properties][] = []

  function track(event: string, properties: Properties = {}) {
    if (debug.status()) console.info('[analytics]', event, properties)
    // What happens on the mountain stays there: nothing waits for the connection to come back.
    if (!live || disconnected()) return
    if (client) client.capture(event, properties)
    else queue.push([event, properties])
  }

  async function load() {
    const { PostHog } = await import('posthog-js-lite')
    type Property = Parameters<PostHog['getPersistedProperty']>[0]
    const QUEUE = 'queue' as Property
    let waiting: unknown = null
    /**
     * Sends each event once. The library would keep those that fail, or that are on their way when the
     * page closes, and send them on a later visit.
     */
    class Once extends PostHog {
      protected shouldRetainBatchOnError() {
        return false
      }
      getPersistedProperty<T>(key: Property): T | undefined {
        return key === QUEUE ? (waiting as T) : super.getPersistedProperty<T>(key)
      }
      setPersistedProperty<T>(key: Property, value: T | null) {
        if (key === QUEUE) waiting = value
        else super.setPersistedProperty(key, value)
      }
    }
    client = new Once(key!, {
      host: host || 'https://us.i.posthog.com',
      flushAt: 1,
      fetchRetryCount: 0,
      personProfiles: 'identified_only',
      preloadFeatureFlags: false,
      before_send(event) {
        if (!event?.properties) return event
        const { properties } = event
        properties.$current_url = cleanPageUrl(properties.$current_url)
        if (properties.$pathname) properties.$pathname = cleanPath(String(properties.$pathname))
        properties.$referrer = originOf(properties.$referrer)
        // PostHog fills in the visitor's IP address when an event has none.
        properties.$ip = '0.0.0.0'
        return event
      },
    })
    for (const [event, properties] of queue) client.capture(event, properties)
    queue = []
  }

  // A visit that begins without a connection sends nothing, also later.
  if (disconnected()) live = false
  track('$pageview')
  if (live) {
    // Blocked storage or an ad blocker makes loading fail. The page must not notice.
    const start = () =>
      void load().catch(() => {
        live = false
        queue = []
      })
    if (document.readyState === 'complete') start()
    else window.addEventListener('load', start, { once: true })
  }

  return { track }
}
