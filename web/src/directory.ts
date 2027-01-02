import { selectMountains, type Filters, type OpenKey, type SortKey } from './explorer'
import type { OpenCounts, OpenToday } from './live-ops'
import type { Keeper } from './offline'
import { MountainRegistry, statuses, type Mountain } from './registry'

export const feet = (m: Mountain) => m.vertical.toLocaleString('en-US') + ' ft'
export const badge = (m: Mountain) => `<span class="status ${m.status}">${statuses[m.status]}</span>`
/** Whether the resort has a live report that the map can read. */
export const feed = ({ liveOps }: Mountain) =>
  liveOps ? '<span class="status live">Live data</span>' : '<span class="status">Map only</span>'
const columns: Record<SortKey, string> = {
  name: 'Mountain',
  state: 'Region / State',
  liveOps: 'Status',
  trailsOpen: 'Trails open',
  liftsOpen: 'Lifts open',
  acresOpen: 'Acres open',
  vertical: 'Vertical drop',
  trails: 'Trails',
  lifts: 'Lifts',
  glades: 'Glades / Backcountry',
  night: 'Night skiing',
}
/** The service counts again after this time, in ms. */
const FRESH = 10 * 60 * 1000
/** After a failure the table asks again after this time, in ms. */
const RETRY = 60 * 1000

const number = (n: number) => n.toLocaleString('en-US')
/** The cells of a row that come from the resort's report. A dash means that it says nothing. */
function reported(counts?: OpenCounts): Record<OpenKey, string> {
  const share = (open?: number, total?: number) =>
    open === undefined ? '—' : number(open) + (total === undefined ? '' : ' / ' + number(total))
  const { trailsOpen, trailsTotal, liftsOpen, liftsTotal, acresOpen, acresEstimated, overnight } = counts ?? {}
  return {
    trailsOpen: overnight && trailsTotal ? 'Closed overnight' : share(trailsOpen, trailsTotal),
    liftsOpen: share(liftsOpen, liftsTotal),
    acresOpen: (acresOpen !== undefined && acresEstimated ? '≈ ' : '') + share(acresOpen),
  }
}
/** How old the report is, for the cells that come from it. */
function age({ reportedOn, fetchedAt }: OpenCounts) {
  const day = new Date(reportedOn + 'T12:00:00Z')
  return (
    (isNaN(+day)
      ? 'Undated report'
      : 'Report of ' + day.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })) +
    ', read ' +
    new Date(fetchedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
  )
}

/** `clear` resets the region and the search, which belong to the whole explorer. `today` reads what is open at every resort. A table without it has dashes there. */
export function directory(
  root: HTMLElement,
  choose: (m: Mountain) => void,
  clear: () => void,
  keeper?: Keeper,
  today?: () => Promise<OpenToday | undefined>,
) {
  const filters: Filters = { sort: 'name' }
  const maps = MountainRegistry.filter((m) => m.status === 'live')
  let open: OpenToday = {},
    due = -Infinity
  /** Asks for the counts when they may have changed, and draws them when they arrive. */
  function refresh() {
    if (!today || Date.now() < due) return
    due = Date.now() + FRESH
    void today().then((counts) => {
      // After a failure the last counts stay until they are too old.
      if (!counts) {
        due = Date.now() + RETRY
        return
      }
      open = counts
      if (!root.hidden) render()
    })
  }
  const saved = root.querySelector<HTMLInputElement>('#kept')!
  saved.parentElement!.hidden = !keeper
  const select = root.querySelector('select')!,
    body = root.querySelector('tbody')!
  for (const [value, label] of [
    ['live', 'Live data'],
    ['map', 'Map only'],
  ])
    select.add(new Option(label, value))
  const keys = Object.keys(columns) as SortKey[]
  const headers = keys.map((key) => {
    const th = document.createElement('th')
    th.innerHTML = `<button aria-label="${columns[key]}">${columns[key]} <span></span></button>`
    th.firstElementChild!.addEventListener('click', () => {
      filters.descending =
        filters.sort === key ? !filters.descending : !['name', 'state'].includes(key)
      filters.sort = key
      render()
    })
    root.querySelector('thead tr')!.append(th)
    return th
  })
  function render() {
    refresh()
    const current = Object.fromEntries(
      Object.entries(open).filter(([, counts]) => Date.now() < Date.parse(counts.validUntil)),
    )
    headers.forEach((th, i) => {
      const active = keys[i] === filters.sort
      th.setAttribute('aria-sort', active ? (filters.descending ? 'descending' : 'ascending') : 'none')
      th.querySelector('span')!.textContent = active ? (filters.descending ? '↓' : '↑') : '↕'
    })
    const results = selectMountains(maps, filters, current).filter((m) => !saved.checked || keeper?.get(m.slug))
    root.querySelector('#result')!.textContent = results.length + ' of ' + maps.length
    root.querySelector<HTMLElement>('#empty')!.hidden = !!results.length
    body.replaceChildren(
      ...results.map((m) => {
        const row = document.createElement('tr'),
          counts = current[m.slug],
          { trailsOpen, liftsOpen, acresOpen } = reported(counts)
        for (const value of [
          m.name,
          m.area,
          '',
          trailsOpen,
          liftsOpen,
          acresOpen,
          feet(m),
          m.trails,
          m.lifts,
          m.glades ? 'Yes' : '—',
          m.night ? 'Yes' : '—',
        ])
          row.insertCell().textContent = String(value)
        if (counts) for (const i of [3, 4, 5]) row.cells[i].title = age(counts)
        row.cells[2].innerHTML = feed(m) + (keeper?.get(m.slug) ? ' <span class="status kept">Saved offline</span>' : '')
        const b = document.createElement('button')
        b.textContent = m.name
        row.cells[0].replaceChildren(b)
        row.onclick = () => choose(m)
        return row
      }),
    )
  }
  select.onchange = () => {
    filters.liveOps = select.value ? select.value === 'live' : undefined
    render()
  }
  for (const id of ['glades', 'night'] as const) {
    const box = root.querySelector<HTMLInputElement>('#' + id)!
    box.onchange = () => {
      filters[id] = box.checked
      render()
    }
  }
  saved.onchange = render
  keeper?.onChange(() => {
    if (!root.hidden) render()
  })
  // A table that stays open must not show yesterday's counts. A hidden one is drawn when it returns.
  const redraw = () => {
    if (!root.closest('[hidden]') && !document.hidden) render()
  }
  if (today) {
    setInterval(redraw, FRESH)
    document.addEventListener('visibilitychange', redraw)
  }
  root.querySelector<HTMLButtonElement>('#empty button')!.onclick = () => {
    select.value = ''
    for (const box of root.querySelectorAll<HTMLInputElement>('[type=checkbox]')) box.checked = false
    Object.assign(filters, { liveOps: undefined, night: false, glades: false })
    clear()
  }
  return (region: string, q = '') => {
    Object.assign(filters, { region, q })
    render()
  }
}
