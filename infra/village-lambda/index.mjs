// The entry of the function. build.mjs puts it in one file, with maps.json beside it.
import { readFileSync } from 'node:fs'
import { S3Client } from '@aws-sdk/client-s3'
import { createHandler } from './handler.mjs'
import { villageStore } from './store.mjs'

export const handler = createHandler({
  maps: JSON.parse(readFileSync(new URL('./maps.json', import.meta.url), 'utf8')),
  store: villageStore(new S3Client({}), process.env.BUCKET),
})
