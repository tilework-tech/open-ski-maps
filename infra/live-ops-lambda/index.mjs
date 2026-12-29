// The entry of the function. build.mjs puts it in one file, with maps.json beside it.
import { readFileSync } from 'node:fs'
import { S3Client } from '@aws-sdk/client-s3'
import registry from '../../pipeline/live/ops/providers.json' with { type: 'json' }
import { sources } from '../../pipeline/live/ops/sources.mjs'
import { createHandler } from './handler.mjs'
import { historyStore } from './store.mjs'

export const handler = createHandler({
  sources,
  providers: registry.providers,
  maps: JSON.parse(readFileSync(new URL('./maps.json', import.meta.url), 'utf8')),
  store: historyStore(new S3Client({}), process.env.BUCKET),
})
