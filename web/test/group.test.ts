// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { distribution, groupService, idTokenOf, unverifiedTokenOf } from '../../test/fixtures/group-service.mjs'
import { createGroup } from '../src/group'

// The real service answers, behind the rules of the real distribution. Only the network, the
// phone's GPS and the clock are replaced.
type Page = Window & { happyDOM: { setURL(url: string): void } }
type Watch = { found: PositionCallback; failed?: PositionErrorCallback | null }

const HOME = 'https://openskimaps.com/m/testberg'
const later = setTimeout
let service: ReturnType<typeof groupService>
let site: ReturnType<typeof distribution>
let watches: Map<number, Watch>
/** How often the GPS was asked. */
let asked: number
let reachable: boolean
let open: AbortController[]
let hidden: boolean
/** How far the clock of this phone is off, in ms. */
let skew: number
/** Who is signed in on this phone, and who signs in when the page asks. */
let signedIn: string | undefined
let signsIn: () => Promise<string | undefined>
let asks: number
let tokens: () => Promise<string | undefined>

beforeEach(() => {
  signedIn = 'ada'
  signsIn = async () => signedIn
  asks = 0
  tokens = async () => signedIn && idTokenOf(signedIn)
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  vi.setSystemTime('2027-01-09T15:00:00Z')
  skew = 0
  service = groupService({ now: () => new Date(Date.now() - skew) })
  site = distribution(service)
  watches = new Map()
  reachable = true
  hidden = false
  open = []
  localStorage.clear()
  ;(window as unknown as Page).happyDOM.setURL(HOME)
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    init.signal?.throwIfAborted()
    if (!reachable) throw new TypeError('Failed to fetch')
    const { status, headers, body } = await site.answer({
      method: init.method ?? 'GET',
      path: new URL(url, location.href).pathname,
      headers: Object.fromEntries(new Headers(init.headers)),
      body: init.body as string | undefined,
    })
    return new Response(body, { status, headers })
  })
  asked = 0
  const geolocation = {
    watchPosition(found: PositionCallback, failed?: PositionErrorCallback | null) {
      watches.set(++asked, { found, failed })
      return asked
    },
    clearWatch: (id: number) => void watches.delete(id),
  }
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: geolocation })
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hidden ? 'hidden' : 'visible') })
})
afterEach(async () => {
  for (const controller of open) controller.abort()
  await rest()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** Opens the map, as a visit or a reload does. */
function visit(slug = 'testberg') {
  const controller = new AbortController()
  open.push(controller)
  const account = {
    async require() {
      if (!signedIn) asks++
      return !!(signedIn ??= await signsIn())
    },
    token: () => tokens(),
  }
  const group = createGroup({ slug, signal: controller.signal, account })!
  return { group, close: () => controller.abort(), now: () => group.state() }
}
/** Real time, because hashing a request happens outside the test's clock. */
const rest = () => new Promise((r) => later(r, 4))
async function until(check: () => unknown) {
  for (let i = 0; i < 400; i++) {
    if (await check()) return
    await rest()
  }
  throw new Error('It never happened: ' + check)
}
/** Lets time go by in steps, so that every answer arrives before the next request. */
async function pass(ms: number) {
  for (let left = ms; left > 0; left -= 1000) {
    await vi.advanceTimersByTimeAsync(Math.min(left, 1000))
    await rest()
  }
}
function moveTo(latitude: number, longitude: number, accuracy = 6) {
  const coords = { latitude, longitude, accuracy, heading: null } as GeolocationCoordinates
  for (const { found } of watches.values()) found({ coords, timestamp: Date.now() } as GeolocationPosition)
}
function show(visible: boolean) {
  hidden = !visible
  document.dispatchEvent(new Event('visibilitychange'))
}
const codeOf = (address: string) => new URL(address).hash.replace('#group=', '')
const place = (code: string, member = '') => '/api/group/rooms/' + code + (member && '/members/' + member)
async function seenByOthers(code: string) {
  return (await service.call('GET', place(code))).json.members
}
async function friend(code: string, name = 'Bo', change = {}) {
  const body = { name, color: '#22aa99', slug: 'testberg', lat: 46.001, lon: -73.001, accuracy_m: 9, heading: null, ...change }
  const id = name.toLowerCase().replace(/\W/g, '-').padEnd(12, '-')
  const { status } = await service.call('PUT', place(code, id), { token: id.repeat(4), body })
  expect(status).toBe(200)
}
async function invitation() {
  const code: string = await service.invite()
  ;(window as unknown as Page).happyDOM.setURL(HOME + '#group=' + code)
  return code
}
async function started(name = 'Ada') {
  const visitor = visit()
  await visitor.group.start(name)
  const code = codeOf(visitor.now().link!)
  moveTo(46.002, -73.002)
  await until(async () => (await seenByOthers(code)).length)
  return { ...visitor, code }
}

test('a start that the service refuses for want of a confirmed email address says so', async () => {
  tokens = async () => unverifiedTokenOf('ada')
  const { group, now } = visit()
  await group.start('Ada')
  expect(now()).toMatchObject({ phase: 'idle', link: null })
  expect(now().message).toMatch(/confirm your email/i)
})
test('starting a group gives a link that others can open, and shares the position', async () => {
  const { now, code } = await started()
  expect(now().phase).toBe('sharing')
  expect(now().link).toBe(HOME + '#group=' + code)
  expect(location.href).toBe(now().link)
  const [me] = await seenByOthers(code)
  expect(me).toMatchObject({ name: 'Ada', lat: 46.002, lon: -73.002, accuracy_m: 6, slug: 'testberg' })
})

test('starting a group asks for an account first, and goes on by itself after signing in', async () => {
  signedIn = undefined
  let finish = (_: string | undefined) => {}
  signsIn = () => new Promise((resolve) => (finish = resolve))
  const { group, now } = visit()
  const starting = group.start('Ada')
  await rest()
  expect(asks).toBe(1)
  expect(now().phase).toBe('idle')
  expect(site.requests).toEqual([])
  finish('ada')
  await starting
  expect(now().phase).toBe('sharing')
  moveTo(46.002, -73.002)
  await until(async () => (await seenByOthers(codeOf(now().link!))).length)
})
test('without signing in, no group starts and nothing is sent', async () => {
  signedIn = undefined
  const { group, now } = visit()
  await group.start('Ada')
  expect(now()).toMatchObject({ phase: 'idle', link: null })
  expect(site.requests).toEqual([])
  expect(watches.size).toBe(0)
})
test('friends join and share their position without an account', async () => {
  signedIn = undefined
  const code = await invitation()
  const { group, now } = visit()
  await group.join('Bo')
  expect(now().phase).toBe('sharing')
  moveTo(46.002, -73.002)
  await until(async () => (await seenByOthers(code)).length)
  await pass(30000)
  expect(asks).toBe(0)
  expect(now().message).toBe('')
})
test('whoever started a group and signs out is told that the others cannot see them', async () => {
  const { now, code } = await started()
  await friend(code)
  signedIn = undefined
  await pass(20000)
  expect(now().message).toMatch(/sign in again/i)
  // The others stay on the map.
  expect(now().members.map((m) => m.name)).toEqual(['Bo'])
  signedIn = 'ada'
  await pass(20000)
  expect(now().message).toBe('')
})
test('a sign-in that does not answer never stops the friends on the map', async () => {
  const { now, code } = await started()
  await friend(code)
  // The time limits of requests follow the clock of the test.
  vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
    const limit = new AbortController()
    setTimeout(() => limit.abort(new DOMException('late', 'TimeoutError')), ms)
    return limit.signal
  })
  tokens = () => new Promise(() => {})
  await pass(15000)
  await friend(code, 'Bo', { lat: 46.009 })
  await pass(40000)
  expect(now().members[0].lat).toBe(46.009)
})
test('a group goes on after a reload for whoever started it', async () => {
  const { close, code } = await started()
  close()
  const { now } = visit()
  moveTo(46.01, -73.01)
  await until(async () => (await seenByOthers(code))[0].lat === 46.01)
  expect(now()).toMatchObject({ phase: 'sharing', message: '' })
  expect(asks).toBe(0)
})

test('without a group nothing asks for the position or the network', async () => {
  const { now } = visit()
  await pass(60000)
  expect(now().phase).toBe('idle')
  expect(site.requests).toEqual([])
  expect(watches.size).toBe(0)
})

test('an invitation asks first, then shows everyone to each other', async () => {
  const code = await invitation()
  await friend(code)
  const { group, now } = visit()
  await pass(30000)
  expect(now().phase).toBe('invited')
  expect(site.requests).toEqual([])
  expect(watches.size).toBe(0)

  await group.join('Ada')
  moveTo(46.002, -73.002)
  await until(async () => (await seenByOthers(code)).length === 2)
  expect(now().phase).toBe('sharing')
  expect(now().members.map((m) => m.name)).toEqual(['Bo'])
})

test('an invitation can be turned down', async () => {
  await invitation()
  const { group, now } = visit()
  group.decline()
  expect(now().phase).toBe('idle')
  expect(location.href).toBe(HOME)
  expect(site.requests).toEqual([])
})

test('changing your mind while joining is respected', async () => {
  const code = await invitation()
  const { answer } = site
  let deliver: (() => void) | undefined
  site.answer = async (request) => {
    await new Promise<void>((r) => (deliver = r))
    return answer(request)
  }
  const { group, now } = visit()
  const joining = group.join('Ada')
  await rest()
  group.decline()
  deliver!()
  await joining
  await pass(30000)
  expect(now().phase).toBe('idle')
  expect(location.href).toBe(HOME)
  expect(watches.size).toBe(0)
  expect(await seenByOthers(code)).toEqual([])
  // Nor did it leave anything that a later visit would act on.
  ;(window as unknown as Page).happyDOM.setURL(HOME + '#group=' + code)
  expect(visit().now().phase).toBe('invited')
})

test('friends follow each other every 12 to 15 seconds', async () => {
  const { now, code } = await started()
  await friend(code)
  await pass(15000)
  expect(now().members).toHaveLength(1)
  await friend(code, 'Bo', { lat: 46.005 })
  moveTo(46.009, -73.009)
  await pass(15000)
  expect(now().members[0].lat).toBe(46.005)
  expect((await seenByOthers(code)).find((m: { name: string }) => m.name === 'Ada').lat).toBe(46.009)
  site.requests.length = 0
  await pass(60000)
  const sent = site.requests.filter((r) => r.method === 'PUT').length
  expect(sent).toBeGreaterThanOrEqual(4)
  expect(sent).toBeLessThanOrEqual(5)
})

test('a tab in the background is silent, and catches up when it returns', async () => {
  const { now, code } = await started()
  await pass(15000)
  show(false)
  await rest()
  site.requests.length = 0
  await pass(120000)
  expect(site.requests).toEqual([])
  expect(watches.size).toBe(0)
  await friend(code)
  show(true)
  await until(() => now().members.length === 1)
  expect(watches.size).toBe(1)
})

test('a friend without signal stays, and gets older', async () => {
  const { now, code } = await started()
  await friend(code)
  await pass(180000)
  const [bo] = now().members
  expect(Math.round((Date.now() - bo.seen) / 60000)).toBe(3)
})

test('without signal the group stays, and sharing goes on by itself afterwards', async () => {
  const { now, code } = await started()
  await friend(code)
  await pass(15000)
  reachable = false
  await pass(120000)
  expect(now().phase).toBe('sharing')
  expect(now().members).toHaveLength(1)
  expect(now().message).toMatch(/signal/i)
  reachable = true
  await friend(code, 'Bo', { lat: 46.007 })
  await pass(15000)
  expect(now().message).toBe('')
  expect(now().members[0].lat).toBe(46.007)
})

test('a phone that lost its GPS signal does not pass off an old position as new', async () => {
  const { code } = await started()
  await pass(240000)
  const { json } = await service.call('GET', place(code))
  const age = Date.parse(json.now) - Date.parse(json.members[0].updatedAt)
  expect(age).toBeGreaterThan(200000)
})

test('a phone with a wrong clock still knows how long ago a friend was seen', async () => {
  skew = 3 * 3600 * 1000
  vi.setSystemTime(Date.now() + skew)
  const { now, code } = await started()
  await friend(code)
  await pass(15000)
  const [bo] = now().members
  expect(Date.now() - bo.seen).toBeLessThan(20000)
})

test('where the service is missing or down, starting says so and nothing keeps running', async () => {
  const { group, now } = visit()
  for (const fail of [
    () => (site.deployed = false),
    () => ((site.deployed = true), (service.db.put = async () => Promise.reject(new Error('down')))),
    () => (reachable = false),
  ]) {
    fail()
    await group.start('Ada')
    expect(now()).toMatchObject({ phase: 'idle', link: null, message: 'Group sharing is offline right now.' })
    expect(watches.size).toBe(0)
    expect(location.href).toBe(HOME)
  }
  reachable = true
  site.requests.length = 0
  await pass(60000)
  expect(site.requests).toEqual([])
})

test('an invitation survives a service that is down, so it can be tried again', async () => {
  await invitation()
  site.deployed = false
  const { group, now } = visit()
  await group.join('Ada')
  expect(now()).toMatchObject({ phase: 'invited', message: 'Group sharing is offline right now.' })
  site.deployed = true
  await group.join('Ada')
  expect(now().phase).toBe('sharing')
  expect(now().message).not.toMatch(/offline/)
})

test('leaving takes the pin away for everyone and stops everything', async () => {
  const { group, now, code } = await started()
  await friend(code)
  await pass(15000)
  await group.leave()
  expect((await seenByOthers(code)).map((m: { name: string }) => m.name)).toEqual(['Bo'])
  expect(now()).toMatchObject({ phase: 'idle', link: null, members: [] })
  expect(location.href).toBe(HOME)
  expect(watches.size).toBe(0)
  site.requests.length = 0
  await pass(60000)
  expect(site.requests).toEqual([])
  // Nor does the link bring it back without a question.
  ;(window as unknown as Page).happyDOM.setURL(HOME + '#group=' + code)
  expect(visit().now().phase).toBe('invited')
})

test('a position that is on its way while someone leaves does not bring the pin back', async () => {
  const { group, code } = await started()
  const { answer } = site
  let deliver: (() => void) | undefined
  site.answer = async (request) => {
    if (request.method === 'PUT') await new Promise<void>((r) => (deliver = r))
    return answer(request)
  }
  await pass(15000)
  expect(deliver).toBeDefined()
  const left = group.leave()
  await rest()
  deliver!()
  await left
  await rest()
  expect(await seenByOthers(code)).toEqual([])
})

test('leaving without signal still ends the sharing here', async () => {
  const { group, now } = await started()
  reachable = false
  await group.leave()
  expect(now().phase).toBe('idle')
  expect(watches.size).toBe(0)
  reachable = true
  site.requests.length = 0
  await pass(60000)
  expect(site.requests).toEqual([])
})

test('closing the map stops the GPS and the requests', async () => {
  const { close } = await started()
  close()
  expect(watches.size).toBe(0)
  await rest()
  site.requests.length = 0
  await pass(60000)
  show(true)
  await rest()
  expect(site.requests).toEqual([])
})

/** Browsers tell the other tabs when one of them changes what is stored. */
const tellTabs = () => window.dispatchEvent(new StorageEvent('storage', { key: 'openskimaps.group' }))

test('leaving in one tab ends the sharing in every tab', async () => {
  const { code, now } = await started()
  const second = visit()
  await until(() => second.now().phase === 'sharing')
  await second.group.leave()
  tellTabs()
  moveTo(46.003, -73.003)
  await pass(30000)
  expect(now().phase).toBe('idle')
  expect(watches.size).toBe(0)
  expect(await seenByOthers(code)).toEqual([])
})

test('a tab that slept while another one left does not go on when it wakes', async () => {
  const { code, now } = await started()
  show(false)
  localStorage.setItem('openskimaps.group', JSON.stringify({ name: 'Ada' }))
  show(true)
  await pass(15000)
  expect(now().phase).toBe('idle')
  expect(await seenByOthers(code)).toEqual([])
})

test('a new group in another tab ends the old one, and stays', async () => {
  const first = await started()
  const second = visit()
  await second.group.leave()
  await second.group.start('Ada')
  const link = second.now().link!
  tellTabs()
  moveTo(46.003, -73.003)
  await pass(15000)
  expect(first.now().phase).toBe('idle')
  expect(second.now().phase).toBe('sharing')
  expect(await seenByOthers(first.code)).toEqual([])
  expect(await seenByOthers(codeOf(link))).toHaveLength(1)
  second.close()
  ;(window as unknown as Page).happyDOM.setURL(link)
  expect(visit().now().phase).toBe('sharing')
})

test('until the phone has found itself, the visitor knows that nobody sees them', async () => {
  const { group, now } = visit()
  await group.start('Ada')
  await pass(15000)
  expect(now().message).toMatch(/looking for your location/i)
  for (const { failed } of watches.values()) failed!({ code: 2, PERMISSION_DENIED: 1 } as GeolocationPositionError)
  expect(now().message).toMatch(/cannot find your location/i)
  moveTo(46, -73)
  await pass(1000)
  expect(now().message).toBe('')
  expect(await seenByOthers(codeOf(now().link!))).toHaveLength(1)
})

test('a phone that finds no position is asked again, but gets time to answer', async () => {
  await started()
  const before = asked
  await pass(300000)
  expect(asked - before).toBeGreaterThanOrEqual(3)
  expect(asked - before).toBeLessThanOrEqual(5)
})

test('nothing is sent once the map is closed, not even what was being prepared', async () => {
  const { close } = await started()
  await pass(1000)
  site.requests.length = 0
  window.dispatchEvent(new Event('online'))
  close()
  await rest()
  expect(site.requests.filter((r) => r.method === 'PUT')).toEqual([])
})

test('leaving without signal says how long the pin can stay', async () => {
  const { group, now } = await started()
  reachable = false
  await group.leave()
  expect(now().message).toMatch(/up to 30 minutes/)
})

test('a pin disappears at once, without waiting for a slow request', async () => {
  const { group, code } = await started()
  const { answer } = site
  let stuck = false
  site.answer = async (request) => {
    if (request.method === 'GET') return new Promise(() => (stuck = true))
    return answer(request)
  }
  await pass(15000)
  expect(stuck).toBe(true)
  void group.leave()
  await until(async () => !(await seenByOthers(code)).length)
})

test('a name without a single letter is asked for again', async () => {
  const { group, now } = visit()
  await group.start(' <> ')
  expect(now()).toMatchObject({ phase: 'idle', message: 'Please enter a name.' })
  expect(site.requests).toEqual([])
})

test('closing the map while a group starts leaves nothing running', async () => {
  const { group, close } = visit()
  const starting = group.start('Ada')
  close()
  await starting
  site.requests.length = 0
  await pass(30000)
  expect(watches.size).toBe(0)
  expect(site.requests).toEqual([])
})

test('a reload goes on with the same pin and without a question', async () => {
  const { close, code } = await started()
  close()
  const { now } = visit()
  await until(() => now().phase === 'sharing')
  moveTo(46.004, -73.004)
  await pass(15000)
  const members = await seenByOthers(code)
  expect(members).toHaveLength(1)
  expect(members[0]).toMatchObject({ name: 'Ada', lat: 46.004 })
})

test('on another mountain the same group goes on', async () => {
  const { close, code } = await started()
  close()
  ;(window as unknown as Page).happyDOM.setURL('https://openskimaps.com/m/elsewhere#group=' + code)
  const { now } = visit('elsewhere')
  await until(() => now().phase === 'sharing')
  moveTo(47, -73)
  await pass(15000)
  const members = await seenByOthers(code)
  expect(members).toHaveLength(1)
  expect(members[0].slug).toBe('elsewhere')
  expect(now().link).toBe('https://openskimaps.com/m/elsewhere#group=' + code)
})

test('an invitation to a group that has ended says so', async () => {
  ;(window as unknown as Page).happyDOM.setURL(HOME + '#group=0000000000')
  const { group, now } = visit()
  await group.join('Ada')
  expect(now()).toMatchObject({ phase: 'idle', message: 'This group has ended. Start a new one.' })
  expect(location.href).toBe(HOME)
  expect(watches.size).toBe(0)
})

test('a full group says so', async () => {
  const code = await invitation()
  for (let i = 0; i < 20; i++) await friend(code, 'Friend ' + i)
  const { group, now } = visit()
  await group.join('Ada')
  moveTo(46, -73)
  await pass(15000)
  expect(now().message).toMatch(/full/)
  expect(await seenByOthers(code)).toHaveLength(20)
})

test('someone who refuses the GPS still sees the others, and knows why nobody sees them', async () => {
  const code = await invitation()
  await friend(code)
  const { group, now } = visit()
  await group.join('Ada')
  for (const { failed } of watches.values()) failed!({ code: 1, PERMISSION_DENIED: 1 } as GeolocationPositionError)
  await pass(15000)
  expect(now().members).toHaveLength(1)
  expect(now().message).toMatch(/location is off/i)
  expect(await seenByOthers(code)).toHaveLength(1)
})

test('friends get colors that differ', async () => {
  const code = await invitation()
  for (let i = 1; i <= 6; i++) {
    localStorage.clear()
    const { group, close } = visit()
    await group.join('Friend ' + i)
    moveTo(46, -73)
    await until(async () => (await seenByOthers(code)).length === i)
    close()
  }
  const colors = (await seenByOthers(code)).map((m: { color: string }) => m.color)
  expect(new Set(colors).size).toBe(6)
})

test('the name is remembered, and blocked storage does no harm', async () => {
  const first = await started('Ada K.')
  await first.group.leave()
  expect(visit().now().name).toBe('Ada K.')
  // A browser that blocks storage refuses the property itself.
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')!
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => { throw new Error('blocked') } })
  const { group, now } = visit()
  await group.start('Bo')
  Object.defineProperty(globalThis, 'localStorage', storage)
  expect(now().phase).toBe('sharing')
})

test('a link is shared by the phone, or else copied, or else only shown', async () => {
  const { group, now } = await started()
  const share = vi.fn(async () => {}),
    writeText = vi.fn(async () => {})
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  Object.defineProperty(navigator, 'share', { configurable: true, value: share })
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
  expect(await group.share()).toBe('shared')
  expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: now().link }))
  // Closing the phone's own dialog is a choice, not a failure.
  share.mockRejectedValueOnce(Object.assign(new Error('no'), { name: 'AbortError' }))
  expect(await group.share()).toBe('shown')
  expect(writeText).not.toHaveBeenCalled()
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  expect(await group.share()).toBe('copied')
  expect(writeText).toHaveBeenCalledWith(now().link)
  writeText.mockRejectedValueOnce(new Error('blocked'))
  expect(await group.share()).toBe('shown')
})

test('an address that holds no code is not an invitation', () => {
  for (const hash of ['#group=', '#group=<b>', '#group=short', '#other']) {
    ;(window as unknown as Page).happyDOM.setURL(HOME + hash)
    expect(visit().now().phase).toBe('idle')
  }
})

test('a phone without a connection says so before anyone types a name, and asks for nothing', async () => {
  let online = false
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online)
  const asks = vi.fn(fetch)
  vi.stubGlobal('fetch', asks)
  const { group, now } = visit()
  expect(now()).toMatchObject({ phase: 'idle', offline: true })
  expect(now().message).toMatch(/connection/i)
  await group.start('Ada')
  expect(now()).toMatchObject({ phase: 'idle', offline: true })
  group.decline()
  expect(now().message).toMatch(/connection/i)
  expect(asks).not.toHaveBeenCalled()
  online = true
  window.dispatchEvent(new Event('online'))
  expect(now()).toMatchObject({ offline: false, message: '' })
  await group.start('Ada')
  expect(now().phase).toBe('sharing')
})
test('a shared group that loses its connection makes no requests until it is back', async () => {
  let online = true
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online)
  const asks = vi.fn(fetch)
  vi.stubGlobal('fetch', asks)
  const { group, now } = visit()
  await group.start('Ada')
  await pass(2000)
  online = false
  window.dispatchEvent(new Event('offline'))
  asks.mockClear()
  await pass(60000)
  expect(asks).not.toHaveBeenCalled()
  expect(now()).toMatchObject({ phase: 'sharing', offline: true })
  expect(now().message).toMatch(/signal/i)
  online = true
  window.dispatchEvent(new Event('online'))
  await until(() => asks.mock.calls.length)
  await until(() => !now().message.match(/signal/i))
})
