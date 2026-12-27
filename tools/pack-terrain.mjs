import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { inflateSync } from 'node:zlib'
import { encodeGrid } from '../web/src/viewer/grid.js'

// Keep original packs portable. Apply the engine's lossless predictor at build time only.
export function packTerrain(id, storeDir) {
  const slug = id.match(/\/mountains\/([a-z0-9-]+)\/pack\/field\.json$/)?.[1]
  if (!slug) return
  const field = JSON.parse(readFileSync(id, 'utf8'))
  for (const [key, size] of [
    ['h', 1201],
    ['far', 321],
  ]) {
    const bytes = inflateSync(Buffer.from(field[key], 'base64'))
    const grid = new Uint16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2)
    field[key] = Buffer.from(encodeGrid(grid, size)).toString('base64')
  }
  const data = JSON.stringify({ ...field, predicted: true })
  if (!storeDir) return data

  // The static sandbox has a 50 MiB bundle limit. Store immutable, versioned
  // terrain chunks separately so old previews can never load a newer field.
  const prefix = slug + '-' + createHash('sha256').update(data).digest('hex').slice(0, 16) + '-'
  mkdirSync(storeDir, { recursive: true })
  const size = 96000
  for (let i = 0; i * size < data.length; i++) {
    const key = prefix + String(i).padStart(3, '0')
    writeFileSync(
      join(storeDir, key + '.json'),
      JSON.stringify({ chunk: data.slice(i * size, (i + 1) * size) }),
    )
  }
  return JSON.stringify({ prefix, count: Math.ceil(data.length / size) })
}
