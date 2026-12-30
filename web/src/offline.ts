import type { OfflineCopy, OfflineState } from '../../engine/index.js'

/** `web/src/sw.js` reads the maps from caches of this name, one for each mountain. */
const MOUNTAIN = 'openskimaps-mountain-'
/** What a cache holds beside the files of the map. No page has these addresses. */
const OWN = '/offline/',
  RECORD = OWN + 'record.json'
/** A connection that brings nothing for this long, in ms, is lost. */
const STALLED = 30000
/** How long a newer map may take to arrive before the saved one opens, in ms. */
const PATIENCE = 6000
/** Without the page itself, a saved map would not open. It takes a while on a weak signal. */
const SHELL_PATIENCE = 90000

const FULL = 'There is not enough space on this device. Remove another saved map and try again.'
const BROKEN = 'The download did not finish. Try again with a better signal.'
const REFUSED = 'This browser does not let the site keep maps.'
/** What went wrong, by the name of the error. Anything else is the connection. */
const TROUBLES: Record<string, string> = { QuotaExceededError: FULL, SecurityError: REFUSED, NotSupportedError: REFUSED }

/** Whether the device knows that it has no connection. It can also have one that leads nowhere. */
export const disconnected = () => navigator.onLine === false

/** A map on this device. */
export interface Kept {
  slug: string
  /** Its address on the site when it was saved. A changed map gets another one. */
  folder: string
  bytes: number
  savedAt: number
}
/** Something the map showed, and when it was read, in ms. */
export interface Note {
  value: object
  at: number
}
type Kind = 'ops' | 'weather'
interface Parts {
  caches: CacheStorage
  fetch: typeof globalThis.fetch
  /** The files that the engine reads for a mountain. */
  files(mountain: object): Promise<string[]>
  /** Asks the browser to keep the storage when space runs low. */
  persist(): Promise<unknown>
  /** Resolves once the site itself opens without a connection. */
  worker(): Promise<unknown>
  online(): boolean
  /**
   * Runs `work` while no other tab works on the same mountain, or with `onlyIfFree` not at all when
   * one does.
   */
  lock<T>(slug: string, work: () => Promise<T>, onlyIfFree?: boolean): Promise<T | undefined>
  /** The other tabs of this browser, which need to know when a map came or went. */
  tabs: { listen(heard: () => void): void; tell(): void }
}

/** The maps that the visitor keeps on this device. */
export function createKeeper({ caches, fetch, files, persist, worker, online, lock, tabs }: Parts) {
  /** What the caches hold. They belong to all tabs, so only they are the truth. */
  const kept = new Map<string, Kept>(),
    /** The latest report of each kind, so that a save can take along what the map shows. */
    latest = new Map<string, Note>(),
    saves = new Map<string, { done: Promise<boolean>; stop: AbortController; progress: number }>(),
    trouble = new Map<string, string>(),
    listeners = new Set<() => void>(),
    /** Called when a map is saved, replaced or removed, and not while one is on its way. */
    shelf = new Set<() => void>()
  let asked = false
  const tell = () => {
    for (const listener of [...listeners]) listener()
  }
  const changed = () => {
    tell()
    for (const listener of shelf) listener()
  }
  const path = (kind: Kind) => `${OWN}${kind}.json`
  const read = async (slug: string, address: string) =>
    (await caches.match(address, { cacheName: MOUNTAIN + slug }))?.json()
  const record = (slug: string): Promise<Kept | undefined> => read(slug, RECORD)

  async function drop(slug: string, unwanted: (pathname: string) => boolean) {
    const cache = await caches.open(MOUNTAIN + slug)
    for (const { url } of await cache.keys()) if (unwanted(new URL(url).pathname)) await cache.delete(url)
  }
  const stored = async () =>
    (await caches.keys()).filter((name) => name.startsWith(MOUNTAIN)).map((name) => name.slice(MOUNTAIN.length))
  async function reload() {
    const found: Kept[] = []
    for (const slug of await stored()) {
      const entry = await record(slug)
      if (entry) found.push(entry)
    }
    kept.clear()
    for (const entry of found) kept.set(entry.slug, entry)
    changed()
  }
  /** Clears what a closed page left behind: half a map, or the one before an update. */
  async function tidy() {
    for (const slug of await stored())
      await lock(
        slug,
        async () => {
          const entry = await record(slug)
          if (!entry) await caches.delete(MOUNTAIN + slug)
          else await drop(slug, (pathname) => !pathname.startsWith(entry.folder) && !pathname.startsWith(OWN))
        },
        true,
      )
  }
  // Some browsers block storage. There are no saved maps then.
  const ready = tidy()
    .then(reload)
    .catch(() => {})
  tabs.listen(() => void reload().catch(() => {}))

  async function download(address: string, stop: AbortSignal, count: (bytes: number) => void) {
    const stalled = new AbortController()
    let timer = setTimeout(() => stalled.abort(), STALLED)
    try {
      const response = await fetch(address, { signal: AbortSignal.any([stop, stalled.signal]) })
      if (!response.ok) throw new Error(address + ' answered ' + response.status)
      const parts: Uint8Array<ArrayBuffer>[] = [],
        reader = response.body!.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        clearTimeout(timer)
        timer = setTimeout(() => stalled.abort(), STALLED)
        parts.push(value)
        count(value.length)
      }
      const type = response.headers.get('content-type')
      return new Response(new Blob(parts), { headers: type ? { 'content-type': type } : {} })
    } finally {
      clearTimeout(timer)
    }
  }
  /** Brings all files of a map, and the record at the end. Without it the map does not count as saved. */
  async function fill(slug: string, folder: string, stop: AbortSignal, count: (bytes: number) => void) {
    await worker()
    let bytes = 0
    const bring = (name: string) =>
      download(folder + name, stop, (more) => {
        bytes += more
        count(bytes)
      })
    const cache = await caches.open(MOUNTAIN + slug)
    const mountain = await bring('mountain.json'),
      names = await files(await mountain.clone().json())
    await cache.put(folder + 'mountain.json', mountain)
    const jobs = names
      .filter((name) => name !== 'mountain.json')
      .map(async (name) => cache.put(folder + name, await bring(name)))
    // Wait for all of them, so that no late file comes back after a clean-up.
    const failed = (await Promise.allSettled(jobs)).find((job) => job.status === 'rejected')
    if (failed) throw failed.reason
    for (const kind of ['ops', 'weather'] as const) {
      const note = latest.get(slug + kind)
      if (note) await cache.put(path(kind), Response.json(note))
    }
    stop.throwIfAborted()
    await cache.put(RECORD, Response.json({ slug, folder, bytes, savedAt: Date.now() } satisfies Kept))
  }
  /**
   * Saves a map. A map that is saved already gets replaced after the new one is all there. The old files
   * stay until the next visit, because a map that is open may still read them.
   */
  function save(slug: string, folder: string, expected = 0) {
    const running = saves.get(slug)
    if (running) return running.done
    const stop = new AbortController()
    const work = async () => {
      const before = await record(slug)
      if (before?.folder === folder) return true
      try {
        await fill(slug, folder, stop.signal, (bytes) => {
          entry.progress = expected ? Math.min(1, bytes / expected) : 0
          tell()
        })
        // Storage that the browser cleared meanwhile holds no record.
        return (await record(slug))?.folder === folder
      } catch (error) {
        // The map from before is as good as it was, and nobody waits for the new one.
        if (!before && !stop.signal.aborted) trouble.set(slug, TROUBLES[(error as Error)?.name] ?? BROKEN)
        await (before ? drop(slug, (pathname) => pathname.startsWith(folder)) : caches.delete(MOUNTAIN + slug))
        return false
      }
    }
    const done = ready
      .then(() => lock(slug, work))
      .then(async (saved) => {
        await reload()
        if (saved) tabs.tell()
        if (saved && !asked) {
          asked = true
          void persist().catch(() => {})
        }
        return !!saved
      })
      .catch((error) => {
        trouble.set(slug, TROUBLES[(error as Error)?.name] ?? BROKEN)
        return false
      })
      .finally(() => {
        saves.delete(slug)
        tell()
      })
    const entry = { done, stop, progress: 0 }
    saves.set(slug, entry)
    trouble.delete(slug)
    tell()
    return done
  }
  async function remove(slug: string) {
    saves.get(slug)?.stop.abort()
    trouble.delete(slug)
    try {
      await lock(slug, () => caches.delete(MOUNTAIN + slug))
      await reload()
      tabs.tell()
    } catch {
      // Storage that is blocked now. The list still says what is there.
    }
  }

  return {
    ready,
    save,
    remove,
    /** The saved maps, the latest first. */
    all: () => [...kept.values()].sort((a, b) => b.savedAt - a.savedAt),
    get: (slug: string) => kept.get(slug),
    /** Calls back whenever the list of saved maps changes. */
    onChange: (listener: () => void) => void shelf.add(listener),
    /** Something outside changed what `copy` says, such as the connection. */
    refresh: tell,
    /**
     * The folder to open a mountain from, when the site has it in `current`. A saved map that changed on
     * the site is saved again first. On a weak signal that takes too long, and the saved one opens. Null
     * means that only a connection helps.
     */
    async folder(slug: string, current: string, patience = PATIENCE) {
      await ready
      const saved = kept.get(slug)?.folder
      if (saved === current) return current
      if (!online()) return saved ?? null
      if (!saved) return current
      const late = new Promise<boolean>((resolve) => setTimeout(resolve, patience, false))
      return (await Promise.race([save(slug, current), late])) ? current : saved
    },
    /** Remembers a report. Only a saved map keeps it after the visit. */
    async note(slug: string, kind: Kind, value: object) {
      const note = { value, at: Date.now() }
      latest.set(slug + kind, note)
      if (!kept.has(slug)) return
      const write = async () => {
        if (await record(slug)) await (await caches.open(MOUNTAIN + slug)).put(path(kind), Response.json(note))
      }
      // A full device keeps the older report.
      await lock(slug, write).catch(() => {})
    },
    /** The last report about a saved mountain, or null. */
    async recall(slug: string, kind: Kind): Promise<Note | null> {
      await ready
      if (!kept.has(slug)) return null
      return (await read(slug, path(kind)).catch(() => null)) ?? null
    },
    /** One mountain as the map offers it. `size` is about how many bytes it takes. */
    copy(slug: string, folder: string, size: number): OfflineCopy {
      return {
        state(): OfflineState {
          const saved = kept.get(slug)
          return {
            phase: saved ? 'saved' : saves.has(slug) ? 'saving' : 'none',
            progress: saves.get(slug)?.progress ?? 0,
            bytes: saved?.bytes ?? size,
            savedAt: saved?.savedAt ?? null,
            online: online(),
            message: trouble.get(slug) ?? '',
          }
        },
        subscribe: (listener) => {
          listeners.add(listener)
          return () => void listeners.delete(listener)
        },
        save: async () => void (await save(slug, folder, size)),
        remove: () => remove(slug),
      }
    },
  }
}
export type Keeper = ReturnType<typeof createKeeper>

/** The space that the site itself needs, in bytes, with some to spare. */
const ROOM = 5e6,
  PROBE = 'openskimaps-probe'
/** Resolves once the worker that is on its way, if any, has all its files. */
const installed = (coming: ServiceWorker) =>
  new Promise<void>((resolve, reject) => {
    const look = () => {
      if (coming.state === 'redundant') reject(new Error('The site could not be kept'))
      else if (coming.state !== 'installing') resolve()
    }
    coming.addEventListener('statechange', look)
    look()
  })

/**
 * The maps that the visitor keeps. Undefined where that cannot work: in development, in a sandboxed
 * preview, and in browsers without service workers. After `begin` the site opens without a connection.
 */
export function startOffline() {
  if (!import.meta.env.PROD || import.meta.env.MODE === 'artifact') return undefined
  if (!('serviceWorker' in navigator) || !('caches' in globalThis)) return undefined
  const { serviceWorker, storage, locks } = navigator
  const tabs = 'BroadcastChannel' in globalThis ? new BroadcastChannel('openskimaps-maps') : undefined
  const register = () => serviceWorker.register('/sw.js', { updateViaCache: 'none' })
  const keeper = createKeeper({
    caches: globalThis.caches,
    fetch: (...args) => globalThis.fetch(...args),
    files: async (mountain) => (await import('../../engine/index.js')).packFiles(mountain),
    persist: async () => storage?.persist?.(),
    async worker() {
      const kept = async () => {
        const registration = await register()
        try {
          if (registration.installing) await installed(registration.installing)
        } catch (error) {
          // The version from before still opens the maps.
          if (registration.active) return
          // The browser does not say why it failed. On a full device a write of that size fails too.
          const probe = await globalThis.caches.open(PROBE)
          try {
            await probe.put('/', new Response(new Uint8Array(ROOM)))
          } finally {
            await globalThis.caches.delete(PROBE)
          }
          throw error
        }
        await serviceWorker.ready
      }
      const late = new Promise((_, reject) => setTimeout(reject, SHELL_PATIENCE, new Error('The site is not kept yet')))
      await Promise.race([kept(), late])
    },
    online: () => !disconnected(),
    lock: async (slug, work, onlyIfFree = false) =>
      locks
        ? await locks.request(MOUNTAIN + slug, { ifAvailable: onlyIfFree }, async (held) => (held ? work() : undefined))
        : work(),
    tabs: { listen: (heard) => tabs?.addEventListener('message', heard), tell: () => tabs?.postMessage(null) },
  })
  for (const event of ['online', 'offline']) window.addEventListener(event, keeper.refresh)
  /**
   * Keeps the site itself on the device. That takes the engine along, so it waits for the first map. For
   * someone who saves data it waits until they save one.
   */
  function begin() {
    if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return
    void register().catch(() => {})
  }
  // An app on the home screen must open anywhere.
  if (matchMedia('(display-mode: standalone)').matches) window.addEventListener('load', begin, { once: true })
  return { ...keeper, begin }
}
