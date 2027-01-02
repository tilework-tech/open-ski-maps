// Opens the site without a connection. tools/offline.mjs puts the build in here:
// its version, the page, and the files that the page and a map need.
const { version, html, files } = __BUILD__

const SHELL = 'openskimaps-shell-'
const MOUNTAIN = 'openskimaps-mountain-'
/** How long a weak signal may take to answer before the kept page opens, in ms. */
const PATIENCE = 3500

/** The addresses that the router of the app answers. */
const PAGE = /^\/(index\.html|(explore|feed|account|u\/[a-z0-9_]+|m\/[a-z0-9-]+)\/?)?$/

const kept = (request, cacheName) => caches.match(request, { cacheName, ignoreVary: true })
/** The page comes with the worker, so it always fits the files that were kept with it. */
const page = () => new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL + version)
      await Promise.all(
        files.map(async (file) => {
          // A hash in the name makes a copy in the browser's own cache as good as the server's.
          const response = await fetch(new Request(file, { cache: file.startsWith('/assets/') ? 'default' : 'reload' }))
          if (!response.ok) throw new Error(file + ' answered ' + response.status)
          await cache.put(file, response)
        }),
      ).catch(async (error) => {
        await caches.delete(SHELL + version)
        throw error
      })
      await self.skipWaiting()
    })(),
  )
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const old = (await caches.keys()).filter((name) => name.startsWith(SHELL) && name !== SHELL + version)
      await Promise.all(old.map((name) => caches.delete(name)))
      await self.clients.claim()
    })(),
  )
})

/**
 * Brings the files that a newer version adds. The browser keeps them in its own cache, where the new page
 * and the worker behind it find them.
 */
async function ahead() {
  const newest = await (await fetch('/shell.json', { cache: 'no-cache' })).json()
  await Promise.all(
    newest
      .filter((file) => !files.includes(file))
      .map(async (file) => {
        const response = await fetch(file)
        if (!response.ok) throw new Error(file + ' answered ' + response.status)
        await response.blob()
      }),
  )
}
/** The page of the server, all of it. */
async function current(request, slug) {
  // The browser's own cache may still hold the page from before a deploy.
  const response = await fetch(request, { cache: 'no-cache' })
  if (response.status >= 500) return null
  // A new page without its scripts stays blank. Whoever saved this mountain needs it to open.
  if (slug && (await caches.has(MOUNTAIN + slug))) await ahead()
  // A redirect has no body to wait for, and must be passed on as it is.
  if (!response.body) return response
  const { status, statusText, headers } = response
  return new Response(await response.blob(), { status, statusText, headers })
}
/** The page of the server, so that a deploy shows at once, or the kept one when that takes too long. */
async function visit(request, slug) {
  let late
  const patience = new Promise((resolve) => (late = setTimeout(resolve, PATIENCE)))
  const response = await Promise.race([current(request, slug).catch(() => null), patience])
  clearTimeout(late)
  return response ?? page()
}
self.addEventListener('fetch', (event) => {
  const { request } = event,
    { origin, pathname } = new URL(request.url)
  if (request.method !== 'GET' || origin !== self.location.origin) return
  if (request.mode === 'navigate') {
    if (PAGE.test(pathname)) event.respondWith(visit(request, pathname.match(/^\/m\/([a-z0-9-]+)/)?.[1]))
    return
  }
  const slug = pathname.match(/^\/mountains\/([a-z0-9-]+)\//)?.[1]
  if (slug || files.includes(pathname))
    event.respondWith(kept(request, slug ? MOUNTAIN + slug : SHELL + version).then((found) => found ?? fetch(request)))
})
