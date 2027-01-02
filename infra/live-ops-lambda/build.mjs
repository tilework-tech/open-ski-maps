// Builds the function into dist-lambda, where site.cfn.yaml looks for it:
//   node infra/live-ops-lambda/build.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { patches } from '../../engine/acreage.js'
import { isLit } from '../../engine/hours.js'
import { sources } from '../../pipeline/live/ops/sources.mjs'

const root = new URL('../../', import.meta.url)
const out = new URL('dist-lambda/', root)

await build({
  root: fileURLToPath(root),
  configFile: false,
  publicDir: false,
  logLevel: 'warn',
  // The runtime brings the AWS SDK. Everything else goes into the file.
  ssr: { noExternal: true },
  build: {
    ssr: fileURLToPath(new URL('index.mjs', import.meta.url)),
    target: 'node24',
    outDir: fileURLToPath(out),
    emptyOutDir: true,
    rolldownOptions: { external: /^@aws-sdk\//, output: { entryFileNames: 'index.mjs', codeSplitting: false } },
  },
})

/** What the function needs from a map: the names that a report can give, and the ground without its shapes. */
const layer = (slug, name) => JSON.parse(readFileSync(new URL(`mountains/${slug}/pack/${name}.json`, root), 'utf8'))
const features = (slug, name) => layer(slug, name).features.map(({ id, name, archetype, park, retired, outOfService }) => ({ id, name, archetype, park, retired: retired && true, outOfService: outOfService && true }))
const maps = Object.fromEntries(
  sources.map(({ slug }) => {
    const mountain = layer(slug, 'mountain')
    const trails = layer(slug, 'trails').features
    const ground = patches({ trails, radius: mountain.radius_m })
    return [slug, { timeZone: mountain.timezone, lit: isLit(mountain, trails), lifts: features(slug, 'lifts'), trails: features(slug, 'trails'), ground }]
  }),
)
writeFileSync(new URL('maps.json', out), JSON.stringify(maps))
console.log(`Built the function for ${sources.length} mountains in dist-lambda`)
