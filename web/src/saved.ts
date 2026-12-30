import { icon } from './icons'
import type { Keeper } from './offline'
import { openPack, type Mountain } from './registry'

const megabytes = (bytes: number) => (bytes / 1e6).toFixed(1) + ' MB'
const when = (time: number) =>
  new Date(time).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
const node = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = '') => {
  const el = document.createElement(tag)
  el.textContent = text
  el.className = className
  return el
}
/** Safari on phones and tablets, outside an app on the Home Screen, which has a storage of its own. */
const inMobileSafari = () => 'standalone' in navigator && !navigator.standalone

interface Parts {
  keeper: Keeper
  /** The button in the explorer. */
  opener: HTMLElement
  dialog: HTMLDialogElement
  box: HTMLElement
  find(slug: string): Mountain | undefined
  open(mountain: Mountain): void
}
/** The list of the maps on this device: how much space they take, and the way to remove them. */
export function savedMaps({ keeper, opener, dialog, box, find, open }: Parts) {
  let shown = false
  function label() {
    const count = keeper.all().length
    opener.innerHTML = icon('download')
    opener.append('Offline maps')
    if (count) opener.append(' ', node('b', String(count)))
  }
  function row({ slug, folder, bytes, savedAt }: ReturnType<Keeper['all']>[number]) {
    const item = node('li'),
      m = find(slug),
      name = m?.name ?? slug,
      go = node('button', name),
      remove = node('button', 'Remove', 'remove'),
      facts = node('small', `${megabytes(bytes)} · saved ${when(savedAt)}`)
    go.disabled = !m
    go.onclick = () => m && open(m)
    remove.setAttribute('aria-label', 'Remove ' + name)
    remove.onclick = () => void keeper.remove(slug)
    item.append(go, remove, facts)
    if (m)
      void openPack(slug)
        .then((published) => {
          if (published !== folder) facts.append(' · A newer map comes when you open it online.')
        })
        // The site has no map of this mountain any more.
        .catch(() => {})
    return item
  }
  function render() {
    const all = keeper.all(),
      title = node('h2', 'Offline maps'),
      list = node('ul', '', 'saved')
    title.id = 'detail-title'
    title.tabIndex = -1
    list.append(...all.map(row))
    const total = all.reduce((sum, { bytes }) => sum + bytes, 0)
    box.replaceChildren(
      title,
      node('p', all.length ? `${all.length} ${all.length === 1 ? 'map' : 'maps'} · ${megabytes(total)} on this device` : 'No maps are saved on this device.'),
      list,
      node('p', 'To save a mountain, open it and choose Layers, then Save offline. Its 3D map and your location then work without a signal.'),
      ...(inMobileSafari()
        ? [
            node(
              'p',
              'On an iPhone or iPad, first add this site to the Home Screen with the Share button, and save maps there. Safari has a storage of its own and can clear it after a week without a visit.',
            ),
          ]
        : []),
    )
    return title
  }
  opener.hidden = false
  opener.onclick = () => {
    render()
    shown = true
    dialog.showModal()
  }
  dialog.addEventListener('close', () => (shown = false))
  keeper.onChange(() => {
    label()
    // The button that removed a map is gone, so the keyboard goes on from the top.
    if (!shown) return
    const held = !!box.querySelector('ul')?.contains(document.activeElement)
    const title = render()
    if (held) title.focus()
  })
  label()
}
