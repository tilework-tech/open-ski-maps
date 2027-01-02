import type { Group, GroupMember, GroupState } from '../../engine/index.js'
import { UNVERIFIED } from './auth'
import { disconnected } from './offline'

/** Friends see each other move about this often, in ms. */
const PACE = 13000
/** A request that takes longer than this has no signal. */
const PATIENCE = 10000
/** A phone that has found no new position for this long is asked again. */
const QUIET_GPS = 60000
/** The service takes no position that is as old as this. */
const TOO_OLD = 30 * 60000
const API = '/api/group/rooms'
const STORED = 'openskimaps.group'
const COLORS = ['#ff5d73', '#ffc247', '#4cc9f0', '#b388ff', '#5be49b', '#ff8fd8', '#8ea6ff', '#ff9f5a', '#d6f05a', '#4fe0d0']

const OFFLINE = 'Group sharing is offline right now.'
const ENDED = 'This group has ended. Start a new one.'
const FULL = 'This group is full. You see the others, but they cannot see you.'
const NO_SIGNAL = 'No signal. Trying again…'
const REFUSED = 'Your position could not be shared. You still see the others.'
const NO_CONNECTION = 'Group sharing needs a connection. My location works without one.'
const NO_NAME = 'Please enter a name.'
const SIGN_IN_AGAIN = 'Sign in again to share your position. You still see the others.'
const NO_ACCOUNT = 'Starting a group needs an account, and nobody is signed in.'
const STILL_THERE = 'You left, but without signal your last position can stay visible for up to 30 minutes.'
/** What the visitor should know about the GPS. Until it works, nobody sees them. */
const GPS = {
  found: '',
  waiting: 'Looking for your location…',
  lost: 'Your phone cannot find your location right now.',
  denied: 'Your location is off, so the others cannot see you. Allow it in the browser settings.',
}

/** What this browser remembers. The token proves that a pin is ours. */
interface Saved {
  name: string
  room?: string
  member?: string
  token?: string
  color?: string
  /** Whether this browser started the group. Its pin then moves only for the account behind it. */
  owner?: boolean
}
type Identity = Required<Omit<Saved, 'owner'>> & Pick<Saved, 'owner'>
/** The account of the visitor. Only whoever starts a group needs one. */
interface Account {
  /** Whether somebody with a confirmed email address is signed in, after asking for it if nobody is. */
  require(): Promise<boolean>
  /** An ID token, or undefined when nobody is signed in. */
  token(): Promise<string | undefined>
}
interface Answered {
  now: string
  members: (Omit<GroupMember, 'seen'> & { updatedAt: string })[]
}

/** The service answered, and said no. */
class Refused extends Error {
  status: number
  constructor(status: number) {
    super('Group sharing answered ' + status)
    this.status = status
  }
}
/** Gives up on work that no signal can end. */
function inTime<T>(work: Promise<T>) {
  const late = AbortSignal.timeout(PATIENCE)
  return new Promise<T>((resolve, reject) => {
    if (late.aborted) reject(late.reason)
    late.addEventListener('abort', () => reject(late.reason))
    work.then(resolve, reject)
  })
}
const refusal = (error: unknown) => (error instanceof Refused ? error.status : undefined)

const hex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('')
const randomId = (bytes: number) => hex(crypto.getRandomValues(new Uint8Array(bytes)).buffer)
/** Whether the service would leave anything of a name. It takes out what is not plain text. */
const isName = (name: string) => !!name.replace(/[\p{C}<>]/gu, '').trim()

interface Sent {
  body?: object
  token?: string
  idToken?: string
  signal?: AbortSignal
  /** Finishes even when the page closes. */
  keepalive?: boolean
}
async function request(method: string, path: string, { body, token, idToken, signal, keepalive }: Sent = {}) {
  const text = body && JSON.stringify(body)
  const headers: Record<string, string> = {}
  if (text) headers['content-type'] = 'application/json'
  if (token) headers['x-member-token'] = token
  // The signature of CloudFront replaces the Authorization header.
  if (idToken) headers['x-id-token'] = idToken
  // CloudFront signs the request for the function, but only the sender can hash the body.
  if (method !== 'GET') headers['x-amz-content-sha256'] = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text ?? '')))
  const late = AbortSignal.timeout(PATIENCE)
  const response = await fetch(API + path, {
    method,
    headers,
    body: text,
    keepalive,
    cache: 'no-store',
    signal: signal ? AbortSignal.any([signal, late]) : late,
  })
  // A host without the service answers with its page.
  if (!/\bjson\b/.test(response.headers.get('content-type') ?? '')) throw new Error('There is no group service here')
  if (!response.ok) throw new Refused(response.status)
  return response.json()
}

/** Undefined when storage is blocked. A group then lasts for one visit. */
function recall(): Saved | undefined {
  try {
    return { name: '', ...JSON.parse(localStorage.getItem(STORED) ?? '{}') }
  } catch {
    return undefined
  }
}
function remember(saved: Saved) {
  try {
    localStorage.setItem(STORED, JSON.stringify(saved))
  } catch {
    // See above.
  }
}

/** The part of the address that invites to a group, or nothing. */
export const invitation = () => location.hash.match(/^#group=[0-9A-HJKMNP-TV-Z]{10}$/)?.[0] ?? ''

/**
 * A group of friends on one map. It asks for nothing until the visitor starts or joins a group, and
 * then sends the position of this phone and reads those of the others until they leave or the
 * signal aborts. A page that is in the background does neither. Undefined where the browser has no
 * GPS or the page is not secure. Without `account` the site has no accounts, and nobody can start a group.
 */
export function createGroup({ slug, signal, account }: { slug: string; signal: AbortSignal; account?: Account }): Group | undefined {
  if (!navigator.geolocation || !globalThis.crypto?.subtle) return undefined

  const listeners = new Set<() => void>()
  let me: Identity | undefined,
    fix: { at: number; coords: GeolocationCoordinates } | undefined,
    gps: keyof typeof GPS = 'waiting',
    /** What went wrong in the last exchange. */
    trouble = '',
    watch: number | undefined,
    watchedSince = 0,
    timer: ReturnType<typeof setTimeout> | undefined,
    /** The exchange that is on its way, and the position in it. */
    busy: Promise<void> | undefined,
    sending: Promise<void> | undefined,
    /** Counts the visitor's decisions, so that a late answer cannot undo a newer one. */
    decision = 0
  let state: GroupState = {
    phase: 'idle',
    name: recall()?.name ?? '',
    link: null,
    message: disconnected() ? NO_CONNECTION : '',
    offline: disconnected(),
    members: [],
  }

  function tell(change: Partial<GroupState>) {
    state = { ...state, ...change }
    for (const listener of listeners) listener()
  }
  const warn = (change: Partial<GroupState> = {}) => tell({ ...change, message: trouble || GPS[gps] })
  const code = () => invitation().slice('#group='.length)
  // The router listens to changes of the address, and must not open the map again for this one.
  const address = (hash: string) => history.replaceState(history.state, '', location.pathname + location.search + hash)
  const linkTo = (room: string) => location.origin + '/m/' + slug + '#group=' + room

  function listen() {
    if (watch !== undefined) navigator.geolocation.clearWatch(watch)
    watchedSince = Date.now()
    watch = navigator.geolocation.watchPosition(
      ({ coords }) => {
        const first = !fix,
          news = gps !== 'found'
        fix = { at: Date.now(), coords }
        gps = 'found'
        if (news) warn()
        // The others should not wait a whole turn for the first position.
        if (first && busy) void busy.then(exchange)
        else if (first) void exchange()
      },
      ({ code, PERMISSION_DENIED }) => {
        gps = code === PERMISSION_DENIED ? 'denied' : 'lost'
        warn()
      },
      { enableHighAccuracy: true, maximumAge: 5000 },
    )
  }
  function rest() {
    clearTimeout(timer)
    if (watch !== undefined) navigator.geolocation.clearWatch(watch)
    watch = undefined
  }

  async function send(mine: Identity) {
    if (!fix || Date.now() - fix.at >= TOO_OLD) return
    const { latitude, longitude, accuracy, heading } = fix.coords
    await request('PUT', `/${mine.room}/members/${mine.member}`, {
      token: mine.token,
      idToken: mine.owner && account ? await inTime(account.token()) : undefined,
      signal,
      body: {
        name: mine.name,
        color: mine.color,
        slug,
        lat: latitude,
        lon: longitude,
        accuracy_m: Math.min(accuracy, 100000),
        heading: Number.isFinite(heading) ? heading : null,
        // How old, not when, because the clock of a phone can be wrong.
        age_s: Math.max(0, Math.floor((Date.now() - fix.at) / 1000)),
      },
    })
  }
  async function read(room: string, own?: string): Promise<GroupMember[]> {
    const { now, members }: Answered = await request('GET', '/' + room, { signal })
    const arrived = Date.now()
    return members
      .filter((m) => m.memberId !== own)
      .map(({ updatedAt, ...member }) => ({ ...member, seen: arrived - (Date.parse(now) - Date.parse(updatedAt)) }))
  }

  /** Whether another tab of this browser left, or went to another group. */
  function replaced() {
    const saved = recall()
    return !!me && !!saved && saved.member !== me.member
  }

  /** Sends our position and reads the others', then waits for the next turn. */
  function exchange() {
    if (busy || !me || signal.aborted || document.visibilityState === 'hidden') return busy
    clearTimeout(timer)
    if (disconnected()) {
      // The `online` event goes on from here.
      trouble = NO_SIGNAL
      warn()
      return
    }
    const mine = me
    // Some phones stop reporting after they were locked. A new watch wakes them.
    if (Date.now() - Math.max(watchedSince, fix?.at ?? 0) > QUIET_GPS) listen()
    sending = send(mine)
    busy = (async () => {
      // One can fail without the other: a full group can still be seen.
      const [sent, members] = await Promise.allSettled([sending, read(mine.room, mine.member)])
      if (me !== mine || signal.aborted) return
      const [mute, blind] = [sent, members].map((r) => (r.status === 'rejected' ? (refusal(r.reason) ?? 0) : null))
      if (mute === 410 || blind === 410) return stop(ENDED)
      if (mute === 409) trouble = FULL
      else if (mute === 401 && mine.owner) trouble = SIGN_IN_AGAIN
      else if (mute === 400 || mute === 401) trouble = REFUSED
      else trouble = mute === null && blind === null ? '' : NO_SIGNAL
      warn(members.status === 'fulfilled' ? { members: members.value } : {})
    })().finally(() => {
      busy = undefined
      if (me && !signal.aborted && document.visibilityState !== 'hidden') timer = setTimeout(exchange, PACE)
    })
    return busy
  }

  function share(mine: Identity, members: GroupMember[]) {
    me = mine
    gps = 'waiting'
    trouble = ''
    address('#group=' + mine.room)
    warn({ phase: 'sharing', name: mine.name, link: linkTo(mine.room), members })
    if (document.visibilityState === 'hidden') return
    listen()
    void exchange()
  }
  /** Ends the sharing in this tab. The name stays for the next group. */
  function stop(message = '') {
    decision++
    rest()
    if (me && !replaced()) remember({ name: me.name })
    me = fix = undefined
    address('')
    tell({ phase: 'idle', link: null, message: message || (disconnected() ? NO_CONNECTION : ''), members: [] })
  }
  async function leave() {
    const mine = me,
      last = sending
    stop()
    if (!mine) return
    if (disconnected()) return tell({ message: STILL_THERE })
    const mark = decision
    // This must also arrive when the visitor closes the map next, so it ignores the signal.
    const remove = () => request('DELETE', `/${mine.room}/members/${mine.member}`, { token: mine.token, keepalive: true })
    try {
      const first = remove()
      await Promise.allSettled([first, last])
      // A position that was on its way can have brought the pin back.
      await (last ? remove() : first)
    } catch {
      if (mark === decision && !signal.aborted) tell({ message: STILL_THERE })
    }
  }

  /** Runs one question of the visitor. `back` is where a failure leads. */
  async function ask(
    typed: string,
    back: 'idle' | 'invited',
    enter: (member: string) => Promise<{ room: string; members: GroupMember[]; owner?: boolean }>,
  ) {
    const name = typed.trim(),
      mine = ++decision
    if (disconnected()) return tell({ message: NO_CONNECTION })
    if (!isName(name)) return tell({ message: NO_NAME })
    if (back === 'idle' && account) {
      // The dialog explains itself, and closing it is an answer.
      const signedIn = await account.require().catch(() => undefined)
      if (signal.aborted || mine !== decision) return
      if (!signedIn) return tell({ message: signedIn === undefined ? OFFLINE : '' })
    }
    remember({ ...recall(), name })
    tell({ phase: 'joining', name, message: '' })
    try {
      const member = randomId(8)
      const { room, members, owner } = await enter(member)
      if (signal.aborted || mine !== decision) return
      const taken = members.map((m) => m.color)
      const color = COLORS.find((c) => !taken.includes(c)) ?? COLORS[members.length % COLORS.length]
      const identity = { room, name, color, member, token: randomId(24), ...(owner && { owner }) }
      remember(identity)
      share(identity, members)
    } catch (error) {
      if (signal.aborted || mine !== decision) return
      if (refusal(error) === 410) stop(ENDED)
      else if (refusal(error) === 401) tell({ phase: back, message: NO_ACCOUNT })
      else if (refusal(error) === 422) tell({ phase: back, message: UNVERIFIED })
      else tell({ phase: back, message: OFFLINE })
    }
  }

  function wake() {
    if (!me) return
    if (replaced()) return void leave()
    if (document.visibilityState === 'hidden') return rest()
    listen()
    void exchange()
  }
  document.addEventListener('visibilitychange', wake, { signal })
  function connection() {
    const offline = disconnected()
    if (me) {
      tell({ offline })
      void exchange()
    } else tell({ offline, message: offline ? NO_CONNECTION : state.message === NO_CONNECTION ? '' : state.message })
  }
  for (const event of ['online', 'offline']) window.addEventListener(event, connection, { signal })
  window.addEventListener('storage', () => replaced() && void leave(), { signal })
  signal.addEventListener('abort', () => {
    rest()
    listeners.clear()
  })

  const invited = code(),
    saved = recall()
  if (invited && saved?.room === invited && saved.member && saved.token && saved.color)
    // They agreed before a reload, or before they opened another mountain.
    share(saved as Identity, [])
  else if (invited) state.phase = 'invited'

  return {
    state: () => state,
    subscribe(listener) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    start: (name) =>
      ask(name, 'idle', async (memberId) => {
        const idToken = account && (await inTime(account.token()))
        const { roomId } = await request('POST', '', { body: { slug, memberId }, idToken, signal })
        return { room: roomId, members: [], owner: true }
      }),
    join: (name) => ask(name, 'invited', async () => ({ room: code(), members: await read(code()) })),
    decline: () => stop(),
    leave,
    async share() {
      const { link } = state
      if (!link) return 'shown'
      try {
        if (navigator.share && matchMedia('(pointer: coarse)').matches) {
          await navigator.share({ title: 'Ski with me', text: 'See where we are on the mountain', url: link })
          return 'shared'
        }
        await navigator.clipboard.writeText(link)
        return 'copied'
      } catch {
        // The visitor closed the dialog, or the browser forbids it. The link stays on the screen.
        return 'shown'
      }
    },
  }
}
