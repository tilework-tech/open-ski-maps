// Says whose Firebase ID token came with a request. It follows
// https://firebase.google.com/docs/auth/admin/verify-id-tokens without the Admin SDK, which would be
// most of the function.
import { createPublicKey, verify } from 'node:crypto'

const KEYS = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'
/** An unknown key asks for the list again, but not more often than this, in ms. */
const PAUSE = 60 * 1000
/** Google must answer well before the function itself gives up, in ms. */
const PATIENCE = 4000
/** How far two good clocks can be apart, in seconds. */
const SKEW = 60

const json = (part) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'))

/** The parts of a token, or null for anything else. */
function read(token) {
  const parts = typeof token === 'string' ? token.split('.') : []
  if (parts.length !== 3) return null
  try {
    return { header: json(parts[0]), claims: json(parts[1]), signed: Buffer.from(parts[0] + '.' + parts[1]), signature: Buffer.from(parts[2], 'base64url') }
  } catch {
    return null
  }
}

/**
 * Resolves with the ID of the account and whether its email address is confirmed, or null for a token
 * that proves nothing. Rejects when Google's keys are out of reach, because then nobody knows.
 */
export function firebaseIdentity({ projectId, now = () => new Date(), fetch = globalThis.fetch }) {
  let keys = new Map(),
    askedAt = -Infinity,
    goodUntil = -Infinity,
    /** Why the last question failed, or null. */
    trouble = null
  async function refresh(time) {
    askedAt = time
    const response = await fetch(KEYS, { signal: AbortSignal.timeout(PATIENCE) })
    if (!response.ok) throw new Error('The keys answered ' + response.status)
    const list = (await response.json()).keys
    keys = new Map(list.map((jwk) => [jwk.kid, createPublicKey({ key: jwk, format: 'jwk' })]))
    goodUntil = time + Number(response.headers.get('cache-control')?.match(/max-age=(\d+)/)?.[1] ?? 0) * 1000
  }
  async function keyOf(kid, time) {
    const due = trouble || !keys.has(kid) ? time - askedAt >= PAUSE : time >= goodUntil
    if (due)
      trouble = await refresh(time).then(
        () => null,
        (error) => error,
      )
    // A key that was good an hour ago is better than no group at all.
    if (trouble && !keys.has(kid)) throw trouble
    return keys.get(kid)
  }
  return async function whoIs(token) {
    const parts = read(token)
    if (parts?.header?.alg !== 'RS256' || typeof parts.header.kid !== 'string') return null
    const time = now().getTime(),
      seconds = time / 1000
    const { aud, iss, sub, exp, iat, auth_time, email_verified } = parts.claims ?? {}
    const holds =
      aud === projectId &&
      iss === 'https://securetoken.google.com/' + projectId &&
      typeof sub === 'string' &&
      sub.length > 0 &&
      sub.length <= 128 &&
      exp > seconds &&
      iat <= seconds + SKEW &&
      auth_time <= seconds + SKEW
    if (!holds) return null
    const key = await keyOf(parts.header.kid, time)
    return key && verify('RSA-SHA256', parts.signed, key, parts.signature) ? { uid: sub, verified: email_verified === true } : null
  }
}
