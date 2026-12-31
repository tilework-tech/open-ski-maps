import { badge, feed } from './directory'
import type { Mountain } from './registry'

/** How many mountains the list shows. */
const MOST = 8
interface Found {
  here: Mountain[]
  elsewhere: Mountain[]
}
interface Parts {
  root: HTMLElement
  /** The mountains to list for a search, or nothing where another view shows the results. */
  find(q: string): Found | undefined
  change(q: string): void
  choose(m: Mountain): void
}
const node = (tag: string, text = '', attributes: Record<string, string> = {}) => {
  const el = document.createElement(tag)
  el.textContent = text
  for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value)
  return el
}
/** The search of the explorer: a combobox whose list opens mountains directly. */
export function searchBox({ root, find, change, choose }: Parts) {
  const input = root.querySelector('input')!,
    clear = root.querySelector('button')!,
    box = root.querySelector<HTMLElement>('#matches')!
  let results: Mountain[] = [],
    options: HTMLElement[] = [],
    active = -1,
    open = false
  function mark(i: number) {
    active = i
    options.forEach((option, j) => option.setAttribute('aria-selected', String(i === j)))
    if (i < 0) input.removeAttribute('aria-activedescendant')
    else {
      input.setAttribute('aria-activedescendant', options[i].id)
      options[i].scrollIntoView({ block: 'nearest' })
    }
  }
  function option(m: Mountain, i: number) {
    const el = node('div', '', { role: 'option', id: 'match-' + i })
    el.append(node('b', m.name), ' ', node('span', m.area), ' ')
    el.insertAdjacentHTML('beforeend', m.status === 'live' ? feed(m) : badge(m))
    el.onclick = () => pick(m)
    return el
  }
  /** Lists what the search finds now, for example after the region changed. */
  function refresh() {
    const q = input.value.trim(),
      found = q ? find(q) : undefined
    clear.hidden = !input.value
    const { here, elsewhere } = found ?? { here: [], elsewhere: [] }
    results = [...here, ...elsewhere].slice(0, MOST)
    options = results.map(option)
    const inside = options.slice(0, here.length),
      outside = options.slice(here.length)
    const list = node('div', '', { role: 'listbox', id: 'match-list', 'aria-label': 'Matching mountains' })
    list.append(...inside)
    if (outside.length) {
      const group = node('div', '', { role: 'group', 'aria-labelledby': 'match-elsewhere' })
      group.append(node('p', 'Elsewhere', { id: 'match-elsewhere', role: 'presentation' }), ...outside)
      list.append(group)
    }
    const total = here.length + elsewhere.length
    box.replaceChildren(list)
    if (!total) box.replaceChildren(node('p', 'No mountains match this search.'))
    else if (total > MOST) box.append(node('p', `Showing ${MOST} of ${total}. Keep typing to narrow the list.`))
    box.hidden = !open || !found
    const listed = !box.hidden && total > 0
    input.setAttribute('aria-expanded', String(listed))
    if (listed) input.setAttribute('aria-controls', 'match-list')
    else input.removeAttribute('aria-controls')
    mark(-1)
  }
  function show(on: boolean) {
    open = on
    refresh()
  }
  function reset() {
    input.value = ''
    show(false)
    change('')
  }
  function pick(m: Mountain) {
    show(false)
    input.blur()
    choose(m)
  }
  input.oninput = () => {
    show(true)
    change(input.value)
  }
  input.onfocus = input.onclick = () => {
    if (!open) show(true)
  }
  input.onkeydown = (e) => {
    // This key belongs to the input method that someone writes with.
    if (e.isComposing || e.keyCode === 229) return
    if (e.key === 'Escape' && input.value) reset()
    else if (e.key === 'Enter') {
      const m = results[Math.max(0, active)]
      if (m) pick(m)
      // On a phone this puts the keyboard away, so that the rows can be seen.
      else if (!find(input.value)) input.blur()
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) show(true)
      if (!options.length) return
      if (e.key === 'ArrowDown') mark((active + 1) % options.length)
      else mark((active < 1 ? options.length : active) - 1)
    }
  }
  clear.onclick = () => {
    reset()
    input.focus()
  }
  // A press on the list must not take the focus, which would put the keyboard of a phone away first.
  box.onmousedown = (e) => e.preventDefault()
  // Losing the focus alone closes nothing, because a phone also takes it when someone scrolls the list.
  root.addEventListener('focusout', ({ relatedTarget }) => {
    if (relatedTarget && !root.contains(relatedTarget as Node)) show(false)
  })
  document.addEventListener('pointerdown', (e) => {
    if (open && !root.contains(e.target as Node)) show(false)
  })
  return { refresh, reset }
}
