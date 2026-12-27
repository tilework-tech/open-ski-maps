// Add an Engine v1 pack that was built elsewhere: npm run import:pack -- [--replace] <pack folder>...
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { findEntry, register } from '../pipeline/lib/catalog.mjs'
import { readJson, readPack, writePack } from '../pipeline/lib/files.mjs'
import { validatePack } from '../pipeline/lib/validate.mjs'

const root = process.env.MOUNTAINS ?? fileURLToPath(new URL('../mountains', import.meta.url))
const index = join(root, 'index.json')

/** Some exports spell an outline as a named boundary, with its data in a side file. */
function nameAreas(pack, folder) {
  const areas = new Map((readJson(join(folder, 'piste-areas.json'))?.features ?? []).map((a) => [String(a.id), a]))
  for (const f of pack.trails.features) {
    const area = areas.get(f.id)
    if (!area || !/ ?(Glade|Piste) boundary$/.test(f.name)) continue
    Object.assign(f, { name: area.name ?? '', area: true })
  }
}

function add(input, replace) {
  const folder = resolve(input)
  const pack = readPack(folder)
  const entry = findEntry(JSON.parse(readFileSync(index, 'utf8')), pack.mountain.slug)
  if (!entry) throw new Error(`Add ${pack.mountain.slug} to mountains/index.json first`)
  pack.mountain.slug = entry.slug
  nameAreas(pack, folder)
  const problems = validatePack(pack)
  if (problems.length) throw new Error(`${folder} is not valid:\n- ${problems.join('\n- ')}`)
  const out = join(root, entry.slug, 'pack')
  if (existsSync(out)) {
    if (!replace) throw new Error(`${entry.slug} already has a pack. Use --replace to overwrite it`)
    rmSync(out, { recursive: true })
  }
  writePack(out, pack)
  register(index, entry.slug, pack)
  console.log(`${entry.slug}: ${pack.trails.features.length} runs, ${pack.lifts.features.length} lifts`)
}

const { values, positionals } = parseArgs({ allowPositionals: true, options: { replace: { type: 'boolean' } } })
if (!positionals.length) {
  console.error('Usage: npm run import:pack -- [--replace] <pack folder>...')
  process.exit(1)
}
for (const input of positionals) add(input, values.replace)
