// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import index from '../../mountains/index.json'
import type { Keeper } from '../src/offline'
import type { OpenToday } from '../src/live-ops'

const NOW = '2026-12-30T18:00:00Z'
const html = readFileSync('web/index.html', 'utf8')
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(NOW), toFake: ['Date'] })
  // happy-dom has no Option constructor.
  vi.stubGlobal('Option', function (text: string, value: string) {
    return Object.assign(document.createElement('option'), { text, value })
  })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.doUnmock('virtual:packs')
  vi.resetModules()
})

const fetchedAt = '2026-12-30T17:00:00.000Z',
  validUntil = '2026-12-31T05:00:00.000Z'
const today: OpenToday = {
  killington: { trailsOpen: 84, trailsTotal: 144, liftsOpen: 9, liftsTotal: 16, acresOpen: 530, acresTotal: 1000, acresEstimated: true, fetchedAt, validUntil },
  vail: { trailsOpen: 230, trailsTotal: 230, liftsOpen: 30, liftsTotal: 31, acresOpen: 3348, acresTotal: 5317, acresEstimated: false, fetchedAt, validUntil },
  stowe: { trailsOpen: 0, trailsTotal: 136, liftsOpen: 0, liftsTotal: 12, acresOpen: 0, acresTotal: 485, acresEstimated: false, fetchedAt, validUntil },
  // Reports its lifts and nothing else.
  bromley: { liftsOpen: 5, liftsTotal: 6, fetchedAt, validUntil },
}
interface Setup {
  counts?: OpenToday
  ask?: () => Promise<OpenToday | undefined>
  keeper?: Keeper
  region?: string
}
async function open({ counts = today, ask = async () => counts, keeper, region = '' }: Setup = {}) {
  document.body.innerHTML = html.match(/<body>([\s\S]*)<\/body>/)![1]
  const root = document.querySelector<HTMLElement>('#directory')!
  root.hidden = false
  const { directory } = await import('../src/directory')
  const show = directory(root, () => {}, () => show(''), keeper, ask)
  show(region)
  // The summary arrives after the first rows.
  await new Promise((done) => setTimeout(done))
  const rows = () => [...root.querySelectorAll<HTMLTableRowElement>('tbody tr')]
  const heads = () => [...root.querySelectorAll('th')].map((th) => th.querySelector('button')!.getAttribute('aria-label')!)
  return {
    root,
    names: () => rows().map((row) => row.cells[0].textContent),
    cell: (name: string, column: string) => rows().find((row) => row.cells[0].textContent === name)!.cells[heads().indexOf(column)].textContent,
    column: (column: string) => rows().map((row) => row.cells[heads().indexOf(column)].textContent!),
    sort: (column: string) => root.querySelector<HTMLElement>(`th button[aria-label="${column}"]`)!.click(),
    pick(label: string) {
      const select = root.querySelector('select')!
      select.value = [...select.options].find((o) => o.text === label)!.value
      select.dispatchEvent(new Event('change'))
    },
  }
}

test('the table lists only mountains that have a 3D map', async () => {
  vi.doMock('virtual:packs', () => ({ default: { killington: () => '/killington/', stowe: () => '/stowe/' } }))
  const { names, root } = await open()
  expect(names()).toEqual(['Killington', 'Stowe'])
  expect(root.querySelector('#result')!.textContent).toBe('2 of 2')
})

test('the status says whether the resort has a live report, and filters by it', async () => {
  const { cell, column, pick, names } = await open({ region: 'VT' })
  const some = (liveOps: boolean) => index.find((m) => m.region === 'VT' && m.liveOps === liveOps)!.name
  expect(cell(some(true), 'Status')).toBe('Live data')
  expect(cell(some(false), 'Status')).toBe('Map only')
  const all = names()
  pick('Live data')
  const live = names()
  expect(new Set(column('Status'))).toEqual(new Set(['Live data']))
  pick('Map only')
  expect(new Set(column('Status'))).toEqual(new Set(['Map only']))
  expect([...live, ...names()].sort()).toEqual([...all].sort())
  pick('All statuses')
  expect(names()).toEqual(all)
})

test('a saved mountain keeps its mark beside the status', async () => {
  const keeper = { get: (slug: string) => (slug === 'killington' ? {} : undefined), onChange: () => {} } as unknown as Keeper
  const { cell } = await open({ keeper })
  expect(cell('Killington', 'Status')).toBe('Live data Saved offline')
  expect(cell('Stowe', 'Status')).toBe('Live data')
})

test('open trails, lifts and acres come from the reports, and estimates say so', async () => {
  const { cell } = await open()
  const open3 = (name: string) => ['Trails open', 'Lifts open', 'Acres open'].map((column) => cell(name, column))
  expect(open3('Killington')).toEqual(['84 / 144', '9 / 16', '≈ 530'])
  expect(open3('Vail')).toEqual(['230 / 230', '30 / 31', '3,348'])
  // Nothing open is a report too.
  expect(open3('Stowe')).toEqual(['0 / 136', '0 / 12', '0'])
  expect(open3('Bromley')).toEqual(['—', '5 / 6', '—'])
  expect(open3('Okemo')).toEqual(['—', '—', '—'])
  expect(open3('Northeast Slopes')).toEqual(['—', '—', '—'])
})

test('a resort that has closed for the night says so, and sorts below every open one', async () => {
  const stowe = { ...today.stowe, overnight: true }
  const { cell, column, sort } = await open({ counts: { ...today, stowe } })
  expect(['Trails open', 'Lifts open', 'Acres open'].map((name) => cell('Stowe', name))).toEqual(['Closed overnight', '0 / 12', '0'])
  sort('Trails open')
  expect(column('Trails open').slice(0, 4)).toEqual(['230 / 230', '84 / 144', 'Closed overnight', '—'])
})

test.each([
  ['Trails open', ['230 / 230', '84 / 144', '0 / 136']],
  ['Lifts open', ['30 / 31', '9 / 16', '5 / 6', '0 / 12']],
  ['Acres open', ['3,348', '≈ 530', '0']],
])('%s sorts by the open count, with unknown ones last both ways', async (name, most) => {
  const { sort, column } = await open()
  sort(name)
  expect(column(name).slice(0, most.length)).toEqual(most)
  expect(new Set(column(name).slice(most.length))).toEqual(new Set(['—']))
  sort(name)
  expect(column(name).slice(0, most.length)).toEqual([...most].reverse())
  expect(new Set(column(name).slice(most.length))).toEqual(new Set(['—']))
})

test('the table lists every mountain at once, however long the counts take', async () => {
  const { names, column } = await open({ ask: () => new Promise(() => {}) })
  expect(names().length).toBeGreaterThan(300)
  for (const name of ['Trails open', 'Lifts open', 'Acres open']) expect(new Set(column(name))).toEqual(new Set(['—']))
})

test('in a table that stays open, a status ends with the day at the resort', async () => {
  vi.useFakeTimers({ now: new Date(NOW), toFake: ['Date', 'setInterval'] })
  const answers = [{ ...today, vail: { ...today.vail, validUntil: '2026-12-31T07:00:00.000Z' } }]
  const { cell } = await open({ ask: async () => answers.shift() })
  expect(cell('Killington', 'Trails open')).toBe('84 / 144')
  // Nobody touches the page, and the service no longer answers.
  vi.setSystemTime('2026-12-31T04:55:00Z')
  vi.advanceTimersByTime(10 * 60000)
  expect(cell('Killington', 'Trails open')).toBe('—')
  expect(cell('Vail', 'Trails open')).toBe('230 / 230')
})

test('a count tells how old its report is', async () => {
  const { root } = await open({ counts: { killington: { ...today.killington, reportedOn: '2026-12-29' }, vail: today.vail } })
  const hint = (name: string) => [...root.querySelectorAll('tbody tr')].find((r) => r.textContent!.startsWith(name))!.querySelector<HTMLElement>('td[title]')!.title
  expect(hint('Killington')).toMatch(/^Report of Dec 29, read Dec 30/)
  expect(hint('Vail')).toMatch(/^Undated report, read Dec 30/)
})

test('an update that fails keeps the counts, and the next one replaces them', async () => {
  const answers = [today, undefined, { ...today, killington: { ...today.killington, trailsOpen: 90 } }]
  const { cell, sort } = await open({ ask: async () => answers.shift() })
  const seen: string[] = []
  for (const minutes of [0, 11, 13]) {
    vi.setSystemTime(Date.parse(NOW) + minutes * 60000)
    sort('Mountain')
    await new Promise((done) => setTimeout(done))
    seen.push(cell('Killington', 'Trails open')!)
  }
  expect(seen).toEqual(['84 / 144', '84 / 144', '90 / 144'])
})
