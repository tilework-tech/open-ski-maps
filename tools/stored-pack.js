import { unzlibSync } from 'fflate'

const bytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))

async function read(store, { prefix, count }) {
  const parts = []
  let cursor
  do {
    const page = await store.list('terrain', { prefix, cursor })
    for (const { key, data } of page.items) {
      if (key !== prefix + String(parts.length).padStart(3, '0')) throw new Error('Terrain part missing')
      parts.push(bytes(data.chunk))
    }
    cursor = page.cursor
  } while (cursor)
  if (parts.length !== count) throw new Error('Incomplete terrain')
  const grid = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0))
  let at = 0
  for (const part of parts) {
    grid.set(part, at)
    at += part.length
  }
  return grid
}

/** Join a pack from its bundled part and the grids in the document store. */
export async function storedPack({ layers, inline, stored }, store) {
  const grids = Object.fromEntries(Object.entries(inline).map(([name, text]) => [name, bytes(text)]))
  await Promise.all(
    Object.entries(stored).map(async ([name, part]) => {
      grids[name] = await read(store, part)
    }),
  )
  return { ...JSON.parse(new TextDecoder().decode(unzlibSync(bytes(layers)))), grids }
}
