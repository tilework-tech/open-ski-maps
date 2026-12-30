import { GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3'

/**
 * Keeps history in S3, in one file for each mountain and day, and the summary of all mountains beside
 * them. Each file comes with its version, and a write gives false when the file has changed since.
 */
export function historyStore(client, bucket) {
  const dayOf = (slug, date) => `ops-history/${slug}/${date}.json`
  const SUMMARY = 'ops-history/summary.json'

  async function read(Key) {
    try {
      const file = await client.send(new GetObjectCommand({ Bucket: bucket, Key }))
      return { value: JSON.parse(await file.Body.transformToString()), version: file.ETag }
    } catch (error) {
      // S3 answers 403 for a missing file, because the function may not list the bucket.
      if (error.name === 'NoSuchKey' || error.name === 'AccessDenied') return null
      throw error
    }
  }
  async function write(Key, value, version) {
    try {
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key,
          Body: JSON.stringify(value),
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
  }
  return {
    async read(slug, date) {
      const file = await read(dayOf(slug, date))
      return file && { day: file.value, version: file.version }
    },
    write: (slug, date, day, version) => write(dayOf(slug, date), day, version),
    async readSummary() {
      const file = await read(SUMMARY)
      return file && { summary: file.value, version: file.version }
    },
    writeSummary: (summary, version) => write(SUMMARY, summary, version),
  }
}
