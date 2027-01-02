// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import catalog from '../../mountains/index.json'
import names from '../../mountains/regions.json'

const html = readFileSync('web/index.html', 'utf8')
// happy-dom has no layout, so the map gets its size and its resize signal here.
let resized: () => void
// A mountain that a test opens still asks for its status after the test has ended.
globalThis.fetch = async () => new Response('', { status: 404 })
beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  vi.stubGlobal('scrollTo', () => {})
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resized = callback
      }
      observe() {}
    },
  )
  // happy-dom has no Option constructor.
  vi.stubGlobal('Option', function (text: string, value: string) {
    return Object.assign(document.createElement('option'), { text, value })
  })
  // The engine needs WebGL. These tests end when the address of a mountain opens.
  vi.doMock('../../engine/index.js', () => ({ mountSkiMap: () => ({ ready: Promise.resolve(), operations: () => true }) }))
})
afterEach(() => {
  vi.unstubAllGlobals()
  for (const file of ['../../engine/index.js', '../../mountains/index.json', '../../mountains/regions.json', 'virtual:packs'])
    vi.doUnmock(file)
  vi.resetModules()
})

/** The whole page, driven by what a visitor sees and presses. */
async function explore(address = '/explore') {
  document.head.innerHTML = html.match(/<link rel="canonical"[^>]*>/)![0]
  document.body.innerHTML = html.match(/<body>([\s\S]*)<\/body>/)![1]
  history.replaceState(null, '', address)
  const map = document.querySelector<HTMLElement>('#atlas')!
  Object.defineProperty(map, 'clientWidth', { value: 1266 })
  Object.defineProperty(map, 'clientHeight', { value: 648 })
  await import('../src/main')
  resized()
  const shown = (node: Element | null) => !!node && !node.closest('[hidden]')
  const label = (node: Element) => node.getAttribute('aria-label') ?? node.textContent!.trim()
  const group = (name: string) => [...document.querySelectorAll(`[role=group][aria-label="${name}"]`)].find(shown)
  const buttons = (name: string) => [...(group(name)?.querySelectorAll<HTMLButtonElement>('button') ?? [])]
  const input = document.querySelector<HTMLInputElement>('[role=combobox][aria-label="Search mountains"]')!
  const press = (key: string, more: KeyboardEventInit = {}) =>
    input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more }))
  const options = () => [...document.querySelectorAll<HTMLElement>('[role=option]')].filter(shown)
  return {
    input,
    press,
    options,
    broad: () => buttons('Regions').map(label),
    states: () => buttons('States and provinces').map(label),
    pressed: () => [...buttons('Regions'), ...buttons('States and provinces')].filter((b) => b.getAttribute('aria-pressed') === 'true').map(label),
    choose: (name: string) =>
      [...buttons('States and provinces'), ...buttons('Regions')].find((b) => label(b) === name)!.click(),
    view: (name: 'Map' | 'Table') => buttons('View').find((b) => label(b) === name)!.click(),
    /** The names on the map, alone or in a cluster. */
    pins: () =>
      [...map.querySelectorAll('#pins button')]
        .flatMap((node) => {
          const [first, rest] = label(node).split(' · ')
          return / mountains$/.test(first) ? rest.split(', ') : [first]
        })
        .sort(),
    rows: () => [...document.querySelectorAll('tbody tr')].filter(shown).map((row) => row.querySelector('td')!.textContent!),
    count: () => document.querySelector('#live-count')!.textContent,
    type(text: string) {
      input.focus()
      input.value = text
      input.dispatchEvent(new Event('input', { bubbles: true }))
    },
    button: (name: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => shown(b) && label(b) === name),
  }
}
const inRegions = (...codes: string[]) =>
  catalog
    .filter((m) => codes.includes(m.region))
    .map((m) => m.name)
    .sort()
const NEW_ENGLAND = ['VT', 'NH', 'ME', 'MA', 'CT', 'RI']

/** The first real mountain of these states and provinces, and some invented ones. */
function withCatalog(codes: string[], invented: [string, string, number[]][] = []) {
  const real = codes.map((code) => catalog.find((m) => m.region === code)!)
  const more = invented.map(([slug, region, center]) => ({ ...catalog[0], slug, name: slug, region, state: region, center }))
  vi.doMock('../../mountains/index.json', () => ({ default: [...real, ...more] }))
  return real
}
test('the homepage counts mountains and regions, and counts matches only once a visitor narrows them', async () => {
  const page = await explore('/')
  const regions = new Set(catalog.map((m) => m.region)).size
  const stats = [...document.querySelectorAll('#stats span')].map((node) => node.textContent)
  expect(stats).toEqual([`${catalog.length} mountains`, `${regions} regions`])
  expect(page.count()).toBe('')
  expect(document.querySelector('#site')!.textContent).not.toMatch(/live 3D maps?/i)
  page.choose('New England')
  expect(page.count()).toBe(inRegions(...NEW_ENGLAND).length + ' mountains')
  page.choose('All regions')
  expect(page.count()).toBe('')
  // A search that leaves every mountain narrows nothing.
  page.type('-')
  expect(page.count()).toBe('')
})
test('the explorer starts with one short row of broad regions, and no states', async () => {
  withCatalog(['BC', 'QC', 'OR', 'UT', 'OH', 'NY', 'ME'])
  const page = await explore()
  expect(page.broad()).toEqual([
    'All regions',
    'New England',
    'Mid-Atlantic & South',
    'Midwest',
    'Rockies & Southwest',
    'West Coast & Alaska',
    'Eastern Canada',
    'Western Canada',
  ])
  expect(page.states()).toEqual([])
  expect(page.pressed()).toEqual(['All regions'])
})
test('a broad region narrows the map and opens its states, and a state narrows it further', async () => {
  const page = await explore()
  page.choose('New England')
  expect(page.states()).toEqual(['All New England', 'Vermont', 'New Hampshire', 'Maine', 'Massachusetts', 'Connecticut', 'Rhode Island'])
  expect(page.pins()).toEqual(inRegions(...NEW_ENGLAND))
  expect(page.count()).toBe(inRegions(...NEW_ENGLAND).length + ' mountains')
  expect(page.pressed()).toEqual(['New England', 'All New England'])

  page.choose('Vermont')
  expect(page.pins()).toEqual(inRegions('VT'))
  expect(page.count()).toBe(inRegions('VT').length + ' mountains')
  expect(page.pressed()).toEqual(['New England', 'Vermont'])
  expect(page.states()).toContain('Maine')

  page.choose('All New England')
  expect(page.pins()).toEqual(inRegions(...NEW_ENGLAND))

  page.choose('All regions')
  expect(page.states()).toEqual([])
  expect(page.pins()).toEqual(catalog.map((m) => m.name).sort())
})
test('every mountain belongs to exactly one broad region, and to one state inside it', async () => {
  const page = await explore()
  const [, ...broad] = page.broad()
  const everywhere: string[] = []
  for (const name of broad) {
    page.choose(name)
    const pins = page.pins()
    // A country without parts has no states to choose from.
    const [, ...states] = page.states().length ? page.states() : ['', name]
    const inStates = states.flatMap((state) => {
      page.choose(state)
      expect(page.pins(), state).not.toEqual([])
      return page.pins()
    })
    expect(inStates.sort(), name).toEqual(pins)
    everywhere.push(...pins)
  }
  expect(everywhere.sort()).toEqual(catalog.map((m) => m.name).sort())
})
test('the table follows the same regions, and keeps them when the view changes', async () => {
  const page = await explore()
  page.choose('Western Canada')
  page.view('Table')
  expect(page.rows().sort()).toEqual(inRegions('BC', 'AB', 'SK', 'MB', 'YT'))
  page.choose('Alberta')
  expect(page.rows().sort()).toEqual(inRegions('AB'))
  page.view('Map')
  expect(page.pins()).toEqual(inRegions('AB'))
  expect(page.pressed()).toEqual(['Western Canada', 'Alberta'])
})
test('a tap on a state of the map also opens its broad region', async () => {
  const page = await explore()
  document.querySelector('path[data-region="UT"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  expect(page.pressed()).toEqual(['Rockies & Southwest', 'Utah'])
  expect(page.pins()).toEqual(inRegions('UT'))
  page.button('Fit all mountains')!.click()
  expect(page.pressed()).toEqual(['All regions'])
})
test('only regions with a live map show, and a new country gets a region of its own', async () => {
  vi.doMock('../../mountains/regions.json', () => ({ default: { ...names, 'JP-01': 'Hokkaido', 'JP-20': 'Nagano', Andorra: 'Andorra' } }))
  const [vermont] = withCatalog(
    ['VT', 'ME', 'UT'],
    [
      ['invented-one', 'JP-01', [140.7, 42.8]],
      ['invented-two', 'JP-20', [137.8, 36.7]],
      ['invented-three', 'Andorra', [1.67, 42.58]],
    ],
  )
  vi.doMock('virtual:packs', () => ({
    default: Object.fromEntries(
      [vermont.slug, 'invented-one', 'invented-two', 'invented-three'].map((slug) => [slug, () => `/${slug}/`]),
    ),
  }))
  const page = await explore()
  expect(page.broad()).toEqual(['All regions', 'New England', 'Japan', 'Andorra'])
  page.choose('New England')
  expect(page.states()).toEqual(['All New England', 'Vermont'])
  page.choose('Japan')
  expect(page.states()).toEqual(['All Japan', 'Hokkaido', 'Nagano'])
  expect(page.pins()).toEqual(['invented-one', 'invented-two'])
  // Nothing opens in Utah yet, so its outline is no button.
  expect(document.querySelector('path[data-region="UT"]')).toBeNull()
  // A country without parts has nothing to choose from below it.
  page.choose('Andorra')
  expect(page.states()).toEqual([])
  expect(page.pins()).toEqual(['invented-three'])
})

test('typing narrows the pins and lists mountains, and Enter opens the first one', async () => {
  const page = await explore()
  page.type('Mt Baker')
  expect(page.pins()).toEqual(['Mt. Baker'])
  expect(page.count()).toBe('1 mountain')
  expect(page.options()).toHaveLength(1)
  const { liveOps } = catalog.find((m) => m.slug === 'mt-baker')!
  for (const text of ['Mt. Baker', 'Washington', liveOps ? 'Live data' : 'Map only']) expect(page.options()[0].textContent).toContain(text)
  expect(page.input.getAttribute('aria-expanded')).toBe('true')
  page.press('Enter')
  expect(location.pathname).toBe('/m/mt-baker')
})
test('a match outside the view brings the map to it, and a match in view leaves the map alone', async () => {
  const page = await explore()
  const scale = () => document.querySelector('.scale')!.textContent
  page.choose('New England')
  const before = scale(),
    everywhere = catalog.map((m) => m.name).sort()
  page.type('Killington')
  expect(scale()).toBe(before)
  page.press('Escape')
  page.choose('All regions')
  for (let i = 0; i < 6; i++) page.button('Zoom in')!.click()
  expect(page.pins()).not.toContain('Mt. Baker')
  page.type('Mt Baker')
  expect(page.pins()).toEqual(['Mt. Baker'])
  page.press('Escape')
  expect(page.pins()).toEqual(everywhere)
})
test('the arrows choose another result, and a click opens one', async () => {
  const page = await explore()
  page.type('Colorado')
  const results = page.options().map((o) => o.textContent!)
  expect(results.length).toBeGreaterThan(2)
  page.press('ArrowDown')
  page.press('ArrowDown')
  const active = document.getElementById(page.input.getAttribute('aria-activedescendant')!)!
  expect(active.textContent).toBe(results[1])
  expect(active.getAttribute('aria-selected')).toBe('true')
  page.press('ArrowUp')
  page.press('ArrowUp')
  // From the first result the arrow goes round to the last.
  expect(document.getElementById(page.input.getAttribute('aria-activedescendant')!)!.textContent).toBe(results.at(-1))
  page.type('Killington')
  page.options()[0].click()
  expect(location.pathname).toBe('/m/killington')
  expect(page.options()).toEqual([])
})
test('a mountain whose name matches comes before those that match by place', async () => {
  const page = await explore()
  page.type('washington')
  expect(page.options()[0].textContent).toContain('Mount Washington Alpine Resort')
  expect(page.options()[1].textContent).toContain('Washington')
})
test('a long list stops at eight and says how many there are', async () => {
  const page = await explore()
  page.type('Quebec')
  expect(page.options()).toHaveLength(8)
  expect(document.querySelector('#matches')!.textContent).toContain('8 of ' + inRegions('QC').length)
  expect(page.pins()).toEqual(inRegions('QC'))
})
test('in a region its own mountains come first, and the others stand apart', async () => {
  const page = await explore()
  page.choose('New England')
  page.choose('Vermont')
  page.type('Killington')
  expect(document.querySelector('#matches')!.textContent).not.toContain('Elsewhere')
  page.type('Vail')
  expect(page.pins()).toEqual([])
  expect(document.querySelector('#matches')!.textContent).toContain('Elsewhere')
  expect(page.options()[0].textContent).toContain('Colorado')
  page.type('Mount')
  const states = page.options().map((o) => o.textContent!.includes('Vermont'))
  expect(states[0]).toBe(true)
  expect(states).toEqual([...states].sort((a, b) => Number(b) - Number(a)))
  const first = catalog.find((m) => page.options()[0].textContent!.startsWith(m.name))!
  page.press('Enter')
  expect(location.pathname).toBe('/m/' + first.slug)
})
test('a search without matches says so, and Enter stays on the page', async () => {
  const page = await explore()
  page.type('zzzz')
  expect(page.options()).toEqual([])
  expect(document.querySelector('#matches')!.textContent).toMatch(/no mountains/i)
  page.press('Enter')
  expect(location.pathname).toBe('/explore')
})
test('Escape and the clear button both bring every mountain back', async () => {
  const page = await explore()
  const all = page.pins()
  for (const reset of [() => page.press('Escape'), () => page.button('Clear search')!.click()]) {
    expect(page.button('Clear search')).toBeUndefined()
    page.type('Stowe')
    expect(page.pins()).toEqual(['Stowe'])
    reset()
    expect(page.input.value).toBe('')
    expect(page.options()).toEqual([])
    expect(page.input.getAttribute('aria-expanded')).toBe('false')
    expect(page.pins()).toEqual(all)
    expect(page.count()).toBe('')
  }
})
test('the Enter that ends a word in an input method opens nothing', async () => {
  const page = await explore()
  page.type('Stowe')
  page.press('Enter', { isComposing: true })
  expect(location.pathname).toBe('/explore')
  page.press('Enter')
  expect(location.pathname).toBe('/m/stowe')
})
test('pressing elsewhere closes the list and keeps the search', async () => {
  const page = await explore()
  page.type('Stowe')
  document.querySelector('h2')!.dispatchEvent(new Event('pointerdown', { bubbles: true }))
  expect(page.options()).toEqual([])
  expect(page.pins()).toEqual(['Stowe'])
  page.input.dispatchEvent(new Event('focus'))
  expect(page.options()).toHaveLength(1)
})
test('one search serves both views, with the other filters of the table', async () => {
  const page = await explore()
  page.type('Mont Sainte Anne')
  page.view('Table')
  expect(page.rows()).toEqual(['Mont-Sainte-Anne'])
  // The rows are the results here.
  expect(page.options()).toEqual([])
  page.type('Vermont')
  expect(page.rows().sort()).toEqual(inRegions('VT'))
  expect(page.options()).toEqual([])
  page.press('Enter')
  expect(location.pathname).toBe('/explore')
  const night = document.querySelector<HTMLInputElement>('#night')!
  night.checked = true
  night.dispatchEvent(new Event('change'))
  expect(page.rows().sort()).toEqual(
    catalog
      .filter((m) => m.region === 'VT' && m.night)
      .map((m) => m.name)
      .sort(),
  )
  page.view('Map')
  expect(page.input.value).toBe('Vermont')
  expect(page.pins()).toEqual(inRegions('VT'))
})
test('clearing the filters of the table also resets the search and the region', async () => {
  const page = await explore()
  page.view('Table')
  page.choose('Midwest')
  page.type('Killington')
  expect(page.rows()).toEqual([])
  page.button('Clear filters')!.click()
  expect(page.input.value).toBe('')
  expect(page.pressed()).toEqual(['All regions'])
  expect(page.rows()).toHaveLength(catalog.length)
})
