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
const { villageStore } = await import('./store.mjs')

/** A bucket with the answers of S3 to a role that may not list it. */
function bucket() {
  const files = new Map()
  return {
    files,
    async send({ input: { Key, Body } }) {
      if (Body !== undefined) return void files.set(Key, Body)
      if (!files.has(Key)) throw Object.assign(new Error('AccessDenied'), { name: 'AccessDenied' })
      return { Body: { transformToString: async () => files.get(Key) } }
    },
  }
}

test('each mountain has one file, in the folder that the function may use', async () => {
  const s3 = bucket(),
    store = villageStore(s3, 'example')
  expect(await store.read('hill')).toBeNull()
  await store.write('hill', { places: [] })
  await store.write('hill', { places: [1] })
  expect(await store.read('hill')).toEqual({ places: [1] })
  expect([...s3.files.keys()]).toEqual(['village-cache/hill.json'])
})

test('a bucket that is broken is not the same as a missing file', async () => {
  const store = villageStore({ send: async () => Promise.reject(Object.assign(new Error('slow down'), { name: 'SlowDown' })) }, 'example')
  await expect(store.read('hill')).rejects.toThrow('slow down')
})
