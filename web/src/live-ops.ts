const folder = '/live/ops/'

/**
 * Live lift and trail status for one mountain. Null means that none is published, and undefined
 * that a file was broken or out of reach. Neither is an error, because the map works without it.
 * The index lists the mountains that have a file, so the others cost no failed request.
 */
export async function liveOperations(
  slug: string,
  { signal, fetch = globalThis.fetch }: { signal?: AbortSignal; fetch?: typeof globalThis.fetch } = {},
): Promise<object | null | undefined> {
  const read = async (name: string) => {
    const response = await fetch(folder + name + '.json', { signal })
    if (response.status === 404) return null
    if (!response.ok) throw new Error(response.status + ' from ' + response.url)
    return response.json()
  }
  try {
    const index = await read('index')
    return Object.hasOwn(index?.mountains ?? {}, slug) ? await read(slug) : null
  } catch {
    return undefined
  }
}

/** Shows live status on a map when there is any, and keeps it current until the signal aborts. */
export function keepLive(
  map: { operations(live: object | null): boolean },
  slug: string,
  signal: AbortSignal,
  fetch?: typeof globalThis.fetch,
) {
  let latest: object | null = null
  const refresh = async () => {
    const status = await liveOperations(slug, { signal, fetch })
    // After a failed request the last status stays until the engine finds it too old.
    if (status !== undefined) latest = status
    if (!signal.aborted) map.operations(latest)
  }
  void refresh()
  const timer = setInterval(refresh, 600000)
  signal.addEventListener('abort', () => clearInterval(timer))
}
