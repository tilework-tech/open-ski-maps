import { GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3'

/** Keeps the places around each mountain in S3, in one file for each. */
export function villageStore(client, bucket) {
  const fileOf = (slug) => ({ Bucket: bucket, Key: `village-cache/${slug}.json` })
  return {
    async read(slug) {
      try {
        const file = await client.send(new GetObjectCommand(fileOf(slug)))
        return JSON.parse(await file.Body.transformToString())
      } catch (error) {
        // S3 answers 403 for a missing file, because the function may not list the bucket.
        if (error.name === 'NoSuchKey' || error.name === 'AccessDenied') return null
        throw error
      }
    },
    async write(slug, value) {
      await client.send(new PutObjectCommand({ ...fileOf(slug), Body: JSON.stringify(value), ContentType: 'application/json' }))
    },
  }
}
