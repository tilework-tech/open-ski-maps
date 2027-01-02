// Regenerate only the lodge layer and its optional GLB, without a fresh terrain survey.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { contains } from '../../engine/geometry.js'
import { readJson, writeLodges } from '../../pipeline/lib/files.mjs'

const root = fileURLToPath(new URL('../../mountains/', import.meta.url))
const work = mkdtempSync(join(tmpdir(), 'lodges-'))
try {
  for (const slug of ['killington', 'snowbird']) {
    const home = join(root, slug), pack = join(home, 'pack')
    const { lodgeModels } = readJson(join(home, 'config.json'))
    const layer = readJson(join(pack, 'lodges.json'))
    for (const b of layer.buildings) delete b.model
    for (const id of lodgeModels) {
      const { name, point } = layer.lodges.find(l => l.id === id)
      // Older exports lack way IDs. One marker lies outside a concave footprint.
      let matches = layer.buildings.filter(b => b.name === name)
      if (!matches.length) matches = layer.buildings.filter(b => contains(point, b.path))
      if (matches.length !== 1 || matches[0].model) throw Error('Ambiguous footprint for ' + name)
      matches[0].model = id
    }
    const input = join(work, 'lodges.json'), output = join(work, 'lodges.glb')
    writeFileSync(input, JSON.stringify(layer))
    execFileSync(process.env.BLENDER || 'blender', ['-b', '--factory-startup', '-t', '2', '--python-exit-code', '1',
      '-P', fileURLToPath(new URL('build.py', import.meta.url)), '--', input, output], { stdio: 'inherit' })
    writeLodges(pack, layer, readFileSync(output))
  }
} finally {
  rmSync(work, { recursive: true, force: true })
}
