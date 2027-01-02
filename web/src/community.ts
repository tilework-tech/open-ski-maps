import type { Community, CommunityState, NoteTarget, SharedNote } from '../../engine/index.js'
import { Trouble, type Accounts } from './auth'
import { disconnected } from './offline'
import { CATEGORIES, type Post, type Target, type Written } from './post'
import type { Cursor, PostStore } from './posts'

/** Notes that arrive at once. */
const PAGE = 30
/** The same day is asked for again after this long, in ms. */
const STALE = 60000

const NO_CONNECTION = 'Shared notes need a connection.'
const GONE = 'This note is gone.'
const THANKS = 'Thank you. We will look at it.'
/** What went wrong, for the visitor. Only our own words are fit to show. */
export const inWords = (error: unknown) =>
  error instanceof Trouble ? error.message : 'That did not work. Try again with a better signal.'

/** The forms, in post-ui.ts. Both wait until the visitor is done, and keep the text when `save` fails. */
export interface Dialogs {
  write(
    form: { about: string; day: string; old?: Written },
    save: (written: Written) => Promise<unknown>,
  ): Promise<void>
  report(save: (reason: string) => Promise<unknown>): Promise<void>
}
interface Parts {
  slug: string
  name: string
  signal: AbortSignal
  accounts: Accounts
  store(): Promise<PostStore>
  dialogs(): Promise<Dialogs>
  /** Goes to another page of the site. */
  open(path: string): void
  /** Runs the first request once the map has settled. */
  idle?(work: () => void): void
}
const whenIdle = (work: () => void) =>
  'requestIdleCallback' in window ? void requestIdleCallback(work, { timeout: 3000 }) : void setTimeout(work, 500)

/** Five decimals are about a meter, which is finer than any phone knows. */
const rounded = (coordinates: [number, number]) => coordinates.map((c) => Number(c.toFixed(5))) as [number, number]

/**
 * The shared notes of one map. Nothing is asked for before the engine shows a day, and then only once
 * the browser is idle, so that the map comes first. Ends with the signal.
 */
export function createCommunity({ slug, name, signal, accounts, store, dialogs, open, idle = whenIdle }: Parts) {
  const listeners = new Set<() => void>()
  let day: string | null = null,
    posts: Post[] = [],
    next: Cursor | undefined,
    busy = false,
    message = '',
    /** Counts the questions, so that a late answer cannot replace a newer one. */
    question = 0,
    askedAt = -Infinity,
    started = false

  function noteFrom(post: Post): SharedNote {
    const { id, handle, body, category, skiDate, createdAt, updatedAt, authorId } = post
    return {
      id,
      author: handle,
      body,
      category: CATEGORIES[category] ?? CATEGORIES.note,
      day: skiDate,
      createdAt,
      edited: updatedAt > createdAt,
      mine: authorId === accounts.person()?.uid,
      targetType: post.targetType,
      targetId: post.targetId,
      targetName: post.targetName,
      coordinates: post.coordinates,
    }
  }
  const describe = (): CommunityState => ({
    day,
    notes: posts.map(noteFrom),
    busy,
    more: !!next,
    message,
    person: accounts.person()?.handle ?? null,
    unverified: !!accounts.person()?.unverified,
  })
  let state = describe()
  function tell(news?: string) {
    if (signal.aborted) return
    if (news !== undefined) message = news
    state = describe()
    for (const listener of [...listeners]) listener()
  }
  const newest = (list: Post[]) => list.sort((a, b) => b.createdAt - a.createdAt)

  /** Reads the chosen day from its newest note on, or goes on after the last one. */
  async function load({ older = false, keep }: { older?: boolean; keep?: Post } = {}) {
    const mine = ++question
    if (disconnected()) {
      busy = false
      askedAt = -Infinity
      return tell(NO_CONNECTION)
    }
    busy = true
    tell('')
    try {
      const page = await (await store()).page({ mountain: slug, day: day ?? undefined }, older ? next : undefined, PAGE)
      if (mine !== question || signal.aborted) return
      const known = older ? posts : keep ? [keep] : []
      posts = newest([...known, ...page.posts.filter((p) => !known.some((k) => k.id === p.id))])
      next = page.next
      askedAt = Date.now()
      busy = false
      tell()
    } catch (error) {
      if (mine !== question || signal.aborted) return
      busy = false
      askedAt = -Infinity
      tell(inWords(error))
    }
  }
  function turnTo(other: string | null) {
    day = other
    posts = []
    next = undefined
  }
  function show(other: string | null) {
    if (other === day && started && Date.now() - askedAt < STALE) return
    if (other !== day) turnTo(other)
    if (started) return void load()
    started = true
    const mine = ++question
    busy = true
    tell('')
    // Another day or a link to a note can come first, and then asks at once.
    idle(() => {
      if (!signal.aborted && mine === question) void load()
    })
  }
  /** Runs something that the visitor asked for, and says it when it fails. */
  async function attempt(work: () => Promise<unknown>) {
    try {
      await work()
    } catch (error) {
      tell(inWords(error))
    }
  }
  const find = (id: string) => posts.find((p) => p.id === id)

  signal.addEventListener('abort', accounts.subscribe(() => tell()), { once: true })
  signal.addEventListener('abort', () => listeners.clear(), { once: true })
  window.addEventListener('online', () => started && askedAt === -Infinity && void load(), { signal })

  const community = {
    state: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    show,
    more: () => void (next && !busy && load({ older: true })),
    compose: (target: NoteTarget, on: string) =>
      attempt(async () => {
        const person = await accounts.require('post')
        if (!person) return
        const { targetType, targetId, targetName, coordinates } = target
        const about: Target = {
          targetType,
          ...(targetId && { targetId }),
          ...(targetName && { targetName }),
          ...(coordinates && { coordinates: rounded(coordinates) }),
        }
        const where = targetName ?? (targetType === 'pin' ? 'A place on the map' : '')
        const form = { about: [where, name].filter(Boolean).join(' · '), day: on }
        const { write } = await dialogs()
        if (signal.aborted) return
        await write(form, async (written) => {
          const made = await (await store()).create(person, { ...about, ...written, mountainSlug: slug, mountainName: name })
          started = true
          if (day !== null && day !== made.skiDate) {
            turnTo(made.skiDate)
            return load({ keep: made })
          }
          posts = newest([...posts.filter((p) => p.id !== made.id), made])
          tell('')
        })
      }),
    edit: (id: string) =>
      attempt(async () => {
        const old = find(id),
          person = old && (await accounts.require('post'))
        if (!old || !person) return
        const { write } = await dialogs()
        if (signal.aborted) return
        await write({ about: [old.targetName, name].filter(Boolean).join(' · '), day: old.skiDate, old }, async (written) => {
          const { body, category, skiDate } = written
          await (await store()).edit(person, id, { body, category, skiDate })
          const changed = { ...old, body, category, skiDate, updatedAt: Math.max(Date.now(), old.createdAt + 1) }
          posts = posts.flatMap((p) => (p.id !== id ? [p] : day === null || day === skiDate ? [changed] : []))
          tell('')
        })
      }),
    remove: (id: string) =>
      attempt(async () => {
        if (!(await accounts.require('delete'))) return
        await (await store()).remove(id)
        posts = posts.filter((p) => p.id !== id)
        tell('')
      }),
    report: (id: string) =>
      attempt(async () => {
        const person = await accounts.require('report')
        if (!person) return
        const { report } = await dialogs()
        if (signal.aborted) return
        await report(async (reason) => {
          await (await store()).report(person, id, reason)
          tell(THANKS)
        })
      }),
    account: () =>
      attempt(async () => {
        if (accounts.person()) open('/account')
        else await accounts.require('account')
      }),
    /** Asks for a confirmed email address, as posting does. */
    verify: () => attempt(() => accounts.require('post')),
    author: (handle: string) => open('/u/' + handle),
    /** Brings a note that a link names, with its day. Resolves to whether it is there. */
    async find(id: string): Promise<boolean> {
      started = true
      // This says that there is none, and asks again when it returns.
      if (disconnected()) return (await load(), false)
      const mine = ++question
      try {
        const post = await (await store()).get(id)
        if (mine !== question || signal.aborted) return false
        if (post?.mountainSlug === slug) {
          turnTo(post.skiDate)
          await load({ keep: post })
          return !!find(id)
        }
        await load()
        tell(GONE)
      } catch (error) {
        if (mine !== question || signal.aborted) return false
        busy = false
        tell(inWords(error))
      }
      return false
    },
  }
  return community satisfies Community
}
