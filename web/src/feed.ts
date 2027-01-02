import { Trouble, UNVERIFIED, type Accounts } from './auth'
import { inWords, type Dialogs } from './community'
import { CATEGORIES, dayOf, type Post } from './post'
import { postCard } from './post-ui'
import { findMountains } from './explorer'
import type { Cursor, PostStore, Search } from './posts'
import { broadRegions, findMountain, inPlace, regions, type Mountain } from './registry'
import { button, field, node, status } from './sheet'

/** Notes that a list shows at once, and how many pages it reads at most to find them. */
const SHOWN = 20,
  PAGE = 50,
  PAGES = 5

export interface Site {
  signal: AbortSignal
  accounts: Accounts
  store(): Promise<PostStore>
  dialogs: Dialogs
  /** The address behind a route, which differs in a sandbox. */
  href(path: string): string
}
interface Wanted {
  /** What the database filters. */
  search: Search
  /** What is filtered here, because the database has no index for it. */
  keep?(post: Post): boolean
  empty: string
}

/** A chronological list of posts with its buttons. `show` starts it again with another question. */
export function postList({ signal, accounts, store, dialogs, href }: Site) {
  const el = node('div', '', 'posts'),
    list = node('div', '', 'list'),
    news = status(),
    older = button('Show older notes', () => void read())
  let wanted: Wanted | undefined,
    next: Cursor | undefined,
    /** Posts that were read, but did not fit on the page. */
    spare: Post[] = [],
    found: Post[] = [],
    question = 0
  older.className = 'older'
  older.hidden = true
  el.append(list, news, older)

  function card(post: Post): HTMLElement {
    const made = postCard(post, {
      mine: post.authorId === accounts.person()?.uid,
      href,
      async edit(written) {
        const person = await accounts.require('post')
        // The form keeps the text when this fails.
        if (!person) throw new Trouble(accounts.person()?.unverified ? UNVERIFIED : 'Sign in to save your note.')
        await (await store()).edit(person, post.id, written)
      },
      async remove() {
        if (!(await accounts.require('delete'))) throw new Trouble('Sign in to delete your note.')
        await (await store()).remove(post.id)
        found = found.filter((p) => p !== post)
        made.remove()
        if (!found.length && !next) news.textContent = wanted!.empty
      },
      report: () =>
        void (async () => {
          const person = await accounts.require('report')
          if (!person || signal.aborted) return
          await dialogs.report(async (reason) => {
            await (await store()).report(person, post.id, reason)
            news.textContent = 'Thank you. We will look at it.'
          })
        })().catch((error) => (news.textContent = inWords(error))),
    })
    return made
  }
  async function read() {
    const mine = ++question,
      { search, keep, empty } = wanted!
    older.hidden = true
    news.textContent = 'Loading notes…'
    try {
      const posts = await store(),
        more = spare
      let pages = 0
      // Filters that only work here can skip a lot, so a read has an end.
      while (more.length < SHOWN && pages++ < PAGES && (next || !started)) {
        const page = await posts.page(search, next, keep ? PAGE : SHOWN)
        if (mine !== question || signal.aborted) return
        started = true
        next = page.next
        more.push(...(keep ? page.posts.filter(keep) : page.posts))
      }
      const shown = more.slice(0, SHOWN)
      spare = more.slice(SHOWN)
      found.push(...shown)
      list.append(...shown.map(card))
      older.hidden = !spare.length && !next
      older.textContent = shown.length ? 'Show older notes' : 'Look further back'
      news.textContent = found.length ? '' : next ? 'Nothing among the newest notes.' : empty
    } catch (error) {
      if (mine !== question || signal.aborted) return
      news.textContent = inWords(error)
      older.textContent = 'Try again'
      older.hidden = false
    }
  }
  let started = false
  const stop = accounts.onOther(() => list.replaceChildren(...found.map(card)))
  signal.addEventListener('abort', stop, { once: true })
  return {
    el,
    show(question: Wanted) {
      wanted = question
      next = undefined
      spare = []
      found = []
      started = false
      list.replaceChildren()
      return read()
    },
  }
}

/** Every note of everybody, newest first, with its filters. */
export function feedPage(host: HTMLElement, site: Site, mountains: Mountain[]) {
  const mountain = node('input'),
    names = node('datalist'),
    region = node('select'),
    category = node('select'),
    day = node('input'),
    clear = button('Clear filters', () => {
      for (const input of [mountain, region, category, day]) input.value = ''
      change()
    }),
    filters = node('div', '', 'filters'),
    list = postList(site)
  const option = (text: string, value: string) => {
    const o = node('option', text)
    o.value = value
    return o
  }
  // A few mountains share a name, so each comes with its state.
  const nameOf = (m: Mountain) => `${m.name}, ${m.state}`,
    byName = new Map(mountains.map((m) => [nameOf(m).toLowerCase(), m]))
  names.id = 'feed-mountains'
  names.append(...mountains.map((m) => option('', nameOf(m))))
  mountain.setAttribute('list', names.id)
  Object.assign(mountain, { type: 'text', placeholder: 'All mountains', autocomplete: 'off', spellcheck: false })
  region.append(
    option('All regions', ''),
    ...Object.entries(broadRegions).map(([name, codes]) => {
      const group = node('optgroup')
      group.label = name
      if (codes.length > 1) group.append(option('All ' + name, name))
      group.append(...codes.map((code) => option(regions[code], code)))
      return group
    }),
  )
  category.append(option('All categories', ''), ...Object.entries(CATEGORIES).map(([value, name]) => option(name, value)))
  Object.assign(day, { type: 'date', max: dayOf(Date.now()) })
  let before = ''
  function change() {
    const m = byName.get(mountain.value.trim().toLowerCase()),
      wrong = !!mountain.value.trim() && !m
    mountain.setAttribute('aria-invalid', String(wrong))
    const now = JSON.stringify([m?.slug, wrong, region.value, category.value, day.value])
    if (now === before) return
    before = now
    clear.hidden = ![mountain, region, category, day].some((input) => input.value)
    // Until the name is complete, the list stays as it is.
    if (wrong) return
    const place = region.value,
      kind = category.value,
      on = day.value || undefined
    // One filter goes to the database, or a mountain with its day.
    const search: Search = m ? { mountain: m.slug, day: on } : on ? { day: on } : kind ? { category: kind } : {}
    const keep = (post: Post) => {
      const home = findMountain(post.mountainSlug)
      return (!kind || post.category === kind) && (!place || (!!home && inPlace(home, place)))
    }
    void list.show({
      search,
      keep: place || (kind && !search.category) ? keep : undefined,
      empty: clear.hidden ? 'No shared notes yet. Open a mountain and post the first one.' : 'No shared notes match these filters.',
    })
  }
  for (const input of [region, category, day]) input.onchange = change
  mountain.oninput = change
  // Whoever types only a part means the best match.
  mountain.onchange = () => {
    const typed = mountain.value.trim()
    if (typed && !byName.has(typed.toLowerCase())) {
      const { here } = findMountains(mountains, typed)
      if (here.length) mountain.value = nameOf(here[0])
    }
    change()
  }
  filters.append(field('Mountain', mountain), names, field('Region', region), field('Category', category), field('Day', day), clear)
  host.replaceChildren(
    node('h1', 'Feed'),
    node('p', 'Notes from skiers on every mountain, newest first. People wrote them, and nobody checked them.', 'lead'),
    filters,
    list.el,
  )
  change()
}

/** Everything that one person shared, newest first. */
export async function profilePage(host: HTMLElement, site: Site, handle: string) {
  const list = postList(site),
    news = status()
  host.replaceChildren(node('h1', '@' + handle), news, list.el)
  const own = site.accounts.person()?.handle === handle
  if (own) {
    const link = node('a', 'Account settings', 'settings')
    link.href = site.href('/account')
    link.dataset.route = '/account'
    news.before(link)
  }
  news.textContent = 'Loading notes…'
  try {
    const author = await (await site.store()).author(handle)
    if (site.signal.aborted) return
    news.textContent = author ? '' : 'Nobody has this username.'
    if (author) await list.show({ search: { author }, empty: own ? 'You have not shared a note yet.' : `@${handle} has not shared a note yet.` })
  } catch (error) {
    news.textContent = inWords(error)
  }
}
