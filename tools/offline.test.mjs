import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build } from 'vite'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { tilesFor } from '../web/src/tiles.ts'
import { offline } from './offline.mjs'

// A small site through a real build.
let root
const write = (name, body) => {
  mkdirSync(join(root, name, '..'), { recursive: true })
  writeFileSync(join(root, name), body)
}
beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'offline-'))
  write('index.html', '<!doctype html><html><head><script type="module" src="/main.js"></script></head><body></body></html>')
  write('main.js', 'import { relief } from "./relief.js"; console.log(relief); import("./viewer.js"); import("./engine/minigame/ride.js"); import("./tracker.js"); import("./accounts.js"); import("./engine/lodge-models.js"); new Worker(new URL("./relief.worker.js", import.meta.url), { type: "module" })')
  write('viewer.js', 'export const viewer = "the viewer"; console.log(viewer)')
  write('engine/minigame/ride.js', 'console.log("downhill")')
  write('engine/lodge-models.js', 'console.log("optional models")')
  write('tracker.js', 'import { send } from "posthog-js-lite"; send()')
  write('node_modules/posthog-js-lite/index.js', 'export const send = () => console.log("tracker")')
  write('node_modules/posthog-js-lite/package.json', '{"name":"posthog-js-lite","type":"module","main":"index.js"}')
  write('accounts.js', 'import { signIn } from "@firebase/auth"; signIn()')
  write('node_modules/@firebase/auth/index.js', 'export const signIn = () => console.log("accounts")')
  write('node_modules/@firebase/auth/package.json', '{"name":"@firebase/auth","type":"module","main":"index.js"}')
  for (const level of [2, 3]) write(`basemap/${level}-0-1.webp`, 'x'.repeat(5000 + level))
  write('relief.js', 'export const relief = import.meta.glob("./basemap/*.webp", { eager: true, query: "?url", import: "default" })')
  write('relief.worker.js', 'postMessage("relief")')
})
afterAll(() => rmSync(root, { recursive: true, force: true }))

async function site(options) {
  const { output } = await build({
    root,
    configFile: false,
    logLevel: 'error',
    plugins: [offline(options)],
    build: { write: false, minify: false },
  })
  return Object.fromEntries(output.map((f) => [f.fileName, String(f.code ?? f.source)]))
}
/** The addresses of the build that the worker names. */
const named = (files) => Object.keys(files).filter((name) => files['sw.js'].includes('/' + name))

test('the worker keeps the page and the scripts that a map needs, and no others', async () => {
  const files = await site()
  const kept = named(files)
  expect(Object.keys(files).some((name) => /ride-/.test(name))).toBe(true)
  expect(kept.some((name) => /ride-/.test(name))).toBe(false)
  expect(kept.some((name) => /viewer/.test(name))).toBe(true)
  expect(kept.some((name) => /index-.*\.js/.test(name))).toBe(true)
  expect(Object.keys(files).some((name) => /lodge-models/.test(name))).toBe(true)
  expect(kept.some((name) => /lodge-models/.test(name))).toBe(false)
  // Analytics, accounts and the relief service need a signal anyway.
  expect(Object.keys(files).some((name) => /accounts/.test(name))).toBe(true)
  expect(kept.some((name) => /tracker|accounts|worker/.test(name))).toBe(false)
  expect(files['index.html']).toContain('rel="manifest"')
})
test('the explorer without a connection asks for the relief that is kept, and no finer one', async () => {
  const kept = named(await site()).filter((name) => name.endsWith('.webp'))
  expect(kept).toHaveLength(1)
  const finest = Number(kept[0].match(/(\d)-0-1/)[1])
  // A view so close that it would like much finer tiles.
  const view = { x: 75, y: 95, scale: 900, width: 1400, height: 900, ratio: 2 }
  const wanted = tilesFor(view, { live: true, offline: true })
  expect(Math.max(...wanted.map((tile) => tile.z))).toBe(finest)
})
test('any change to the app makes another worker, and none makes the same', async () => {
  const before = (await site())['sw.js']
  expect((await site())['sw.js']).toBe(before)
  write('viewer.js', 'export const viewer = "a better viewer"; console.log(viewer)')
  expect((await site())['sw.js']).not.toBe(before)
})
test('a sandboxed preview gets neither worker nor manifest', async () => {
  const files = await site({ enabled: false })
  expect(files['sw.js']).toBeUndefined()
  expect(files['index.html']).not.toContain('manifest')
})
