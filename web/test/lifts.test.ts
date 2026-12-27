import { test } from 'vitest'
import assert from 'node:assert/strict'
import { Scene, InstancedMesh, Matrix4, Vector3, Box3 } from 'three'
import { createLifts } from '../src/viewer/lifts.js'
import { closed, wait } from '../src/viewer/status.js'

const tram = {
  name: 'Aerial Tramway',
  type: 'cable_car',
  seats: 60,
  p: [
    [0, 0],
    [280, 0],
  ],
}
const far = { position: new Vector3(140, 900, 1000) }
const near = { position: new Vector3(140, 30, 60) }
function ride(lift: typeof tram & { bubble?: boolean } = tram, camera = far) {
  const kit = createLifts(new Scene(), [lift], () => 0)
  const frame = (ms: number) => {
    kit.tick(ms, camera)
    const items: { x: number; z: number; size: Vector3; hood: boolean }[] = []
    kit.group.traverseVisible((obj) => {
      if (!(obj instanceof InstancedMesh) || !obj.count) return
      const verts = obj.geometry.attributes.position
      const bounds = new Box3().setFromBufferAttribute(verts)
      let hood = false
      for (let j = 0; j < verts.count; j++)
        if (verts.getY(j) > -2.25 && verts.getY(j) < -1.6 && verts.getX(j) > 0.48) {
          hood = true
          break
        }
      const size = bounds.getSize(new Vector3())
      assert.ok(Number.isFinite(size.length()))
      for (let i = 0; i < obj.count; i++) {
        const m = new Matrix4()
        obj.getMatrixAt(i, m)
        const p = new Vector3().setFromMatrixPosition(m)
        items.push({ x: p.x, z: p.z, size, hood })
      }
    })
    return items
  }
  return { frame, update: kit.update }
}
for (const camera of [near, far]) {
  const view = camera === near ? 'detail' : 'overview'
  test('two long tram cabins travel in opposite fixed lanes and reverse at each station in ' + view, () => {
    const { frame, update } = ride(tram, camera)
    let last = frame(0)
    const history: number[] = []
    for (let i = 1; i <= 60; i++) {
      const now = frame(i * 500)
      const cars = now.filter((p, k) => p.x !== last[k].x)
      last = now
      if (!cars.length) continue
      assert.equal(cars.length, 2)
      assert.ok(cars.every((p) => p.size.x > 5 && p.size.z > 2.5))
      assert.ok(cars[0].z * cars[1].z < 0)
      assert.ok(Math.abs(cars[0].x + cars[1].x - 280) < 0.01)
      history.push(cars.find((p) => p.z > 0)!.x)
    }
    assert.ok(Math.min(...history) < 3 && Math.max(...history) > 277)
    assert.ok(history.some((x, i) => x > history[i - 1]) && history.some((x, i) => x < history[i - 1]))
    update({ paused: true })
    assert.deepEqual(frame(34000), last)
  })
  test('eight-seat bubble has a broader hood than the six and retains a closed canopy in ' + view, () => {
    function size(seats: number, bubble: boolean) {
      const { frame } = ride({ ...tram, type: 'chair_lift', seats, bubble }, camera)
      const a = frame(0),
        b = frame(1000)
      return b.find((p, i) => a[i].x !== p.x)!
    }
    const eight = size(8, true)
    assert.ok(eight.size.z > size(6, true).size.z + 0.85)
    assert.ok(eight.hood && !size(8, false).hood)
  })
}
test('historical lift motion is a reconstruction without an open status or a wait', () => {
  const old = { ...tram, historical: true, demoClosed: [false, false] }
  for (const day of [false, true]) {
    assert.equal(closed(old, day), true)
    assert.equal(wait(old, day), null)
  }
  const { frame, update } = ride(old)
  const opts = { closed: () => true, paused: false }
  update(opts)
  assert.notDeepEqual(frame(0), frame(1000))
})
test('closed active tram stops while a gondola circulates more than two cabins', () => {
  const { frame, update } = ride()
  const opts = { closed: () => true, paused: false }
  update(opts)
  assert.deepEqual(frame(0), frame(1000))
  const gondola = ride({ ...tram, type: 'gondola', seats: 4 })
  const a = gondola.frame(0),
    b = gondola.frame(1000)
  assert.ok(b.filter((p, i) => p.x !== a[i].x).length > 2)
})

test('the Chondola circulates four open chairs for each cabin', () => {
  const lift = { ...tram, type: 'mixed_lift', seats: 6, mixed: { chairsPerCabin: 4, cabinSeats: 8 } }
  const { frame } = ride(lift)
  const a = frame(0)
  const traveling = frame(500).filter((v, i) => v.x !== a[i].x)
  const chairs = traveling.filter((v) => v.size.z > 3)
  const cabins = traveling.filter((v) => v.size.z < 3)
  assert.ok(cabins.length > 0)
  assert.equal(chairs.length, cabins.length * 4)
  assert.ok(chairs.every((c) => !c.hood))
  const line = traveling.sort((a, b) => (a.z * b.z < 0 ? a.z - b.z : Math.sign(a.z) * (a.x - b.x)))
  const indices = line.flatMap((v, i) => (v.size.z < 3 ? [i] : []))
  for (let i = 1; i < indices.length; i++) assert.equal(indices[i] - indices[i - 1], 5)
})
for (const camera of [near, far]) {
  test('bubble canopies show the requested color in ' + (camera === near ? 'detail' : 'overview'), () => {
    for (const seats of [6, 8]) {
      for (const bubble of ['orange', 'yellow', 'blue']) {
        const lift = { ...tram, type: 'chair_lift', seats, bubble }
        const kit = createLifts(new Scene(), [lift], () => 0)
        kit.tick(0, camera)
        const hues = new Set<string>()
        kit.group.traverseVisible((obj) => {
          if (!(obj instanceof InstancedMesh) || !obj.count) return
          const { position, color } = obj.geometry.attributes
          for (let i = 0; i < position.count; i++) {
            if (position.getY(i) < -2.25 || position.getY(i) > -1.6 || position.getX(i) < 0.48) continue
            const [r, g, b] = [color.getX(i), color.getY(i), color.getZ(i)]
            if (r > 0.85 && b < 0.05 && g > 0.1) hues.add(g > 0.55 ? 'yellow' : 'orange')
            if (b > 0.85 && r < 0.05 && g < 0.2) hues.add('blue')
          }
        })
        assert.ok(hues.has(bubble), bubble + ' hood missing on ' + seats + ' seats')
      }
    }
  })
}
