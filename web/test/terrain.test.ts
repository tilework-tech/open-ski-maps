import { test, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
import { encodeGrid, decodeGrid } from '../src/viewer/grid.js'

test.each(readdirSync('mountains').filter((name) => !name.includes('.') && name !== 'schema'))(
  '%s preview preserves every elevation sample',
  (slug) => {
    const fields = JSON.parse(readFileSync('mountains/' + slug + '/pack/field.json', 'utf8'))
    for (const [key, size] of [
      ['h', 1201],
      ['far', 321],
    ] as const) {
      const bytes = inflateSync(Buffer.from(fields[key], 'base64'))
      const dem = new Uint16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2)
      const restored = decodeGrid(encodeGrid(dem, size), { size, type: 'uint16' })
      expect(Buffer.from(restored.buffer).equals(bytes)).toBe(true)
    }
  },
  20000,
)
