// Builds the function into dist-village-lambda, where site.cfn.yaml looks for it:
//   node infra/village-lambda/build.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

const root = new URL('../../', import.meta.url)
const out = new URL('dist-village-lambda/', root)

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

const read = (path) => JSON.parse(readFileSync(new URL(path, root), 'utf8'))
/** Where a map is, where its lifts start, and which places it shows already. */
function outline(slug) {
  const layer = (name) => read(`mountains/${slug}/pack/${name}.json`)
  const { projection, radius_m: radius } = layer('mountain'),
    { lodges, places } = layer('lodges')
  const [lat, lon] = projection.origin,
    [perLat, perLon] = projection.metersPerDegree
  const locate = ([x, z]) => [+(lat - z / perLat).toFixed(5), +(lon + x / perLon).toFixed(5)]
  return {
    center: [lat, lon],
    radius,
    // The path of a lift starts at its bottom.
    lifts: layer('lifts').features.filter((lift) => !lift.retired).map(({ path }) => locate(path[0])),
    known: [...lodges, ...places.filter((place) => place.kind !== 'peak')].map(({ id, name, point }) => [id, name, ...locate(point)]),
  }
}
const catalog = read('mountains/index.json')
writeFileSync(new URL('maps.json', out), JSON.stringify(Object.fromEntries(catalog.map(({ slug }) => [slug, outline(slug)]))))
console.log(`Built the village function for ${catalog.length} mountains in dist-village-lambda`)
