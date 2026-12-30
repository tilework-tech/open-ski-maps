import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { OPTED_OUT } from '../pipeline/live/ops/opt-out.mjs'
import { SITE, mountainTitle } from '../web/src/meta.ts'

const root = fileURLToPath(new URL('..', import.meta.url))
const readJson = (file) => JSON.parse(readFileSync(join(root, file), 'utf8'))
const escape = (text) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const count = (n, thing) => `${n.toLocaleString('en-US')} ${thing}${n === 1 ? '' : 's'}`

/** What a search result says about one mountain. It names only what the map has. */
function describe(mountain, regions, live) {
  const { elevation } = readJson(`mountains/${mountain.slug}/pack/mountain.json`)
  // The map shows this height, which can differ from the one in the catalog.
  const drop = Math.round((elevation.summit_m - elevation.base_m) * 3.28084)
  const facts = [
    `${drop.toLocaleString('en-US')} ft vertical`,
    count(mountain.trails, 'trail'),
    count(mountain.lifts, 'lift'),
    ...(mountain.backcountry ? ['backcountry terrain'] : []),
    ...(live.has(mountain.slug) ? ['live resort status'] : []),
  ]
  return `Interactive 3D ski map of ${mountain.name}, ${regions[mountain.region]}: ${facts.join(', ')}.`
}

/** The page with another head. A tag that is missing stops the build. */
function introduce(html, { title, description, url }) {
  const put = (pattern, text) => {
    if (!pattern.test(html)) throw new Error('web/index.html has no ' + pattern.source)
    html = html.replace(pattern, (_, before, after) => before + escape(text) + after)
  }
  const meta = (attribute, name, text) =>
    put(new RegExp(`(<meta\\s+${attribute}="${name}"\\s+content=")[^"]*(")`), text)
  put(/(<title>)[^<]*(<\/title>)/, title)
  put(/(<link rel="canonical" href=")[^"]*(")/, url)
  meta('name', 'description', description)
  meta('property', 'og:title', title)
  meta('property', 'og:description', description)
  meta('property', 'og:url', url)
  return html
}

/**
 * Writes `m/<slug>/index.html` for every mountain, and for its older addresses, and
 * `sitemap.xml`. Search engines and link previews read a page without running it, so
 * each mountain needs its own title, description and canonical address in the file.
 */
export function pages() {
  return {
    name: 'pages',
    apply: 'build',
    enforce: 'post',
    generateBundle: {
      // The finished homepage, with the addresses of its scripts and styles.
      order: 'post',
      handler(_, bundle) {
        const home = bundle['index.html'].source.toString(),
          catalog = readJson('mountains/index.json'),
          regions = readJson('mountains/regions.json'),
          { providers } = readJson('pipeline/live/ops/providers.json'),
          live = new Set(
            Object.values(providers)
              .flatMap((p) => (p.status === 'wired' ? p.mountains : []))
              .filter((slug) => !OPTED_OUT.has(slug)),
          )
        const urls = [SITE + '/']
        for (const mountain of catalog) {
          if (mountain.status !== 'live') continue
          const url = `${SITE}/m/${mountain.slug}`
          const source = introduce(home, {
            title: mountainTitle(mountain.name),
            description: describe(mountain, regions, live),
            url,
          })
          urls.push(url)
          for (const slug of [mountain.slug, ...(mountain.aliases ?? [])])
            this.emitFile({ type: 'asset', fileName: `m/${slug}/index.html`, source })
        }
        this.emitFile({
          type: 'asset',
          fileName: 'sitemap.xml',
          source: `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((url) => `  <url><loc>${url}</loc></url>`).join('\n')}
</urlset>
`,
        })
      },
    },
  }
}
