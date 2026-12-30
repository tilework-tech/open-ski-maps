import { expect, test, vi } from 'vitest'

// The runtime brings the AWS SDK, so it is not installed here.
vi.mock('@aws-sdk/client-s3', () => {
  class Command {
    constructor(input) {
      this.input = input
    }
  }
  return { GetObjectCommand: class extends Command {}, PutObjectCommand: class extends Command {} }
})
const { historyStore } = await import('./store.mjs')

/** A bucket with the answers of S3 to a role that may not list it. */
function bucket() {
  const files = new Map()
  let tag = 0
  const refuse = (name, httpStatusCode) => {
    throw Object.assign(new Error(name), { name, $metadata: { httpStatusCode } })
  }
  return {
    files,
    async send({ input: { Key, Body, IfMatch, IfNoneMatch } }) {
      const file = files.get(Key)
      if (Body === undefined)
        return file ? { ETag: file.ETag, Body: { transformToString: async () => file.Body } } : refuse('AccessDenied', 403)
      if (IfNoneMatch ? file : file?.ETag !== IfMatch) refuse('PreconditionFailed', 412)
      files.set(Key, { Body, ETag: `"${++tag}"` })
    },
  }
}

test('a summary that nobody wrote yet is missing, and then the first writer wins', async () => {
  const store = historyStore(bucket(), 'example')
  expect(await store.readSummary()).toBeNull()
  expect(await store.writeSummary({ resorts: { a: {} } })).toBe(true)
  expect(await store.writeSummary({ resorts: { b: {} } })).toBe(false)
  const { summary, version } = await store.readSummary()
  expect(summary).toEqual({ resorts: { a: {} } })
  expect(await store.writeSummary({ resorts: {} }, version)).toBe(true)
  expect(await store.writeSummary({ resorts: {} }, version)).toBe(false)
})

test('the summary and the days stay apart, in the folder that the function may use', async () => {
  const s3 = bucket(),
    store = historyStore(s3, 'example')
  await store.writeSummary({ resorts: {} })
  await store.write('stowe', '2026-12-30', { snapshots: [] })
  expect((await store.read('stowe', '2026-12-30')).day).toEqual({ snapshots: [] })
  expect(await store.read('stowe', '2026-12-29')).toBeNull()
  expect([...s3.files.keys()]).toEqual(['ops-history/summary.json', 'ops-history/stowe/2026-12-30.json'])
})
