import { startAnalytics } from './analytics'
import { MountainRegistry as mountains, broadRegions, findMountain, inPlace, openPack, regions, type Mountain } from './registry'
import { atlas } from './atlas'
import { createAccounts, gatedCopy, settingsFrom } from './auth'
import { createCommunity } from './community'
import { directory, feet, badge } from './directory'
import { findMountains, searcher } from './explorer'
import { icon } from './icons'
import { createGroup, invitation } from './group'
import { keepLayers, savedLayers } from './layers'
import { keepLive, readOpenToday } from './live-ops'
import { SITE, mountainTitle } from './meta'
import { disconnected, startOffline } from './offline'
import { savedMaps } from './saved'
import { searchBox } from './search'
import { readVillage } from './village'
import sizes from 'virtual:pack-sizes'

const analytics = startAnalytics({
  key: import.meta.env.VITE_POSTHOG_KEY,
  host: import.meta.env.VITE_POSTHOG_HOST,
})
const keeper = startOffline()
const get = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const site = get('#site'),
  stage = get('#stage'),
  map = get('#atlas'),
  table = get('#directory')
const dialog = get<HTMLDialogElement>('#site dialog')
const sandbox = import.meta.env.MODE === 'artifact'
const nori = (globalThis as typeof globalThis & { nori?: { open: (url: string) => void } }).nori
const url = (path: string) => (sandbox ? '#' + path : path)
/** The public Firebase settings of this build. Without them there are no accounts, and nothing asks for one. */
const firebase = sandbox ? undefined : settingsFrom(import.meta.env)
const accounts =
  firebase &&
  createAccounts({
    load: async () => (await import('./account-service')).startAccounts(firebase),
    ask: async (reason, accounts) => (await import('./account-ui')).askToSignIn(reason, accounts),
  })
type Posts = import('./posts').PostStore
let posts: Promise<Posts> | undefined
/** The shared notes. The first page that shows some loads the database. */
const openPosts = () =>
  (posts ??= import('./posts')
    .then(({ startPosts }) => startPosts(firebase!))
    .catch((error) => {
      posts = undefined
      throw error
    }))
const openDialogs = () => import('./post-ui')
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
if (accounts) {
  const link = get('#account'),
    label = link.querySelector('span')!
  const name = () => {
    const handle = accounts.person()?.handle
    label.textContent = handle ? '@' + handle : 'Sign in'
    // On a phone, the link is only an icon.
    link.setAttribute('aria-label', handle ? `Your account, @${handle}` : 'Sign in')
  }
  accounts.subscribe(name)
  name()
  site.classList.add('social')
  for (const a of site.querySelectorAll<HTMLElement>('nav [hidden]')) a.hidden = false
}
/** The feed, the account and the pages of people stand in place of the explorer. */
const explorer = get('#site > main'),
  page = document.createElement('main')
page.id = 'page'
page.className = 'wrap'
page.hidden = true
explorer.after(page)
/** What draws the page at an address, and its title. Undefined for all other addresses. */
function pageAt(path: string) {
  const handle = path.match(/^\/u\/([a-z0-9_]{3,20})$/)?.[1]
  if (!accounts || !(handle || path === '/feed' || path === '/account')) return undefined
  const draw = async (signal: AbortSignal) => {
    const [{ feedPage, profilePage }, { accountPage }, dialogs] = await Promise.all([import('./feed'), import('./account-ui'), openDialogs()])
    if (signal.aborted) return
    const parts = { signal, accounts, store: openPosts, dialogs, href: url }
    if (handle) await profilePage(page, parts, handle)
    else if (path === '/feed') feedPage(page, parts, mountains)
    else await accountPage(page, parts)
  }
  return { title: handle ? '@' + handle : path === '/feed' ? 'Feed' : 'Your account', draw }
}
const live = mountains.filter((m) => m.status === 'live')
const here = live.filter((m) => !m.opens).sort((a, b) => a.name.localeCompare(b.name))
get('#stats').innerHTML =
  `<span>${icon('mountain')}<b>${mountains.length}</b> mountains</span><span>${icon('map')}<b>${Object.keys(regions).length}</b> regions</span>`

function info(m?: Mountain) {
  const box = get('#details')
  box.innerHTML = m
    ? `${badge(m)}<h2 id="detail-title"></h2><p>${m.area}</p>
 <div class="facts"><span><b>${feet(m)}</b>Vertical</span><span><b>${m.trails}</b>Trails</span><span><b>${m.lifts}</b>Lifts</span></div>
 ${
   m.opens
     ? `<p>This 3D map is in another preview. Open it, then choose the mountain there.</p>
 <a class="primary" href="">Open the 3D map ${icon('external')}</a>`
     : `<p>The 3D map is in development. Help document trails, lifts and local access.</p>
 <a class="primary" data-cta="contribute" href="https://github.com/tilework-tech/open-ski-maps">Contribute on GitHub ${icon('external')}</a>`
 }`
    : '<h2 id="detail-title">Mountain not found</h2><p>Choose a mountain from the explorer.</p>'
  if (m) box.querySelector('h2')!.textContent = m.name
  if (m?.opens) box.querySelector<HTMLAnchorElement>('.primary')!.href = m.opens
  dialog.showModal()
}
dialog.querySelector('button')!.onclick = () => dialog.close()
dialog.onclick = (e) => {
  if (e.target === dialog) dialog.close()
}
function choose(m: Mountain) {
  if (here.includes(m)) navigate('/m/' + m.slug)
  else info(m)
}
const pins = atlas(map, choose, changeRegion, keeper)
// The sandbox has no network.
const openToday = sandbox ? undefined : async () => (disconnected() ? undefined : readOpenToday())
const filter = directory(table, choose, resetAll, keeper, openToday)
if (keeper) savedMaps({ keeper, opener: get('#offline-maps'), dialog, box: get('#details'), find: findMountain, open: choose })
/** What the engine asks from other sites would only fill the log with errors when there is no connection. */
const reach: typeof fetch = async (input, init) => {
  if (disconnected() && new URL(String(input), location.href).origin !== location.origin) throw new TypeError('No connection')
  return fetch(input, init)
}
/** What the explorer shows: the code of a state or the name of a broad region, and the search. */
let region = '',
  query = ''
const search = searchBox({
  root: get('#find'),
  // The rows of the table are its results.
  find: (q) => (map.hidden ? undefined : findMountains(mountains, q, region)),
  change(q) {
    query = q
    count()
    if (map.hidden) filter(region, query)
    else pins.search(query)
  },
  choose,
})
/** Says how many mountains a region or a search leaves. The element stays, because screen readers announce only its changes. */
function count() {
  const matches = searcher(query),
    n = live.filter((m) => inPlace(m, region) && matches(m) !== undefined).length
  get('#live-count').innerHTML = n === live.length ? '' : `<b>${n}</b> ${n === 1 ? 'mountain' : 'mountains'}`
}
function pill(place: string, text: string) {
  const b = document.createElement('button')
  b.textContent = text
  if (!place) b.setAttribute('aria-label', 'All regions')
  if (place === 'NY') b.title = 'Adirondacks & Catskills'
  b.onclick = () => changeRegion(place)
  return { b, place }
}
const broad = [pill('', 'All'), ...Object.keys(broadRegions).map((name) => pill(name, name))]
get('#regions').append(...broad.map(({ b }) => b))
let states: typeof broad = [],
  opened = ''
/** Chooses a state, a broad region or everything, and shows the states around the choice. */
function changeRegion(place: string) {
  region = place
  const around = mountains.find((m) => place && inPlace(m, place))?.broad ?? ''
  if (around !== opened) {
    opened = around
    const codes = broadRegions[around] ?? []
    // A region that stands alone has the name of its only part.
    states = codes.some((code) => regions[code] !== around)
      ? [pill(around, 'All ' + around), ...codes.map((code) => pill(code, regions[code]))]
      : []
    get('#states').replaceChildren(...states.map(({ b }) => b))
    get('#states').hidden = !states.length
  }
  for (const { b, place } of broad) b.setAttribute('aria-pressed', String(place === around))
  for (const { b, place } of states) b.setAttribute('aria-pressed', String(place === region))
  count()
  search.refresh()
  if (!map.hidden) pins.focus(region)
  else filter(region, query)
}
function resetAll() {
  search.reset()
  changeRegion('')
}
changeRegion('')
for (const view of ['map', 'table']) {
  get('#show-' + view).onclick = () => {
    if ((view === 'map') === !map.hidden) return
    map.hidden = view !== 'map'
    table.hidden = !map.hidden
    get('#show-map').setAttribute('aria-pressed', String(!map.hidden))
    get('#show-table').setAttribute('aria-pressed', String(!table.hidden))
    search.refresh()
    if (map.hidden) filter(region, query)
    else {
      pins.search(query)
      pins.focus(region, false)
    }
  }
}
let current: AbortController | undefined
/** The shared note that the address names. */
const linkedNote = () => new URLSearchParams(location.search).get('note')?.match(/^[\w-]{1,80}$/)?.[0]
function navigate(path: string, replace = false) {
  if (route() !== path) {
    if (sandbox) {
      if (replace) location.replace(url(path))
      else location.hash = path
      return
    }
    // An invitation goes on to another mountain, but not to the explorer.
    history[replace ? 'replaceState' : 'pushState'](null, '', path + (path.startsWith('/m/') ? invitation() : ''))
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
  const address = path.match(/^\/m\/([a-z0-9-]+)$/)?.[1]
  const mountain = address ? findMountain(address) : undefined
  const note = linkedNote()
  if (mountain && mountain.slug !== address) {
    navigate('/m/' + mountain.slug + (note ? '?note=' + note : ''), true)
    return
  }
  const viewing = mountain && here.includes(mountain)
  site.hidden = !!viewing
  stage.hidden = !viewing
  site.classList.toggle('compact', path !== '/')
  const other = mountain ? undefined : pageAt(path)
  explorer.hidden = !!other
  page.hidden = !other
  page.replaceChildren()
  document.title = mountain
    ? mountainTitle(mountain.name)
    : (other ? other.title + ' · ' : path === '/' ? '' : 'Mountain Explorer · ') + 'Open Ski Maps'
  get<HTMLLinkElement>('link[rel=canonical]').href = SITE + (mountain ? '/m/' + mountain.slug : other ? path : '/')
  window.scrollTo(0, 0)
  if (other) {
    page.textContent = 'Loading…'
    try {
      await other.draw(signal)
    } catch (error) {
      if (signal.aborted) return
      page.textContent = 'This page needs a connection. Try again with a better signal.'
      console.error(error)
    }
    return
  }
  if (!viewing) {
    // The counts in the table may have ended while a map was open.
    if (!table.hidden) filter(region, query)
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
  const loading = document.createElement('div')
  loading.className = 'loading'
  loading.innerHTML = '<button>← All Mountains</button><p role="status"></p>'
  loading.querySelector('button')!.onclick = back
  loading.querySelector('p')!.textContent = 'Drawing ' + mountain.name + '…'
  const canvas = document.createElement('div')
  canvas.className = 'map'
  stage.replaceChildren(canvas, loading)
  /** Says why there is no map, and leaves the ways out. */
  function stop(reason: string, again: () => void) {
    const message = loading.querySelector('p')!,
      retry = document.createElement('button')
    message.role = 'alert'
    message.textContent = reason
    retry.textContent = 'Try again'
    retry.onclick = again
    loading.append(retry)
  }
  const { slug } = mountain
  const redraw = () => {
    void render()
    stage.querySelector('button')?.focus()
  }
  /** After a deploy, a page that was open for long asks for scripts that this device never had. */
  let outdated = false
  try {
    const [source, { mountSkiMap }] = await Promise.all([
      openPack(slug),
      import('../../engine/index.js').catch((error) => {
        outdated = true
        throw error
      }),
    ])
    const published = typeof source === 'string' ? source : undefined
    const pack = keeper && published ? await keeper.folder(slug, published) : source
    if (signal.aborted) return
    if (!pack) {
      stop(mountain.name + ' is not saved on this device. Connect to the internet to open it.', redraw)
      window.addEventListener('online', () => void render(), { signal, once: true })
      return
    }
    const savedWeather = await keeper?.recall(slug, 'weather')
    // Aborting the signal removes the map and frees its graphics memory.
    if (signal.aborted) return
    const copy = published ? keeper?.copy(slug, published, sizes[slug]) : undefined
    let drawn = () => {}
    const drawing = new Promise<void>((resolve) => (drawn = resolve))
    const community =
      accounts &&
      createCommunity({ slug, name: mountain.name, signal, accounts, store: openPosts, dialogs: openDialogs, open: (path) => navigate(path) })
    const map = mountSkiMap(canvas, pack, {
      signal,
      mountains: here,
      onMountain: (slug) => navigate('/m/' + slug, true),
      home: url('/explore'),
      onHome: back,
      // The sandbox has no network, so its maps keep their dated snapshots.
      liveWeather: !sandbox && import.meta.env.VITE_LIVE_WEATHER !== 'false',
      weatherFeed: import.meta.env.VITE_WEATHER_FEED || undefined,
      avalanche: !sandbox,
      savedWeather,
      savedLayers: savedLayers(),
      onLayers: keepLayers,
      onWeather: (report) => void keeper?.note(slug, 'weather', report),
      offline: copy && accounts ? gatedCopy(copy, accounts) : copy,
      fetch: reach,
      openLink: sandbox && nori ? (link) => nori.open(link) : undefined,
      group: sandbox
        ? undefined
        : createGroup({
            slug,
            signal,
            account: accounts && {
              require: async () => !!(await accounts.require('group')), 
              // Whoever goes on with a group after a reload gets the map first, and then the sign-in.
              token: () => drawing.then(accounts.token),
            },
          }),
      community,
      village: sandbox ? undefined : (signal) => readVillage(slug, signal),
      onInterest: sandbox ? undefined : ({ slug }) => analytics.track('live_updates_requested', { mountain: slug }),
    })
    if (!sandbox)
      keepLive(map, slug, signal, {
        recall: async () => (await keeper?.recall(slug, 'ops'))?.value,
        note: (status) => void keeper?.note(slug, 'ops', status),
      })
    await map.ready
    drawn()
    // The sandbox has no network, so its maps have no status to wait for.
    if (sandbox) map.operations(null)
    loading.remove()
    keeper?.begin()
    if (note && (await community?.find(note)) && !signal.aborted) map.select(note)
  } catch (error) {
    if (signal.aborted) return
    current.abort()
    stop(mountain.name + ' could not load.', outdated ? () => location.reload() : redraw)
    console.error(error)
  }
}
window.addEventListener(sandbox ? 'hashchange' : 'popstate', () => void render())
void render()
