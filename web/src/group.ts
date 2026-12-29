import type { Group, GroupMember, GroupState } from '../../engine/index.js'

/** Friends see each other move about this often, in ms. */
const PACE = 13000
/** A request that takes longer than this has no signal. */
const PATIENCE = 10000
/** A phone that has found no new position for this long is asked again. */
const QUIET_GPS = 60000
/** The service lists nobody who is older than this, in seconds. */
const OLDEST = 1800
const API = '/api/group/rooms'
const STORED = 'openskimaps.group'
const COLORS = ['#ff5d73', '#ffc247', '#4cc9f0', '#b388ff', '#5be49b', '#ff8fd8', '#8ea6ff', '#ff9f5a', '#d6f05a', '#4fe0d0']

const OFFLINE = 'Group sharing is offline right now.'
const ENDED = 'This group has ended. Start a new one.'
const FULL = 'This group is full. You see the others, but they cannot see you.'
const NO_SIGNAL = 'No signal. Trying again…'
const NO_GPS = 'Your location is off, so the others cannot see you. Allow it in the browser settings.'

/** What this browser remembers. The token proves that a pin is ours. */
interface Saved {
  name: string
  room?: string
  member?: string
  token?: string
  color?: string
}
type Identity = Required<Saved>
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
const refusal = (error: unknown) => (error instanceof Refused ? error.status : 0)

const hex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('')
const randomId = (bytes: number) => hex(crypto.getRandomValues(new Uint8Array(bytes)).buffer)

async function request(method: string, path: string, { body, token }: { body?: object; token?: string } = {}) {
  const text = body && JSON.stringify(body)
  const headers: Record<string, string> = {}
  if (text) headers['content-type'] = 'application/json'
  if (token) headers['x-member-token'] = token
  // CloudFront signs the request for the function, but only the sender can hash the body.
  if (method !== 'GET') headers['x-amz-content-sha256'] = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text ?? '')))
  const response = await fetch(API + path, { method, headers, body: text, cache: 'no-store', signal: AbortSignal.timeout(PATIENCE) })
  // A host without the service answers with its page.
  if (!/\bjson\b/.test(response.headers.get('content-type') ?? '')) throw new Error('There is no group service here')
  if (!response.ok) throw new Refused(response.status)
  return response.json()
}

// Storage can be blocked. A group then lasts for one visit.
function recall(): Saved {
  try {
    return { name: '', ...JSON.parse(localStorage.getItem(STORED) ?? '{}') }
  } catch {
    return { name: '' }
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
 * GPS or the page is not secure.
 */
export function createGroup({ slug, signal }: { slug: string; signal: AbortSignal }): Group | undefined {
  if (!navigator.geolocation || !globalThis.crypto?.subtle) return undefined

  const listeners = new Set<() => void>()
  let saved = recall(),
    me: Identity | undefined,
    fix: { at: number; coords: GeolocationCoordinates } | undefined,
    watch: number | undefined,
    timer: ReturnType<typeof setTimeout> | undefined,
    /** The exchange that is on its way. */
    busy: Promise<void> | undefined,
    refusedGps = false
  let state: GroupState = { phase: 'idle', name: saved.name, link: null, message: '', members: [] }

  function tell(change: Partial<GroupState>) {
    state = { ...state, ...change }
    for (const listener of listeners) listener()
  }
  const code = () => invitation().slice('#group='.length)
  // The router listens to changes of the address, and must not open the map again for this one.
  const address = (hash: string) => history.replaceState(history.state, '', location.pathname + location.search + hash)
  const linkTo = (room: string) => location.origin + '/m/' + slug + '#group=' + room

  function listen() {
    if (watch !== undefined) navigator.geolocation.clearWatch(watch)
    watch = navigator.geolocation.watchPosition(
      ({ coords }) => {
        const first = !fix
        fix = { at: Date.now(), coords }
        refusedGps = false
        // The others should not wait a whole turn for the first position.
        if (first && busy) void busy.then(exchange)
        else if (first) void exchange()
      },
      ({ code, PERMISSION_DENIED }) => {
        if (code !== PERMISSION_DENIED) return
        refusedGps = true
        tell({ message: NO_GPS })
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
    if (!fix) return
    const { latitude, longitude, accuracy, heading } = fix.coords
    await request('PUT', `/${mine.room}/members/${mine.member}`, {
      token: mine.token,
      body: {
        name: mine.name,
        color: mine.color,
        slug,
        lat: latitude,
        lon: longitude,
        accuracy_m: Math.min(accuracy, 100000),
        heading: Number.isFinite(heading) ? heading : null,
        // How old, not when, because the clock of a phone can be wrong.
        age_s: Math.min(OLDEST, Math.max(0, Math.round((Date.now() - fix.at) / 1000))),
      },
    })
  }
  async function read(room: string, own?: string): Promise<GroupMember[]> {
    const { now, members }: Answered = await request('GET', '/' + room)
    const arrived = Date.now()
    return members
      .filter((m) => m.memberId !== own)
      .map(({ updatedAt, ...member }) => ({ ...member, seen: arrived - (Date.parse(now) - Date.parse(updatedAt)) }))
  }

  /** Sends our position and reads the others', then waits for the next turn. */
  function exchange() {
    if (busy || !me || signal.aborted || document.visibilityState === 'hidden') return busy
    clearTimeout(timer)
    const mine = me
    // Some phones stop reporting after they were locked. A new watch wakes them.
    if (fix && Date.now() - fix.at > QUIET_GPS) listen()
    busy = (async () => {
      // One can fail without the other: a full group can still be seen.
      const [sent, members] = await Promise.allSettled([send(mine), read(mine.room, mine.member)])
      if (me !== mine || signal.aborted) return
      const problems = [sent, members].map((r) => (r.status === 'rejected' ? r.reason : null))
      if (problems.some((p) => refusal(p) === 410)) return stop(ENDED)
      // Another tab of this browser may have left. Take a new pin and go on.
      if (refusal(problems[0]) === 401) me = identify(mine.room, mine.name, mine.color)
      const message = refusal(problems[0]) === 409 ? FULL : problems.some(Boolean) ? NO_SIGNAL : refusedGps ? NO_GPS : ''
      tell({ message, ...(members.status === 'fulfilled' && { members: members.value }) })
    })().finally(() => {
      busy = undefined
      if (me && !signal.aborted && document.visibilityState !== 'hidden') timer = setTimeout(exchange, PACE)
    })
    return busy
  }

  function identify(room: string, name: string, color: string): Identity {
    const identity = { room, name, color, member: randomId(8), token: randomId(24) }
    remember((saved = identity))
    return identity
  }
  function share(mine: Identity, members: GroupMember[]) {
    me = mine
    address('#group=' + mine.room)
    tell({ phase: 'sharing', name: mine.name, link: linkTo(mine.room), message: '', members })
    if (document.visibilityState === 'hidden') return
    listen()
    void exchange()
  }
  /** Ends the sharing in this browser. The name stays for the next group. */
  function stop(message = '') {
    rest()
    me = fix = undefined
    refusedGps = false
    remember((saved = { name: saved.name }))
    address('')
    tell({ phase: 'idle', link: null, message, members: [] })
  }

  /** Runs one question of the visitor. `back` is where a failure leads. */
  async function ask(name: string, back: 'idle' | 'invited', enter: () => Promise<[Identity, GroupMember[]]>) {
    remember((saved = { ...saved, name }))
    tell({ phase: 'joining', name, message: '' })
    try {
      const entered = await enter()
      if (!signal.aborted) share(...entered)
    } catch (error) {
      if (signal.aborted) return
      if (refusal(error) === 410) stop(ENDED)
      else tell({ phase: back, message: OFFLINE })
    }
  }

  function wake() {
    if (!me) return
    if (document.visibilityState === 'hidden') return rest()
    listen()
    void exchange()
  }
  document.addEventListener('visibilitychange', wake, { signal })
  window.addEventListener('online', () => void exchange(), { signal })
  signal.addEventListener('abort', () => {
    rest()
    listeners.clear()
  })

  const invited = code()
  if (invited && saved.room === invited && saved.member && saved.token && saved.color)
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
      ask(name, 'idle', async () => {
        const { roomId } = await request('POST', '', { body: { slug } })
        return [identify(roomId, name, COLORS[0]), []]
      }),
    join: (name) =>
      ask(name, 'invited', async () => {
        const room = code(),
          members = await read(room),
          taken = members.map((m) => m.color)
        return [identify(room, name, COLORS.find((c) => !taken.includes(c)) ?? COLORS[members.length % COLORS.length]), members]
      }),
    decline() {
      address('')
      tell({ phase: 'idle', message: '' })
    },
    async leave() {
      const mine = me,
        last = busy
      stop()
      if (!mine) return
      // A position that is on its way would bring the pin back.
      await last
      // Without signal the pin goes grey and disappears by itself.
      await request('DELETE', `/${mine.room}/members/${mine.member}`, { token: mine.token }).catch(() => {})
    },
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
