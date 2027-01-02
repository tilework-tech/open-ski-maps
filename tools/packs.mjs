import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { zlibSync } from 'fflate'
import { packFiles } from '../engine/pack.js'
import { readPack } from '../pipeline/lib/files.mjs'

// Most of a pack is its two finest grids. An artifact bundle is limited to
// 50 MiB, so there they live in the document store and load on demand.
const STORED = ['dem', 'hazards']
// The store refuses requests over 100 kB, and base64 adds a third.
const CHUNK = 72_000
const helper = fileURLToPath(new URL('./stored-pack.js', import.meta.url))
const base64 = (bytes) => Buffer.from(bytes).toString('base64')

/**
 * `virtual:packs` maps every built mountain to a function that returns what
 * mountSkiMap needs: a folder URL, or in an artifact a pack object.
 * `virtual:pack-sizes` maps it to the bytes that its map reads, so that the site
 * can say how large a download is.
 *
 * `mountains` is the data folder. `store` is where an artifact build writes the
 * items for the document store. `only` lists the slugs of a partial build.
 * @param {{ mountains?: string, store?: string, artifact?: boolean, only?: string[] }} [options]
 */
export function packs({ mountains = fileURLToPath(new URL('../mountains', import.meta.url)), store, artifact, only } = {}) {
  if (artifact && !store) throw new Error('Set TERRAIN_STORE to a folder for the document store items')
  const name = 'virtual:packs',
    sizes = 'virtual:pack-sizes'
  const folder = (slug) => join(mountains, slug, 'pack')
  const built = () => readdirSync(mountains).filter((s) => existsSync(join(folder(s), 'mountain.json')))
  const slugs = () => {
    const all = built(),
      missing = only?.filter((s) => !all.includes(s)) ?? []
    if (missing.length) throw new Error('No pack for ' + missing.join(', '))
    return only ?? all
  }
  let config

  function publish(plugin, slug) {
    // With streamed ground in its own folder, which no map downloads as a whole.
    const files = readdirSync(folder(slug), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => relative(folder(slug), join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
      .sort()
      .map((file) => [file, readFileSync(join(folder(slug), file))])
    const hash = createHash('sha256')
    for (const [file, bytes] of files) hash.update(file).update(bytes)
    // Browsers may keep these files for a year, so a change needs a new address.
    const path = `mountains/${slug}/${hash.digest('hex').slice(0, 12)}/`
    for (const [file, source] of files) plugin.emitFile({ type: 'asset', fileName: path + file, source })
    return config.base + path
  }
  const size = (slug) => {
    const mountain = JSON.parse(readFileSync(join(folder(slug), 'mountain.json'), 'utf8'))
    return packFiles(mountain).reduce((sum, file) => sum + statSync(join(folder(slug), file)).size, 0)
  }
  function split(slug, grid, bytes) {
    const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 16),
      prefix = `${slug}-${grid}-${hash}-`,
      count = Math.ceil(bytes.length / CHUNK)
    mkdirSync(store, { recursive: true })
    for (let i = 0; i < count; i++)
      writeFileSync(
        join(store, prefix + String(i).padStart(3, '0') + '.json'),
        JSON.stringify({ chunk: base64(bytes.subarray(i * CHUNK, (i + 1) * CHUNK)) }),
      )
    return { prefix, count }
  }
  function bundled(slug) {
    // Streamed ground needs an address, and an artifact has none.
    const { grids, tiles: _, lodgeModels: _models, ...layers } = readPack(folder(slug)),
      stored = {},
      inline = {}
    for (const [grid, bytes] of Object.entries(grids))
      if (STORED.includes(grid)) stored[grid] = split(slug, grid, bytes)
      else inline[grid] = base64(bytes)
    const data = { layers: base64(zlibSync(Buffer.from(JSON.stringify(layers)), { level: 9 })), inline, stored }
    return `import { storedPack } from ${JSON.stringify(helper)}\nexport default (store) => storedPack(${JSON.stringify(data)}, store)`
  }

  return {
    name: 'packs',
    configResolved(resolved) {
      config = resolved
    },
    resolveId: (id) => (id === sizes || id === name || id.startsWith(name + '/') ? '\0' + id : null),
    load(id) {
      if (id === '\0' + sizes) {
        // An artifact has no network to download with.
        const all = artifact ? [] : slugs().map((slug) => [slug, size(slug)])
        return 'export default ' + JSON.stringify(Object.fromEntries(all))
      }
      if (!id.startsWith('\0' + name)) return
      const slug = id.slice(name.length + 2)
      if (slug) return bundled(slug)
      const entries = slugs().map((s) => {
        const source = store
          ? `(store) => import(${JSON.stringify(name + '/' + s)}).then((m) => m.default(store))`
          : `async () => ${JSON.stringify(config.command === 'build' ? publish(this, s) : `/mountains/${s}/pack/`)}`
        return `${JSON.stringify(s)}: ${source}`
      })
      return `export default {\n${entries.join(',\n')}\n}`
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const [, slug, file] = request.url.match(/^\/mountains\/([a-z0-9-]+)\/pack\/((?:[\w-]+\/)?[\w.-]+)(?:\?|$)/) ?? []
        if (!slug) return next()
        if (!existsSync(join(folder(slug), file))) {
          response.statusCode = 404
          return response.end()
        }
        response.setHeader('Content-Type', file.endsWith('.json') ? 'application/json' : 'application/octet-stream')
        response.end(readFileSync(join(folder(slug), file)))
      })
    },
  }
}
