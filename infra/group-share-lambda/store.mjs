// Keeps rooms in one DynamoDB table. A room has one item of its own and one for each member. The ID of
// the room's own item is not a valid member ID, so nobody can write to it.
const ROOM_ITEM = '#room'

const text = (value) => ({ S: value })
const number = (value) => ({ N: String(value) })
/** The table deletes an item some time after `ttl`, in seconds. */
const due = (expires) => number(Math.floor(expires / 1000))

const fromItem = (item) => Object.fromEntries(Object.entries(item).map(([key, value]) => [key, 'N' in value ? Number(value.N) : 'NULL' in value ? null : value.S]))
const toItem = (fields) =>
  Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, value === null ? { NULL: true } : typeof value === 'number' ? number(value) : text(value)]))

/** Whether a write went through. False means that its condition did not hold. */
async function accepted(write) {
  try {
    await write
    return true
  } catch (error) {
    if (error.name === 'ConditionalCheckFailedException') return false
    throw error
  }
}

/** `db` has `query`, `put` and `remove`, which take the inputs of DynamoDB's commands. */
export function roomStore(db, table) {
  const own = (hash) => ({
    ConditionExpression: 'attribute_not_exists(memberId) OR tokenHash = :hash',
    ExpressionAttributeValues: { ':hash': text(hash) },
  })
  return {
    async read(roomId) {
      const items = []
      let next
      do {
        const page = await db.query({
          TableName: table,
          KeyConditionExpression: 'roomId = :room',
          ExpressionAttributeValues: { ':room': text(roomId) },
          ConsistentRead: true,
          ...(next && { ExclusiveStartKey: next }),
        })
        items.push(...page.Items)
        next = page.LastEvaluatedKey
      } while (next)
      const all = items.map(fromItem).map(({ ttl, roomId, ...item }) => ({ ...item, expires: ttl * 1000 }))
      return {
        room: all.find((item) => item.memberId === ROOM_ITEM),
        members: all.filter((item) => item.memberId !== ROOM_ITEM).map(({ expires, ...member }) => member),
      }
    },
    /** Without `again`, a code that is already in use is an error. */
    async saveRoom({ expires, ...room }, { again = false } = {}) {
      await db.put({
        TableName: table,
        Item: { ...toItem({ ...room, memberId: ROOM_ITEM }), ttl: due(expires) },
        ...(!again && { ConditionExpression: 'attribute_not_exists(roomId)' }),
      })
    },
    /** False when the member exists and has another token. */
    saveMember: ({ expires, ...member }) => accepted(db.put({ TableName: table, Item: { ...toItem(member), ttl: due(expires) }, ...own(member.tokenHash) })),
    /** False when the member has another token. A member who is already gone is no problem. */
    removeMember: (roomId, memberId, hash) => accepted(db.remove({ TableName: table, Key: { roomId: text(roomId), memberId: text(memberId) }, ...own(hash) })),
  }
}
