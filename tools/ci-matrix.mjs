// Chooses the browser jobs of a CI run. Reads the changed files, one per line, and prints
// `matrix=<jobs>` for $GITHUB_OUTPUT. An empty list, as on main, starts every job.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const SHARDS = 10

const site = ['desktop', 'mobile'].map((device) => ({
  name: `site on ${device}`,
  run: `npm run test:e2e -- --project=${device} --grep "leaving while|direct links|table numeric|drop in, carve"`,
}))
const smoke = { name: 'smoke', run: 'npm run test:browser:part -- --smoke' }
const shards = Array.from({ length: SHARDS }, (_, i) => ({
  name: `${i + 1} of ${SHARDS}`,
  run: `ONLY=saskadena-six npm run test:browser:part -- --shard=${i + 1}/${SHARDS}`,
}))

// The browser tests load nothing from these. test/ci.test.mjs follows their imports to look for exceptions.
const unseen = [
  /^docs\//,
  // The site tests, which every run includes.
  /^e2e\//,
  /^(pipeline|web)\/docs\.md$/,
  /^[A-Z]+\.md$/,
  /^infra\/(live-ops|village)-lambda\//,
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
  if (!slug) return unseen.some((path) => path.test(file))
  return !code.includes(`"${slug}"`) && !code.includes(`/${slug}/`)
}

export const matrix = (changed) => [...(changed.length && changed.every(light) ? [smoke] : shards), ...site]

if (process.argv[1] === import.meta.filename)
  console.log(`matrix=${JSON.stringify(matrix(readFileSync(0, 'utf8').split('\n').filter(Boolean)))}`)
