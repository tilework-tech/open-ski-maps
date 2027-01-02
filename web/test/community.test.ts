// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { needsEmail, type Accounts, type Person, type Reason } from '../src/auth'
import { createCommunity, type Dialogs } from '../src/community'
import type { Draft, Post, PostStore, Search, Written } from '../src/posts'

// A database in memory with the order, the filters and the pages of the real one. The real one has its
// own tests in test/accounts.
const ada = { uid: 'u1', handle: 'ada_skis' },
  TODAY = '2027-01-02',
  YESTERDAY = '2027-01-01'
let posts: Post[], reports: [string, string, string][], online: boolean, reads: number, clock: number
let person: Person | undefined, signsIn: () => Promise<Person | undefined>
let listeners: Set<() => void>
let open: AbortController[]

const post = (change: Partial<Post> = {}): Post => ({
  id: 'p' + ++clock,
  authorId: 'u2',
  handle: 'bo_skis',
  mountainSlug: 'testberg',
  mountainName: 'Testberg',
  skiDate: TODAY,
  body: 'Soft.',
  category: 'powder',
  targetType: 'mountain',
  createdAt: clock,
  updatedAt: clock,
  ...change,
})
const needed = () => {
  if (!online) throw new TypeError('Failed to fetch')
}
const store = {
  async page({ mountain, day }: Search, after?: unknown, size = 20) {
    needed()
    reads++
    const all = posts
      .filter((p) => p.mountainSlug === mountain && (!day || p.skiDate === day))
      .sort((a, b) => b.createdAt - a.createdAt)
    const from = after ? all.indexOf(after as Post) + 1 : 0,
      page = all.slice(from, from + size)
    return { posts: page.map((p) => ({ ...p })), next: page.length === size ? page.at(-1) : undefined }
  },
  async get(id: string) {
    needed()
    return posts.find((p) => p.id === id)
  },
  async create({ uid, handle }: Person, draft: Draft) {
    needed()
    const made = post({ ...draft, authorId: uid, handle })
    posts.push(made)
    return made
  },
  async edit(_: Person, id: string, written: Written) {
    needed()
    Object.assign(posts.find((p) => p.id === id)!, written, { updatedAt: ++clock })
  },
  async remove(id: string) {
    needed()
    posts = posts.filter((p) => p.id !== id)
  },
  async report({ uid }: Person, id: string, reason: string) {
    reports.push([uid, id, reason])
  },
} as unknown as PostStore

/** The forms, filled in by the test. */
let filled: Partial<Written>, asked: Parameters<Dialogs['write']>[0][], refused: unknown[]
const dialogs: Dialogs = {
  async write(about, save) {
    asked.push(about)
    await save({ body: 'New.', category: 'note', skiDate: about.day, ...about.old, ...filled }).catch((e) => refused.push(e))
  },
  report: async (save) => void (await save('spam')),
}
beforeEach(() => {
  posts = []
  reports = []
  online = true
  reads = clock = 0
  person = undefined
  signsIn = async () => ada
  listeners = new Set()
  open = []
  filled = {}
  asked = []
  refused = []
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => online })
})
afterEach(() => {
  for (const controller of open) controller.abort()
  vi.useRealTimers()
})
function visit({ idle = (work: () => void) => work(), forms = async () => dialogs } = {}) {
  const controller = new AbortController(),
    opened: string[] = []
  open.push(controller)
  const accounts = {
    person: () => person,
    subscribe: (listener: () => void) => (listeners.add(listener), () => listeners.delete(listener)),
    async require(reason: Reason) {
      if (person && !(person.unverified && needsEmail(reason))) return person
      const next = await signsIn()
      if (next) person = next
      for (const listener of listeners) listener()
      return next
    },
  } as unknown as Accounts
  const community = createCommunity({
    slug: 'testberg',
    name: 'Testberg',
    signal: controller.signal,
    accounts,
    store: async () => store,
    dialogs: forms,
    open: (path) => opened.push(path),
    idle,
  })
  return { community, opened, close: () => controller.abort(), bodies: () => community.state().notes.map((n) => n.body) }
}
const settled = (community: ReturnType<typeof createCommunity>) => vi.waitFor(() => expect(community.state().busy).toBe(false))

test('a day shows its notes, and all days show every note, newest first', async () => {
  posts = [post({ body: 'old', skiDate: YESTERDAY }), post({ body: 'first' }), post({ body: 'second' }), post({ body: 'else', mountainSlug: 'otherberg' })]
  const { community, bodies } = visit()
  expect(reads).toBe(0)
  community.show(TODAY)
  expect(community.state().busy).toBe(true)
  await settled(community)
  expect(bodies()).toEqual(['second', 'first'])
  community.show(null)
  await settled(community)
  expect(bodies()).toEqual(['second', 'first', 'old'])
  expect(community.state()).toMatchObject({ day: null, more: false, message: '' })
})
test('the map hears that an email address is not confirmed, and can ask for it', async () => {
  const { community } = visit()
  expect(community.state().unverified).toBe(false)
  person = { ...ada, unverified: true }
  for (const listener of listeners) listener()
  expect(community.state()).toMatchObject({ person: 'ada_skis', unverified: true })
  await community.verify()
  expect(community.state()).toMatchObject({ person: 'ada_skis', unverified: false })
})
test('an author whose address is not confirmed can still delete a note', async () => {
  person = { ...ada, unverified: true }
  signsIn = async () => undefined
  posts = [post({ id: 'mine', authorId: 'u1' })]
  const { community, bodies } = visit()
  community.show(TODAY)
  await settled(community)
  await community.edit('mine')
  expect(asked).toEqual([])
  await community.remove('mine')
  expect(bodies()).toEqual([])
  expect(posts).toEqual([])
})
test('older notes come page by page', async () => {
  posts = Array.from({ length: 35 }, (_, i) => post({ body: String(i) }))
  const { community, bodies } = visit()
  community.show(TODAY)
  await settled(community)
  expect(community.state().more).toBe(true)
  const first = bodies().length
  community.more()
  await vi.waitFor(() => expect(bodies().length).toBeGreaterThan(first))
  expect(bodies()).toEqual(Array.from({ length: 35 }, (_, i) => String(34 - i)))
  expect(community.state().more).toBe(false)
})
test('a slow answer for one day never shows on another', async () => {
  posts = [post({ body: 'today' }), post({ body: 'yesterday', skiDate: YESTERDAY })]
  let answer = () => {}
  const { page } = store
  const slow = vi.spyOn(store, 'page').mockImplementationOnce(async (...question) => {
    await new Promise<void>((resolve) => (answer = resolve))
    return page(...question)
  })
  const { community, bodies } = visit()
  community.show(TODAY)
  await vi.waitFor(() => expect(slow).toHaveBeenCalled())
  community.show(YESTERDAY)
  await settled(community)
  answer()
  await new Promise((r) => setTimeout(r, 5))
  expect(bodies()).toEqual(['yesterday'])
  slow.mockRestore()
})
test('the same day is asked for again only after a minute', async () => {
  const { community, bodies } = visit()
  community.show(TODAY)
  await settled(community)
  posts = [post({ body: 'news' })]
  community.show(TODAY)
  await new Promise((r) => setTimeout(r, 5))
  expect(reads).toBe(1)
  const later = Date.now() + 61000
  vi.spyOn(Date, 'now').mockReturnValue(later)
  community.show(TODAY)
  await vi.waitFor(() => expect(bodies()).toEqual(['news']))
  vi.restoreAllMocks()
})
test('without a connection the map says so, and the notes come when it returns', async () => {
  posts = [post()]
  online = false
  const { community, bodies } = visit()
  community.show(TODAY)
  await settled(community)
  expect(community.state().message).toMatch(/connection/)
  expect(reads).toBe(0)
  online = true
  window.dispatchEvent(new Event('online'))
  await vi.waitFor(() => expect(bodies()).toEqual(['Soft.']))
  expect(community.state().message).toBe('')
})
test('posting asks for an account, then shows the note at once as the visitor’s own', async () => {
  const { community, bodies } = visit()
  community.show(TODAY)
  await settled(community)
  await community.compose({ targetType: 'lift', targetId: 'l1', targetName: 'Bubble' }, TODAY)
  expect(bodies()).toEqual(['New.'])
  expect(community.state().notes[0]).toMatchObject({ mine: true, author: 'ada_skis', targetName: 'Bubble', category: 'Note' })
  expect(community.state().person).toBe('ada_skis')
  expect(posts[0]).toMatchObject({ mountainSlug: 'testberg', mountainName: 'Testberg', targetType: 'lift', targetId: 'l1', skiDate: TODAY })
  expect(asked[0].about).toBe('Bubble · Testberg')
})
test('without an account there is no form and no post', async () => {
  signsIn = async () => undefined
  const { community } = visit()
  await community.compose({ targetType: 'mountain' }, TODAY)
  expect(asked).toEqual([])
  expect(posts).toEqual([])
})
test('a note about another day brings the map to that day', async () => {
  const { community, bodies } = visit()
  community.show(TODAY)
  await settled(community)
  filled = { skiDate: YESTERDAY }
  await community.compose({ targetType: 'mountain' }, TODAY)
  await settled(community)
  expect(community.state().day).toBe(YESTERDAY)
  expect(bodies()).toEqual(['New.'])
})
test('a pin keeps only as much of its place as a phone can know', async () => {
  const { community } = visit()
  await community.compose({ targetType: 'pin', coordinates: [43.123456789, -72.987654321] }, TODAY)
  expect(posts[0].coordinates).toEqual([43.12346, -72.98765])
})
test('the author edits and deletes, and the map follows', async () => {
  person = ada
  posts = [post({ id: 'mine', authorId: 'u1', handle: 'ada_skis' }), post({ body: 'Bo' })]
  const { community, bodies } = visit()
  community.show(TODAY)
  await settled(community)
  expect(community.state().notes.map((n) => n.mine)).toEqual([false, true])
  filled = { body: 'Firmer.' }
  await community.edit('mine')
  expect(asked[0].old).toMatchObject({ body: 'Soft.', category: 'powder' })
  expect(bodies()).toEqual(['Bo', 'Firmer.'])
  expect(community.state().notes[1].edited).toBe(true)
  await community.remove('mine')
  expect(bodies()).toEqual(['Bo'])
  expect(posts).toHaveLength(1)
})
test('a delete that fails says so and keeps the note', async () => {
  person = ada
  posts = [post({ id: 'mine', authorId: 'u1' })]
  const { community, bodies } = visit()
  community.show(TODAY)
  await settled(community)
  online = false
  await community.remove('mine')
  expect(community.state().message).toMatch(/signal/)
  expect(bodies()).toHaveLength(1)
})
test('signing out takes the buttons of the author away', async () => {
  person = ada
  posts = [post({ authorId: 'u1' })]
  const { community } = visit()
  community.show(TODAY)
  await settled(community)
  person = undefined
  let heard = 0
  community.subscribe(() => heard++)
  for (const listener of listeners) listener()
  expect(heard).toBe(1)
  expect(community.state()).toMatchObject({ person: null, notes: [{ mine: false }] })
})
test('a report goes out in the name of whoever is signed in', async () => {
  posts = [post({ id: 'bad' })]
  const { community } = visit()
  community.show(TODAY)
  await settled(community)
  await community.report('bad')
  expect(reports).toEqual([['u1', 'bad', 'spam']])
  expect(community.state().message).toMatch(/Thank you/)
})
test('a link to a note brings its day, even when the day has many newer notes', async () => {
  posts = [post({ id: 'linked', skiDate: YESTERDAY, body: 'linked' }), ...Array.from({ length: 40 }, () => post({ skiDate: YESTERDAY }))]
  const { community } = visit()
  community.show(TODAY)
  expect(await community.find('linked')).toBe(true)
  expect(community.state().day).toBe(YESTERDAY)
  expect(community.state().notes.some((n) => n.id === 'linked')).toBe(true)
  // The older notes still come once each.
  community.more()
  await vi.waitFor(() => expect(community.state().more).toBe(false))
  const ids = community.state().notes.map((n) => n.id)
  expect(new Set(ids).size).toBe(41)
  expect(ids).toHaveLength(41)
})
test('a link wins over the first look at today, which waits for an idle browser', async () => {
  posts = [post({ id: 'linked', skiDate: YESTERDAY }), post()]
  let rest = () => {}
  const { community } = visit({ idle: (work) => (rest = work) })
  community.show(TODAY)
  const found = community.find('linked')
  rest()
  expect(await found).toBe(true)
  expect(community.state().day).toBe(YESTERDAY)
  expect(community.state().notes.map((n) => n.id)).toEqual(['linked'])
})
test('a link to a note that is gone, or is about another mountain, says so', async () => {
  posts = [post({ id: 'other', mountainSlug: 'otherberg' })]
  const { community } = visit()
  for (const id of ['gone', 'other']) {
    expect(await community.find(id)).toBe(false)
    expect(community.state().message).toMatch(/gone/)
  }
})
test('a link without a connection does not leave the map waiting, and the notes come when it returns', async () => {
  posts = [post({ body: 'today' })]
  online = false
  const { community, bodies } = visit({ idle: () => {} })
  community.show(TODAY)
  expect(await community.find('linked')).toBe(false)
  expect(community.state()).toMatchObject({ busy: false, day: TODAY })
  expect(community.state().message).toMatch(/connection/)
  online = true
  window.dispatchEvent(new Event('online'))
  await vi.waitFor(() => expect(bodies()).toEqual(['today']))
})
test('no form opens after the visitor left the map', async () => {
  person = ada
  let bring = () => {}
  const { community, close } = visit({ forms: () => new Promise((resolve) => (bring = () => resolve(dialogs))) })
  const composing = community.compose({ targetType: 'mountain' }, TODAY)
  await new Promise((r) => setTimeout(r))
  close()
  bring()
  await composing
  expect(asked).toEqual([])
})
test('the account and the authors have pages of their own', async () => {
  const { community, opened } = visit()
  // Signing in leaves the visitor on the map.
  await community.account()
  expect(opened).toEqual([])
  expect(community.state().person).toBe('ada_skis')
  await community.account()
  community.author('bo_skis')
  expect(opened).toEqual(['/account', '/u/bo_skis'])
})
test('leaving the map ends everything', async () => {
  const { community, close } = visit()
  let heard = 0
  community.subscribe(() => heard++)
  community.show(TODAY)
  close()
  const before = heard
  await new Promise((r) => setTimeout(r, 10))
  window.dispatchEvent(new Event('online'))
  expect(heard).toBe(before)
  expect(listeners.size).toBe(0)
})
