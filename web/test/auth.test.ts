// @vitest-environment happy-dom
import { beforeEach, expect, test } from 'vitest'
import type { OfflineCopy } from '../../engine/index.js'
import type { Account, AccountService } from '../src/account-service'
import { createAccounts, gatedCopy, isHandle, settingsFrom, type Reason } from '../src/auth'

const ada = { uid: 'u1', handle: 'ada_skis' }
const account = (person = ada, verified = true): Account => ({ ...person, email: 'ada@example.com', password: true, verified })

/** What Firebase knows, and how the visitor answers the dialog. */
let signedIn: Account | null
let answer: (reason: Reason) => Promise<Account | null>
let loads: number, asked: Reason[], reachable: boolean
beforeEach(() => {
  localStorage.clear()
  signedIn = null
  answer = async () => account()
  loads = 0
  asked = []
  reachable = true
})
function open() {
  const accounts = createAccounts({
    async load() {
      loads++
      if (!reachable) throw new TypeError('Failed to fetch')
      return { current: async () => signedIn, token: async () => signedIn && 'token of ' + signedIn.uid } as unknown as AccountService
    },
    async ask(reason) {
      asked.push(reason)
      return accounts.remember((signedIn = await answer(reason)))
    },
  })
  return accounts
}
const ENV = {
  VITE_FIREBASE_PROJECT_ID: 'p',
  VITE_FIREBASE_API_KEY: 'k',
  VITE_FIREBASE_AUTH_DOMAIN: 'p.example.com',
  VITE_FIREBASE_APP_ID: 'a',
}

test('a build has accounts only with all four settings', () => {
  expect(settingsFrom(ENV)).toEqual({ projectId: 'p', apiKey: 'k', authDomain: 'p.example.com', appId: 'a' })
  for (const name of Object.keys(ENV)) expect(settingsFrom({ ...ENV, [name]: '' }), name).toBeUndefined()
  expect(settingsFrom({})).toBeUndefined()
})
test('the key of App Check is optional, and alone it makes no accounts', () => {
  const key = { VITE_FIREBASE_APP_CHECK_SITE_KEY: 'site' }
  expect(settingsFrom({ ...ENV, ...key })).toMatchObject({ projectId: 'p', appCheckSiteKey: 'site' })
  expect(settingsFrom(key)).toBeUndefined()
})
test.each([
  ['ada', true],
  ['a_1', true],
  ['x'.repeat(20), true],
  ['ab', false],
  ['x'.repeat(21), false],
  ['Ada', false],
  ['ada-skis', false],
  ['ada\n', false],
  ['', false],
])('the username %j is allowed: %s', (handle, allowed) => expect(isHandle(handle)).toBe(allowed))

test('a visitor is asked only when something needs an account', async () => {
  const accounts = open()
  expect(accounts.person()).toBeUndefined()
  expect(await accounts.token()).toBeUndefined()
  expect(loads).toBe(0)
  expect(await accounts.require('post')).toEqual(ada)
  expect(asked).toEqual(['post'])
  expect(accounts.person()).toEqual(ada)
  expect(await accounts.token()).toBe('token of u1')
})
test('the next visit shows the name at once, and checks the account before it is used', async () => {
  await open().require('account')
  loads = 0
  const accounts = open()
  expect(accounts.person()).toEqual(ada)
  expect(loads).toBe(0)
  expect(await accounts.require('offline')).toEqual(ada)
  expect(loads).toBe(1)
  expect(asked).toEqual(['account'])
})
test('someone whose session ended meanwhile is asked again', async () => {
  await open().require('account')
  signedIn = null
  const accounts = open()
  answer = async () => null
  expect(await accounts.require('offline')).toBeUndefined()
  expect(asked).toEqual(['account', 'offline'])
  expect(accounts.person()).toBeUndefined()
  expect(open().person()).toBeUndefined()
})
test.each<Reason>(['post', 'report', 'group'])('without a confirmed email address, "%s" asks for it, and goes on once it is confirmed', async (reason) => {
  signedIn = account(ada, false)
  const accounts = open()
  accounts.remember(signedIn)
  expect(accounts.person()).toMatchObject({ ...ada, unverified: true })
  expect(await accounts.require(reason)).toEqual(ada)
  expect(accounts.person()).toEqual(ada)
  // From then on, nothing asks again.
  expect(await accounts.require(reason)).toEqual(ada)
  expect(asked).toEqual([reason])
})
test.each<Reason>(['offline', 'account', 'delete'])('"%s" needs no confirmed email address', async (reason) => {
  signedIn = account(ada, false)
  const accounts = open()
  accounts.remember(signedIn)
  expect(await accounts.require(reason)).toMatchObject(ada)
  expect(asked).toEqual([])
})
test('what shows who is signed in hears of another name, but not of a confirmed address', () => {
  const accounts = open(),
    heard: (string | undefined)[] = []
  accounts.remember(account(ada, false))
  const stop = accounts.onOther(() => heard.push(accounts.person()?.handle))
  accounts.remember(account())
  expect(heard).toEqual([])
  accounts.remember(account({ ...ada, handle: 'ada_rides' }))
  accounts.remember(null)
  stop()
  accounts.remember(account())
  expect(heard).toEqual(['ada_rides', undefined])
})
test('the next visit still knows that the address is not confirmed, and hears when it is', () => {
  open().remember(account(ada, false))
  const accounts = open(),
    heard: unknown[] = []
  expect(accounts.person()).toMatchObject({ unverified: true })
  accounts.subscribe(() => heard.push(accounts.person()?.unverified))
  accounts.remember(account())
  expect(heard).toEqual([undefined])
  expect(open().person()).toEqual(ada)
})
test('two questions at once open one dialog', async () => {
  const accounts = open()
  expect(await Promise.all([accounts.require('offline'), accounts.require('group')])).toEqual([ada, ada])
  expect(asked).toHaveLength(1)
})
test('when Firebase is out of reach, the dialog takes over, and the next try loads it again', async () => {
  await open().require('account')
  const accounts = open()
  reachable = false
  answer = async () => null
  expect(await accounts.require('offline')).toBeUndefined()
  expect(asked).toEqual(['account', 'offline'])
  reachable = true
  accounts.remember(account())
  signedIn = account()
  expect(await accounts.require('offline')).toEqual(ada)
  expect(asked).toHaveLength(2)
})
test('everyone who listens hears of a sign-in, a new name and a sign-out, but not of nothing new', () => {
  const accounts = open(),
    heard: (string | undefined)[] = []
  const stop = accounts.subscribe(() => heard.push(accounts.person()?.handle))
  accounts.remember(account())
  accounts.remember(account())
  accounts.remember(account({ ...ada, handle: 'ada_rides' }))
  accounts.remember(null)
  stop()
  accounts.remember(account())
  expect(heard).toEqual(['ada_skis', 'ada_rides', undefined])
})
test('an account without a username does not count as signed in', () => {
  const accounts = open()
  accounts.remember({ uid: 'u1', handle: null, verified: true })
  expect(accounts.person()).toBeUndefined()
})
test.each(['one key', 'everything'])('a sign-out in another tab arrives here, when it clears %s', (what) => {
  const accounts = open()
  accounts.remember(account())
  const key = localStorage.key(0)
  localStorage.clear()
  window.dispatchEvent(new StorageEvent('storage', { key: what === 'one key' ? key : null }))
  expect(accounts.person()).toBeUndefined()
})
test.each(['{', '"x"', '{"uid":"u1","handle":"<b>"}', '{"uid":7,"handle":"ada"}'])('what the browser kept is not trusted: %s', (text) => {
  open().remember(account())
  localStorage.setItem(localStorage.key(0)!, text)
  expect(open().person()).toBeUndefined()
})

/** A copy of a map that records what happened to it. */
function copyOf() {
  const done: string[] = []
  const copy: OfflineCopy = {
    state: () => ({ phase: 'none', progress: 0, bytes: 1, savedAt: null, online: true, message: '' }),
    subscribe: () => () => {},
    save: async () => void done.push('saved'),
    remove: async () => void done.push('removed'),
  }
  return { copy, done }
}
test('saving a map asks for an account, and the download starts by itself after signing in', async () => {
  const { copy, done } = copyOf()
  let finish = () => {}
  answer = () => new Promise((resolve) => (finish = () => resolve(account())))
  const saving = gatedCopy(copy, open()).save()
  await Promise.resolve()
  expect(asked).toEqual(['offline'])
  expect(done).toEqual([])
  finish()
  await saving
  expect(done).toEqual(['saved'])
})
test('without an account nothing is downloaded, and a saved map can still go', async () => {
  const { copy, done } = copyOf()
  answer = async () => null
  const gated = gatedCopy(copy, open())
  await gated.save()
  expect(done).toEqual([])
  await gated.remove()
  expect(done).toEqual(['removed'])
})
test('when the dialog cannot open, the map says so, and a later try clears it', async () => {
  const { copy, done } = copyOf()
  answer = async () => {
    throw new TypeError('Failed to fetch')
  }
  const gated = gatedCopy(copy, open()),
    messages: string[] = []
  const stop = gated.subscribe(() => messages.push(gated.state().message))
  await gated.save()
  expect(messages.at(-1)).toMatch(/out of reach/)
  answer = async () => account()
  await gated.save()
  expect(gated.state().message).toBe('')
  expect(done).toEqual(['saved'])
  stop()
})
