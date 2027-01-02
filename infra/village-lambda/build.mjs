// Builds the function into dist-village-lambda, where site.cfn.yaml looks for it:
//   node infra/village-lambda/build.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { outline } from './outline.mjs'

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
const packOf = (slug) => Object.fromEntries(['mountain', 'lodges', 'lifts'].map((name) => [name, read(`mountains/${slug}/pack/${name}.json`)]))
const catalog = read('mountains/index.json')
writeFileSync(new URL('maps.json', out), JSON.stringify(Object.fromEntries(catalog.map(({ slug }) => [slug, outline(packOf(slug))]))))
console.log(`Built the village function for ${catalog.length} mountains in dist-village-lambda`)
