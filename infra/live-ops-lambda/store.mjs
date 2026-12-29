import { GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3'

/** Keeps history in S3, in one file for each mountain and day. */
export function historyStore(client, bucket) {
  const place = (slug, date) => ({ Bucket: bucket, Key: `ops-history/${slug}/${date}.json` })
  return {
    async read(slug, date) {
      try {
        const file = await client.send(new GetObjectCommand(place(slug, date)))
        return { day: JSON.parse(await file.Body.transformToString()), version: file.ETag }
      } catch (error) {
        // S3 answers 403 for a missing file, because the function may not list the bucket.
        if (error.name === 'NoSuchKey' || error.name === 'AccessDenied') return null
        throw error
      }
    },
    async write(slug, date, day, version) {
      try {
        await client.send(
          new PutObjectCommand({
            ...place(slug, date),
            Body: JSON.stringify(day),
            ContentType: 'application/json',
            ...(version ? { IfMatch: version } : { IfNoneMatch: '*' }),
          }),
        )
        return true
      } catch (error) {
        // The file is newer than the version that was read, is being written, or is gone.
        if ([404, 409, 412].includes(error.$metadata?.httpStatusCode)) return false
        throw error
      }
    },
  }
}
