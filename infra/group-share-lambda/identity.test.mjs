import { createSign, generateKeyPairSync } from 'node:crypto'
import { beforeEach, expect, test } from 'vitest'
import { firebaseIdentity } from './identity.mjs'

// Tokens like those of Firebase, signed with keys of our own.
const PROJECT = 'testberg-project'
const NOW = Date.UTC(2027, 0, 9, 15)
const keys = Object.fromEntries(['first', 'second', 'stranger'].map((kid) => [kid, generateKeyPairSync('rsa', { modulusLength: 2048 })]))
const ADA = { uid: 'ada', verified: true }
const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
function tokenFor(claims = {}, { kid = 'first', alg = 'RS256', key = keys[kid].privateKey } = {}) {
  const seconds = NOW / 1000
  const body = {
    iss: 'https://securetoken.google.com/' + PROJECT,
    aud: PROJECT,
    sub: 'ada',
    email_verified: true,
    iat: seconds - 60,
    auth_time: seconds - 600,
    exp: seconds + 3540,
    ...claims,
  }
  const signed = part({ alg, kid, typ: 'JWT' }) + '.' + part(body)
  return signed + '.' + createSign('RSA-SHA256').update(signed).sign(key, 'base64url')
}

let published, asked, reachable, time
beforeEach(() => {
  published = ['first']
  asked = []
  reachable = true
  time = NOW
})
const identity = () =>
  firebaseIdentity({
    projectId: PROJECT,
    now: () => new Date(time),
    fetch: async (url) => {
      asked.push(String(url))
      if (!reachable) throw new TypeError('fetch failed')
      const body = { keys: published.map((kid) => ({ ...keys[kid].publicKey.export({ format: 'jwk' }), kid, alg: 'RS256', use: 'sig' })) }
      return new Response(JSON.stringify(body), { headers: { 'cache-control': 'public, max-age=3600, must-revalidate' } })
    },
  })

test('a token that Google signed for this project says who it is', async () => {
  const whoIs = identity()
  expect(await whoIs(tokenFor())).toEqual(ADA)
  expect(asked).toEqual(['https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'])
})
test.each([false, undefined, 'true', 1])('a token that says %j about the email address does not count as confirmed', async (email_verified) => {
  expect(await identity()(tokenFor({ email_verified }))).toEqual({ uid: 'ada', verified: false })
})
test.each([
  ['that has expired', () => tokenFor({ exp: NOW / 1000 - 1 })],
  ['for another project', () => tokenFor({ aud: 'other' })],
  ['from another issuer', () => tokenFor({ iss: 'https://securetoken.google.com/other' })],
  ['from the future', () => tokenFor({ iat: NOW / 1000 + 3600 })],
  ['of somebody who signs in tomorrow', () => tokenFor({ auth_time: NOW / 1000 + 3600 })],
  ['without a subject', () => tokenFor({ sub: '' })],
  ['with a subject that is no text', () => tokenFor({ sub: 7 })],
  ['signed with another key', () => tokenFor({}, { key: keys.stranger.privateKey })],
  ['signed with a key that nobody published', () => tokenFor({}, { kid: 'stranger' })],
  ['with another algorithm in its header', () => tokenFor({}, { alg: 'HS256' })],
  ['without a signature', () => part({ alg: 'none', kid: 'first' }) + '.' + tokenFor().split('.')[1] + '.'],
  // The header and the signature of one good token around the text of another.
  ['whose text was changed', () => tokenFor().replace(/\.[^.]+\./, '.' + tokenFor({ sub: 'bo' }).split('.')[1] + '.')],
  ['that is no token', () => 'hello'],
  ['that is not JSON', () => 'a.b.c'],
  ['that is empty', () => ''],
  ['that is missing', () => undefined],
])('a token %s is refused', async (_, token) => {
  expect(await identity()(token())).toBeNull()
})
test('a clock that is half a minute behind Google still takes a fresh token', async () => {
  const fresh = NOW / 1000 + 30
  expect(await identity()(tokenFor({ iat: fresh, auth_time: fresh }))).toEqual(ADA)
})
test('the keys are asked for once, until they run out', async () => {
  const whoIs = identity()
  for (let i = 0; i < 5; i++) await whoIs(tokenFor())
  expect(asked).toHaveLength(1)
  time += 3601 * 1000
  expect(await whoIs(tokenFor({ exp: time / 1000 + 60 }))).toEqual(ADA)
  expect(asked).toHaveLength(2)
})
test('a key that is new is looked up, but made-up keys do not cause a flood', async () => {
  const whoIs = identity()
  await whoIs(tokenFor())
  published = ['first', 'second']
  time += 61 * 1000
  expect(await whoIs(tokenFor({}, { kid: 'second' }))).toEqual(ADA)
  for (let i = 0; i < 20; i++) expect(await whoIs(tokenFor({}, { kid: 'stranger' }))).toBeNull()
  expect(asked).toHaveLength(2)
})
test('without the keys nobody is refused as a stranger', async () => {
  reachable = false
  await expect(identity()(tokenFor())).rejects.toThrow()
})
test('while Google is out of reach, known keys go on past their time, and unknown ones do not cause a flood', async () => {
  const whoIs = identity()
  await whoIs(tokenFor())
  time += 3601 * 1000
  reachable = false
  const token = tokenFor({ exp: time / 1000 + 600 })
  expect(await whoIs(token)).toEqual(ADA)
  expect(asked).toHaveLength(2)
  for (let i = 0; i < 5; i++) {
    expect(await whoIs(token)).toEqual(ADA)
    await expect(whoIs(tokenFor({ exp: time / 1000 + 600 }, { kid: 'stranger' }))).rejects.toThrow()
  }
  expect(asked).toHaveLength(2)
  time += 61 * 1000
  reachable = true
  expect(await whoIs(token)).toEqual(ADA)
  expect(asked).toHaveLength(3)
})
test('without a connection, keys that are still good go on working', async () => {
  const whoIs = identity()
  await whoIs(tokenFor())
  reachable = false
  expect(await whoIs(tokenFor())).toEqual(ADA)
})
