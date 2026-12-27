import { startAnalytics } from './analytics'
import { MountainRegistry as mountains, loadMountainPack, regions, type Mountain } from './registry'
import { atlas } from './atlas'
import { directory, feet, badge } from './directory'
import { icon } from './icons'

const analytics = startAnalytics({
  key: import.meta.env.VITE_POSTHOG_KEY,
  host: import.meta.env.VITE_POSTHOG_HOST,
})
const get = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const site = get('#site'),
  stage = get('#stage'),
  map = get('#atlas'),
  table = get('#directory')
const dialog = get<HTMLDialogElement>('#site dialog')
const sandbox = import.meta.env.MODE === 'artifact'
const nori = (globalThis as typeof globalThis & { nori?: { open: (url: string) => void } }).nori
const url = (path: string) => (sandbox ? '#' + path : path)
const route = () => ((sandbox ? location.hash.slice(1) : location.pathname) || '/').replace(/\/$/, '') || '/'
for (const node of site.querySelectorAll<HTMLElement>('[data-symbol]'))
  node.innerHTML = icon(node.dataset.symbol as Parameters<typeof icon>[0])
for (const a of site.querySelectorAll<HTMLAnchorElement>('[data-route]')) a.href = url(a.dataset.route!)
document.addEventListener('click', (e) => {
  if (e.defaultPrevented) return
  const link = (e.target as Element).closest<HTMLAnchorElement>('a')
  if (!link) return
  if (link.dataset.cta) analytics.track('cta_clicked', { cta: link.dataset.cta })
  if (link.dataset.route && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
    e.preventDefault()
    navigate(link.dataset.route)
  } else if (sandbox && nori && /^https?:/.test(link.href)) {
    e.preventDefault()
    nori.open(link.href)
  }
})
const live = mountains.filter((m) => m.status === 'live')
get('#stats').innerHTML =
  `<span>${icon('mountain')}<b>${mountains.length}</b> mountains</span><span>${icon('map')}<b>${Object.keys(regions).length}</b> regions</span><span>${icon('cube')}<b>${live.length}</b> live 3D ${live.length === 1 ? 'map' : 'maps'}</span>`

function info(m?: Mountain) {
  const box = get('#details')
  box.innerHTML = m
    ? `${badge(m)}<h2 id="detail-title"></h2><p>${regions[m.region]} · ${Math.round(m.miles)} mi from Killington</p>
 <div class="facts"><span><b>${feet(m)}</b>Vertical</span><span><b>${m.trails}</b>Trails</span><span><b>${m.lifts}</b>Lifts</span></div>
 <p>The 3D map is in development. Help document trails, lifts and local access.</p>
 <a class="primary" data-cta="contribute" href="https://github.com/tilework-tech/open-ski-maps">Contribute on GitHub ${icon('external')}</a>`
    : '<h2 id="detail-title">Mountain not found</h2><p>Choose a mountain from the explorer.</p>'
  if (m) box.querySelector('h2')!.textContent = m.name
  dialog.showModal()
}
dialog.querySelector('button')!.onclick = () => dialog.close()
dialog.onclick = (e) => {
  if (e.target === dialog) dialog.close()
}
function choose(m: Mountain) {
  if (m.status === 'live') navigate('/m/' + m.slug)
  else info(m)
}
const focus = atlas(map, choose, changeRegion)
const filter = directory(table, choose, () => changeRegion(''))
let region = ''
const pills = Object.entries({ '': 'All regions', ...regions }).map(([code, name]) => {
  const b = document.createElement('button')
  b.textContent = name
  if (code === 'NY') b.title = 'Adirondacks & Catskills'
  if (code === 'SNE') b.title = 'Massachusetts, Connecticut & Rhode Island'
  b.onclick = () => changeRegion(code)
  get('#regions').append(b)
  return { b, code }
})
function changeRegion(code: string) {
  region = code
  for (const pill of pills) pill.b.setAttribute('aria-pressed', String(code === pill.code))
  if (!map.hidden) focus(code)
  else filter(code)
}
changeRegion('')
for (const view of ['map', 'table']) {
  get('#show-' + view).onclick = () => {
    if ((view === 'map') === !map.hidden) return
    map.hidden = view !== 'map'
    table.hidden = !map.hidden
    get('#show-map').setAttribute('aria-pressed', String(!map.hidden))
    get('#show-table').setAttribute('aria-pressed', String(!table.hidden))
    if (map.hidden) filter(region)
    else focus(region, false)
  }
}
let current: AbortController | undefined
function navigate(path: string, replace = false) {
  if (route() !== path) {
    if (sandbox) {
      if (replace) location.replace(url(path))
      else location.hash = path
      return
    }
    history[replace ? 'replaceState' : 'pushState'](null, '', path)
  }
  void render()
}
async function render() {
  current?.abort()
  current = new AbortController()
  const { signal } = current
  const path = route()
  dialog.close()
  stage.replaceChildren()
  const mountain = mountains.find((m) => path === '/m/' + m.slug)
  const viewing = mountain?.status === 'live'
  site.hidden = viewing
  stage.hidden = !viewing
  site.classList.toggle('compact', path !== '/')
  document.title =
    (mountain ? mountain.name + ' 3D · ' : path === '/' ? '' : 'Ice Coast Explorer · ') + 'Open Ski Maps'
  window.scrollTo(0, 0)
  if (!viewing) {
    if (path !== '/' && path !== '/explore') {
      info(mountain)
      dialog.addEventListener(
        'close',
        () => {
          if (!signal.aborted) navigate('/explore', true)
        },
        { once: true },
      )
    }
    return
  }
  const back = () => navigate('/explore', true)
  stage.innerHTML = '<div class="loading"><button>← All Mountains</button><p></p></div>'
  stage.querySelector('button')!.onclick = back
  stage.querySelector('p')!.textContent = 'Drawing ' + mountain.name + '…'
  try {
    const [pack, viewer] = await Promise.all([loadMountainPack(mountain.slug), import('./viewer/main.js')])
    if (signal.aborted) return
    await viewer.mountSkiMap(stage, pack, {
      signal,
      live,
      back,
      switchTo: (slug: string) => navigate('/m/' + slug, true),
      nori,
    })
  } catch (error) {
    if (signal.aborted) return
    current.abort()
    stage.innerHTML =
      '<div class="loading"><button>← All Mountains</button><p>Terrain could not load. Reload to retry.</p></div>'
    stage.querySelector('button')!.onclick = back
    console.error(error)
  }
}
window.addEventListener(sandbox ? 'hashchange' : 'popstate', () => void render())
void render()
