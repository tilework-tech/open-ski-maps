// Chooses the browser jobs of a CI run. Reads the changed files, one per line, and prints
// `matrix=<jobs>` for $GITHUB_OUTPUT. An empty list, as on main, starts every job.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const SHARDS = 6

// The browser tests load nothing from these. test/ci.test.mjs follows their imports to check that.
const unseen = [
  /^docs\//,
  /^(pipeline|web)\/docs\.md$/,
  /^[A-Z]+\.md$/,
  /^infra\/live-ops-lambda\//,
  /^pipeline\/live\/ops\//,
  /^pipeline\/top-250-na\.json$/,
  /^test\/[a-z0-9-]+\.test\.mjs$/,
  /^test\/common-words\.txt$/,
  /^web\/test\//,
]

const suites = join(import.meta.dirname, '../test/browser')
const code = readdirSync(suites)
  .filter((file) => /\.(mjs|html)$/.test(file))
  .map((file) => readFileSync(join(suites, file), 'utf8'))
  .join('\n')

/** A map that no browser test names can only break the build and the catalog, which the smoke tests open. */
const light = (file) => {
  const [, slug] = file.match(/^mountains\/([^/]+)/) ?? []
  return slug ? !new RegExp(`["'/]${slug}["'/]`).test(code) : unseen.some((path) => path.test(file))
}

export function matrix(changed) {
  if (changed.length && changed.every(light))
    return [
      { name: 'smoke', args: '--smoke' },
      { name: 'site', e2e: true },
    ]
  return Array.from({ length: SHARDS }, (_, i) => ({
    name: `${i + 1}/${SHARDS}`,
    args: `--shard=${i + 1}/${SHARDS}`,
    e2e: i === SHARDS - 1,
  }))
}

if (process.argv[1] === import.meta.filename)
  console.log(`matrix=${JSON.stringify(matrix(readFileSync(0, 'utf8').split('\n').filter(Boolean)))}`)
