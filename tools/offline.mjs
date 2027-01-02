import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const source = new URL('../web/src/sw.js', import.meta.url)
/** Files of the public folder that the installed app needs. */
const PUBLIC = ['favicon.svg', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png']

/** The worker script of one build. */
export const worker = (build) =>
  // A replacement string would read the $ in a script as a command.
  readFileSync(source, 'utf8').replace('__BUILD__', () => JSON.stringify(build))

/** Whether a map or the explorer can use a file of the build without a connection. */
function useful({ type, fileName, moduleIds = [], names = [], originalFileNames = [] }) {
  if (!fileName.startsWith('assets/') || fileName.endsWith('.map')) return false
  // Only maps with an optional GLB need its decoder. A saved map keeps its shells.
  if (type === 'chunk' && moduleIds.some((id) => id.endsWith('/engine/lodge-models.js'))) return false
  // Analytics, accounts and the relief of Mapterhorn need a connection anyway.
  if (type === 'chunk') return !moduleIds.some((id) => /\/(posthog-js-lite|@firebase|engine\/minigame)\//.test(id))
  if (/\.worker-[\w-]+\.js$/.test(fileName)) return false
  // The coarse relief of the whole world. `OFFLINE` in web/src/tiles.ts names the same levels.
  const tile = [...originalFileNames, ...names].join().match(/\b(\d)-\d+-\d+\.webp/)
  return !tile || Number(tile[1]) <= 2
}

/**
 * Writes `sw.js`, which opens the site without a connection, and links the manifest, which makes the
 * site an app on phones. Every build has a version made from its content. A sandboxed preview has no
 * use for either.
 * @param {{ enabled?: boolean }} [options]
 */
export function offline({ enabled = true } = {}) {
  let config
  return {
    name: 'offline',
    apply: 'build',
    enforce: 'post',
    configResolved(resolved) {
      config = resolved
    },
    transformIndexHtml: () =>
      enabled
        ? [
            { tag: 'link', attrs: { rel: 'manifest', href: '/manifest.webmanifest' }, injectTo: 'head' },
            { tag: 'link', attrs: { rel: 'apple-touch-icon', href: '/icons/apple-touch-icon.png' }, injectTo: 'head' },
          ]
        : [],
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const html = bundle['index.html']
        if (!enabled || !html) return
        const own = PUBLIC.filter((file) => existsSync(join(config.publicDir, file)))
        const files = [
          ...Object.values(bundle)
            .filter(useful)
            .map((file) => file.fileName),
          ...own,
        ]
          .sort()
          .map((file) => '/' + file)
        const hash = createHash('sha256').update(html.source).update(files.join()).update(readFileSync(source))
        // The names of built files change with their content. Those of the public folder do not.
        for (const file of own) hash.update(readFileSync(join(config.publicDir, file)))
        // A worker of an older version reads here what this one adds.
        this.emitFile({ type: 'asset', fileName: 'shell.json', source: JSON.stringify(files) })
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: worker({ version: hash.digest('hex').slice(0, 12), html: String(html.source), files }),
        })
      },
    },
  }
}
