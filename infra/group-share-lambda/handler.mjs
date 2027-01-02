// Answers /api/group/*: friends who share a link see each other's position on a map. Only people with
// an account and a confirmed email address start a room. Whoever has its code can see it and join without one, and only the holder of
// a member's token can move or remove that member's pin. docs/group-sharing.md describes the requests.
import { createHash, randomBytes } from 'node:crypto'

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE
/** People who were not heard from for this long are no longer listed. */
const ACTIVE_MS = 30 * MINUTE
/** Everything is due for deletion this long after the last sign of life. */
const KEEP_MS = 24 * HOUR
const MOST_PEOPLE = 20
/** Pins of people who went quiet stay in the table for a day. This many end the growth of a room. */
const MOST_PINS = 100
const LONGEST_BODY = 2048
const LONGEST_NAME = 24

// Crockford's base 32 leaves out I, L, O and U. Ten characters hold 50 random bits.
const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const ROOM = /^[0-9A-HJKMNP-TV-Z]{10}$/
const MEMBER = /^[A-Za-z0-9_-]{8,40}$/
const TOKEN = /^[A-Za-z0-9_-]{32,128}$/
const SLUG = /^[a-z0-9-]{1,80}$/

/** A request that cannot be served. The distribution replaces 403 and 404 with a page, so neither is used. */
class Refusal extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
const insist = (holds, message) => {
  if (!holds) throw new Refusal(400, message)
}

const reply = (statusCode, body) => ({
  statusCode,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  body: JSON.stringify(body),
})

function bodyOf(event) {
  if (!event.body) return {}
  const text = event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body
  if (text.length > LONGEST_BODY) throw new Refusal(413, 'The request is too long')
  let body
  try {
    body = JSON.parse(text)
  } catch {
    throw new Refusal(400, 'The request is not JSON')
  }
  insist(body && typeof body === 'object' && !Array.isArray(body), 'The request is not an object')
  return body
}

function only(body, fields) {
  for (const field of Object.keys(body)) insist(fields.includes(field), 'The request has an unknown field')
}

const within = (value, low, high) => typeof value === 'number' && value >= low && value <= high
const round = (value, digits) => Number(value.toFixed(digits))

/** Plain text on one line, without controls, invisible marks, direction changes or angle brackets. */
function plain(name) {
  insist(typeof name === 'string', 'The name is not text')
  const text = name
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\u061c\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\ufeff<>]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
  insist(text && [...text].length <= LONGEST_NAME, `The name needs 1 to ${LONGEST_NAME} characters`)
  return text
}

/** A checked position. `age_s` says how old it is, because the clock of a phone can be wrong. */
function positionOf(body) {
  only(body, ['name', 'color', 'slug', 'lat', 'lon', 'accuracy_m', 'heading', 'age_s'])
  const { color, slug, lat, lon, accuracy_m, heading = null, age_s = 0 } = body
  insist(typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color), 'The color is not like #12ab9f')
  insist(typeof slug === 'string' && SLUG.test(slug), 'The mountain is not valid')
  insist(within(lat, -90, 90) && within(lon, -180, 180), 'The position is not on Earth')
  insist(within(accuracy_m, 0, 100000), 'The accuracy is not valid')
  insist(heading === null || within(heading, 0, 360), 'The heading is not valid')
  insist(within(age_s, 0, ACTIVE_MS / 1000 - 1), 'The age is not valid')
  const person = {
    name: plain(body.name),
    color: color.toLowerCase(),
    slug,
    // Five decimals are about a meter, which is finer than any phone knows.
    lat: round(lat, 5),
    lon: round(lon, 5),
    accuracy_m: Math.round(accuracy_m),
    heading: heading === null ? null : Math.round(heading),
  }
  return { person, age: age_s * 1000 }
}

const hashOf = (text) => createHash('sha256').update(text).digest('hex')
function tokenHash(event) {
  const token = event.headers?.['x-member-token'] ?? ''
  if (!TOKEN.test(token)) throw new Refusal(401, 'The token is missing or malformed')
  return hashOf(token)
}

/** `store` keeps the rooms, see store.mjs. `whoIs` reads an ID token, see identity.mjs. */
export function createHandler({ store, whoIs, now = () => new Date(), log = console.error }) {
  const newRoom = () => Array.from(randomBytes(10), (byte) => LETTERS[byte % 32]).join('')
  const stranger = () => new Refusal(401, 'This pin belongs to somebody else')

  /** What is in a room now. DynamoDB can take days to delete what is due, so leave that out here. */
  async function open(roomId, time) {
    const { room, members } = await store.read(roomId)
    if (!room || room.expires <= time) throw new Refusal(410, 'This group has ended')
    return { room, members: members.filter((m) => time - m.updatedAt < ACTIVE_MS), pins: members }
  }

  /** The account of the sender. Its ID is a hash, because the table need not know people. */
  async function account(event) {
    // The signature of the distribution replaces the Authorization header.
    const person = await whoIs(event.headers?.['x-id-token'])
    if (!person) throw new Refusal(401, 'Sign in first')
    return { owner: hashOf(person.uid), verified: person.verified }
  }

  async function start(event, time) {
    const { owner, verified } = await account(event)
    if (!verified) throw new Refusal(422, 'Confirm your email address first')
    const body = bodyOf(event)
    only(body, ['slug', 'memberId'])
    const { slug = null, memberId } = body
    insist(slug === null || (typeof slug === 'string' && SLUG.test(slug)), 'The mountain is not valid')
    insist(typeof memberId === 'string' && MEMBER.test(memberId), 'The member is not valid')
    const roomId = newRoom()
    // The pin of the owner moves only for the owner's account.
    await store.saveRoom({ roomId, slug, owner, ownerPin: memberId, expires: time + KEEP_MS })
    return reply(201, { roomId, slug })
  }

  async function list(roomId, time) {
    const { room, members } = await open(roomId, time)
    return reply(200, {
      roomId,
      slug: room.slug,
      now: new Date(time).toISOString(),
      members: members.map(({ tokenHash, updatedAt, ...member }) => ({ ...member, updatedAt: new Date(updatedAt).toISOString() })),
    })
  }

  async function move(event, roomId, memberId, time) {
    const hash = tokenHash(event)
    const { person, age } = positionOf(bodyOf(event))
    const { room, members, pins } = await open(roomId, time)
    if (memberId === room.ownerPin && (await account(event)).owner !== room.owner) throw stranger()
    const others = members.filter((m) => m.memberId !== memberId)
    const isNew = !pins.some((m) => m.memberId === memberId)
    // Two people who join in the same instant can both take the last place. That does no harm.
    if (others.length >= MOST_PEOPLE || (isNew && pins.length >= MOST_PINS)) throw new Refusal(409, `This group is full (${MOST_PEOPLE} people)`)
    const updatedAt = time - age
    const saved = await store.saveMember({ roomId, memberId, ...person, updatedAt, tokenHash: hash, expires: time + KEEP_MS })
    if (!saved) throw stranger()
    // The room must last as long as its people. Once in twelve hours is enough to say so.
    if (room.expires - time < KEEP_MS / 2) {
      const { slug, owner, ownerPin } = room
      // A room from before there were accounts has no owner.
      await store.saveRoom({ roomId, slug, ...(owner && { owner, ownerPin }), expires: time + KEEP_MS }, { again: true })
    }
    return reply(200, { memberId, updatedAt: new Date(updatedAt).toISOString() })
  }

  async function leave(event, roomId, memberId) {
    if (!(await store.removeMember(roomId, memberId, tokenHash(event)))) throw stranger()
    return reply(200, { memberId, left: true })
  }

  async function answer(event) {
    const { method } = event.requestContext.http
    const time = now().getTime()
    const [, roomId, , memberId] = event.rawPath.match(/^\/api\/group\/rooms(?:\/([^/]+)(\/members\/([^/]+))?)?$/) ?? []
    const rooms = event.rawPath === '/api/group/rooms'
    insist(rooms || ROOM.test(roomId ?? ''), 'The address names no group')
    insist(memberId === undefined || MEMBER.test(memberId), 'The address names no member')
    if (rooms && method === 'POST') return start(event, time)
    if (roomId && !memberId && (method === 'GET' || method === 'HEAD')) return list(roomId, time)
    if (memberId && method === 'PUT') return move(event, roomId, memberId, time)
    if (memberId && method === 'DELETE') return leave(event, roomId, memberId)
    throw new Refusal(405, 'This address does not do that')
  }

  return async function handler(event) {
    try {
      return await answer(event)
    } catch (error) {
      if (error instanceof Refusal) return reply(error.status, { error: error.message })
      // The message of an error can quote the request, so the log gets only its name.
      log(`The group service failed: ${error.name}`)
      return reply(503, { error: 'Group sharing is out of reach' })
    }
  }
}
