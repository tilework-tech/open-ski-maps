import { expect, test } from 'vitest'
import { createPack } from '../../engine/pack.js'
import { resort } from '../../test/fixtures/resort.mjs'
import { outline } from './outline.mjs'

const close = ([a, b], [c, d]) => Math.hypot(a - c, b - d) < 2e-5

test('the function knows a map as the engine shows it: where its lifts start and its lodges stand', () => {
  const raw = resort(),
    pack = createPack(raw),
    map = outline(raw)
  expect(map.radius).toBe(pack.radius)
  expect(close(map.center, pack.locate(0, 0))).toBe(true)
  const lifts = pack.lifts.filter((lift) => !lift.retired)
  expect(map.lifts).toHaveLength(lifts.length)
  lifts.forEach((lift, i) => expect(close(map.lifts[i], pack.locate(...lift.path[0]))).toBe(true))
  const lodge = pack.lodges[0]
  const [, , ...place] = map.known.find(([, name]) => name === lodge.name)
  expect(close(place, pack.locate(lodge.x, lodge.z))).toBe(true)
})

test('lodges keep the number that OpenStreetMap gave them, in each form that packs have', () => {
  const raw = resort()
  raw.lodges.lodges = ['123', 'lodge-way-124', 'lodge:way:125', 'node:126', 'lodge-ornl-127', 'lodge'].map((id) => ({ id, name: id, point: [0, 0] }))
  raw.lodges.places = []
  // The ORNL number belongs to another register.
  expect(outline(raw).known.map(([id]) => id)).toEqual(['123', '124', '125', '126', null, null])
})
