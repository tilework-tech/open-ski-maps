// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

/** Opens the page again, which forgets everything but what the browser keeps. */
async function reload() {
  vi.resetModules()
  return import('../src/layers')
}
beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

test('choices add up, and are still there after a reload', async () => {
  const page = await reload()
  expect(page.savedLayers()).toEqual({})
  page.keepLayers({ contours: false })
  page.keepLayers({ weather: false, backcountry: true })
  page.keepLayers({ weather: true })
  const again = await reload()
  expect(again.savedLayers()).toEqual({ contours: false, weather: true, backcountry: true })
})

test('a tab adds to what another one kept, and does not take it back', async () => {
  const one = await reload()
  const two = await reload()
  one.keepLayers({ contours: false })
  two.keepLayers({ contours: true, trees: false })
  one.keepLayers({ lifts: false })
  expect((await reload()).savedLayers()).toEqual({ contours: true, trees: false, lifts: false })
})

test('choices last for the visit when the browser blocks storage', async () => {
  const blocked = vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
    throw new DOMException('The operation is insecure.', 'SecurityError')
  })
  const page = await reload()
  expect(page.savedLayers()).toEqual({})
  page.keepLayers({ contours: false })
  expect(page.savedLayers()).toEqual({ contours: false })
  expect(blocked).toHaveBeenCalled()
})

test('a newer choice counts for the visit when storage is full', async () => {
  const page = await reload()
  page.keepLayers({ contours: false, lifts: false })
  const full = {
    getItem: localStorage.getItem.bind(localStorage),
    setItem() {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError')
    },
  }
  vi.spyOn(window, 'localStorage', 'get').mockReturnValue(full as unknown as Storage)
  page.keepLayers({ contours: true })
  expect(page.savedLayers()).toEqual({ contours: true, lifts: false })
})

test.each(['{', 'null', '{"contours":"no","lifts":null}'])(
  'something else in storage changes no layer and is replaced: %s',
  async (junk) => {
    const first = await reload()
    first.keepLayers({ trees: false })
    for (const key of Object.keys(localStorage)) localStorage.setItem(key, junk)
    const page = await reload()
    expect(page.savedLayers()).toEqual({})
    page.keepLayers({ trees: false })
    expect((await reload()).savedLayers()).toEqual({ trees: false })
  },
)
