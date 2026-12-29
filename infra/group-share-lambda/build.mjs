// Builds the function into dist-group-lambda, where site.cfn.yaml looks for it:
//   node infra/group-share-lambda/build.mjs
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

const root = new URL('../../', import.meta.url)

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
    outDir: fileURLToPath(new URL('dist-group-lambda/', root)),
    emptyOutDir: true,
    rolldownOptions: { external: /^@aws-sdk\//, output: { entryFileNames: 'index.mjs', codeSplitting: false } },
  },
})
console.log('Built the group function in dist-group-lambda')
