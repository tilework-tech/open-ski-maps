// The entry of the function. build.mjs puts it in one file.
import { DeleteItemCommand, DynamoDBClient, PutItemCommand, QueryCommand } from '@aws-sdk/client-dynamodb'
import { createHandler } from './handler.mjs'
import { roomStore } from './store.mjs'

const client = new DynamoDBClient({})
const db = {
  query: (input) => client.send(new QueryCommand(input)),
  put: (input) => client.send(new PutItemCommand(input)),
  remove: (input) => client.send(new DeleteItemCommand(input)),
}

export const handler = createHandler({ store: roomStore(db, process.env.TABLE) })
