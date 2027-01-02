import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Window } from 'happy-dom'
import { build, loadConfigFromFile } from 'vite'
import { afterAll, beforeAll, expect, test } from 'vitest'

const root = fileURLToPath(new URL('..', import.meta.url))
const catalog = JSON.parse(readFileSync(join(root, 'mountains/index.json'), 'utf8'))
const { providers } = JSON.parse(readFileSync(join(root, 'pipeline/live/ops/providers.json'), 'utf8'))
const site = 'https://openskimaps.com'
let dist

// The site's own build and catalog, without the map data.
beforeAll(async () => {
  dist = mkdtempSync(join(tmpdir(), 'pages-'))
  const { config } = await loadConfigFromFile({ command: 'build', mode: 'production' }, join(root, 'vite.config.ts'))
  const packs = {
    name: 'packs',
    resolveId: (id) => (id.startsWith('virtual:pack') ? '\0' + id : null),
    load: (id) => (id.startsWith('\0virtual:pack') ? 'export default {}' : null),
  }
  await build({
    ...config,
    root: join(root, 'web'),
    configFile: false,
    logLevel: 'error',
    plugins: config.plugins.map((plugin) => (plugin.name === 'packs' ? packs : plugin)),
    build: { ...config.build, outDir: dist, emptyOutDir: true },
  })
}, 120000)
afterAll(() => rmSync(dist, { recursive: true, force: true }))

// One window for all pages, because opening one for each mountain takes seconds.
const window = new Window()
/** What a crawler that runs no scripts reads. */
function head(path) {
  const html = readFileSync(join(dist, path, 'index.html'), 'utf8')
  expect(html).not.toMatch(/%[A-Z]+%/)
  const document = new window.DOMParser().parseFromString(html, 'text/html')
  const all = (selector, name) => [...document.querySelectorAll(selector)].map((e) => e.getAttribute(name))
  const one = (selector, name) => {
    const found = all(selector, name)
    expect(found, `${selector} in ${path}`).toHaveLength(1)
    return found[0]
  }
  return {
    title: document.title,
    canonical: one('link[rel=canonical]', 'href'),
    description: one('meta[name=description]', 'content'),
    card: one('meta[name="twitter:card"]', 'content'),
    image: one('meta[property="og:image"]', 'content'),
    ...Object.fromEntries(['title', 'description', 'url', 'type'].map((k) => [`og:${k}`, one(`meta[property="og:${k}"]`, 'content')])),
    scripts: all('script[src]', 'src'),
  }
}

test('a mountain page introduces its own mountain to search engines and link previews', () => {
  const page = head('m/stowe')
  expect(page).toMatchObject({
    title: 'Stowe 3D Ski Map — Open Ski Maps',
    'og:title': 'Stowe 3D Ski Map — Open Ski Maps',
    canonical: site + '/m/stowe',
    'og:url': site + '/m/stowe',
    'og:type': 'website',
    card: 'summary_large_image',
    image: site + '/og.jpg',
  })
  expect(page.description).toBe(page['og:description'])
  expect(page.description).toMatch(/Vermont.* ft .*trails.*lifts.*backcountry.*live resort status/i)
})

test('a page promises only what its map has', () => {
  const wired = Object.values(providers).flatMap((p) => (p.status === 'wired' ? p.mountains : []))
  const quiet = catalog.filter((m) => !m.backcountry && !wired.includes(m.slug))
  expect(quiet.length).toBeGreaterThan(0)
  for (const m of quiet) expect(head('m/' + m.slug).description).not.toMatch(/\blive\b|backcountry/i)
  const single = catalog.find((m) => m.lifts === 1 && m.trails > 1)
  expect(head('m/' + single.slug).description).toMatch(/ trails, 1 lift\b(?!s)/)
})

test('every mountain has a page of its own that starts the app from any address', () => {
  const read = catalog.map((m) => [m, head('m/' + m.slug)])
  for (const [m, page] of read) {
    expect(page.canonical).toBe(`${site}/m/${m.slug}`)
    expect(page.title).toContain(m.name)
    for (const key of ['description', 'og:description']) expect(page[key]).toContain(m.name)
    expect(page.description.length, page.description).toBeLessThan(200)
    expect(page.scripts.length).toBeGreaterThan(0)
    for (const src of page.scripts) expect(src).toMatch(/^\//)
  }
  expect(new Set(read.map(([, page]) => page.description)).size).toBe(catalog.length)
})

test('an older address names the current one as the original', () => {
  for (const m of catalog)
    for (const alias of m.aliases ?? []) expect(head('m/' + alias).canonical).toBe(`${site}/m/${m.slug}`)
})

test('the homepage keeps its own introduction', () => {
  const introduction = 'AllTrails for skiing — open-source 3D terrain, backcountry routes, and weather snapshots.'
  expect(head('')).toMatchObject({
    canonical: site + '/',
    'og:url': site + '/',
    'og:title': 'Open Ski Maps',
    description: introduction,
    'og:description': introduction,
  })
})

test('robots.txt leads to a sitemap of the homepage and every mountain, each once', () => {
  const robots = readFileSync(join(dist, 'robots.txt'), 'utf8')
  expect(robots).toMatch(/^Sitemap: https:\/\/openskimaps\.com\/sitemap\.xml$/m)
  const listed = [...readFileSync(join(dist, 'sitemap.xml'), 'utf8').matchAll(/<loc>([^<]*)<\/loc>/g)].map(([, url]) => url)
  expect([...listed].sort()).toEqual([site + '/', ...catalog.map((m) => `${site}/m/${m.slug}`)].sort())
  // Nothing but these and the older addresses has a page.
  expect(readdirSync(join(dist, 'm')).length).toBe(catalog.length + catalog.flatMap((m) => m.aliases ?? []).length)
})
