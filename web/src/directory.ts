import { selectMountains, type Filters, type SortKey } from './explorer'
import { MountainRegistry, regions, statuses, type Mountain } from './registry'

export const feet = (m: Mountain) => m.vertical.toLocaleString('en-US') + ' ft'
export const badge = (m: Mountain) => `<span class="status ${m.status}">${statuses[m.status]}</span>`
const columns: Record<SortKey, string> = {
  name: 'Mountain',
  state: 'Region / State',
  status: 'Status',
  vertical: 'Vertical drop',
  trails: 'Trails',
  lifts: 'Lifts',
  glades: 'Glades / Backcountry',
  night: 'Night skiing',
  miles: 'From Killington',
}
export function directory(root: HTMLElement, choose: (m: Mountain) => void, clear: () => void) {
  const filters: Filters = { sort: 'miles' }
  const search = root.querySelector('input')!,
    select = root.querySelector('select')!,
    body = root.querySelector('tbody')!
  for (const [value, label] of Object.entries(statuses)) select.add(new Option(label, value))
  const keys = Object.keys(columns) as SortKey[]
  const headers = keys.map((key) => {
    const th = document.createElement('th')
    th.innerHTML = `<button aria-label="${columns[key]}">${columns[key]} <span></span></button>`
    th.firstElementChild!.addEventListener('click', () => {
      filters.descending =
        filters.sort === key ? !filters.descending : !['name', 'state', 'status', 'miles'].includes(key)
      filters.sort = key
      render()
    })
    root.querySelector('thead tr')!.append(th)
    return th
  })
  function render() {
    headers.forEach((th, i) => {
      const active = keys[i] === filters.sort
      th.setAttribute('aria-sort', active ? (filters.descending ? 'descending' : 'ascending') : 'none')
      th.querySelector('span')!.textContent = active ? (filters.descending ? '↓' : '↑') : '↕'
    })
    const results = selectMountains(MountainRegistry, filters)
    root.querySelector('#result')!.textContent = results.length + ' of ' + MountainRegistry.length
    root.querySelector<HTMLElement>('#empty')!.hidden = !!results.length
    body.replaceChildren(
      ...results.map((m) => {
        const row = document.createElement('tr')
        const area = m.region === 'SNE' ? m.state : (regions[m.region] ?? m.state)
        for (const value of [
          m.name,
          area,
          '',
          feet(m),
          m.trails,
          m.lifts,
          m.glades ? 'Yes' : '—',
          m.night ? 'Yes' : '—',
          Math.round(m.miles) + ' mi',
        ])
          row.insertCell().textContent = String(value)
        row.cells[2].innerHTML = badge(m)
        const b = document.createElement('button')
        b.textContent = m.name
        row.cells[0].replaceChildren(b)
        row.onclick = () => choose(m)
        return row
      }),
    )
  }
  search.oninput = () => {
    filters.q = search.value
    render()
  }
  select.onchange = () => {
    filters.status = select.value
    render()
  }
  for (const id of ['glades', 'night'] as const) {
    const box = root.querySelector<HTMLInputElement>('#' + id)!
    box.onchange = () => {
      filters[id] = box.checked
      render()
    }
  }
  root.querySelector<HTMLButtonElement>('#empty button')!.onclick = () => {
    select.value = search.value = ''
    for (const box of root.querySelectorAll<HTMLInputElement>('[type=checkbox]')) box.checked = false
    Object.assign(filters, { q: '', status: '', night: false, glades: false })
    clear()
  }
  return (region: string) => {
    filters.region = region
    render()
  }
}
