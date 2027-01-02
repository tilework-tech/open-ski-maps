// The group service as it runs in AWS, with a table in memory behind it.
import { createHash } from "node:crypto";
import { createHandler } from "../../infra/group-share-lambda/handler.mjs";
import { roomStore } from "../../infra/group-share-lambda/store.mjs";

/** The error that DynamoDB gives when the condition of a write does not hold. */
const refused = () =>
  Object.assign(new Error("The conditional request failed"), {
    name: "ConditionalCheckFailedException",
  });

/** Whether an item meets a condition such as "attribute_not_exists(a) OR b = :b". */
function holds(condition, item, values = {}) {
  if (!condition) return true;
  return condition.split(" OR ").some((term) => {
    const missing = term.match(/^attribute_not_exists\((\w+)\)$/);
    if (missing) return item?.[missing[1]] === undefined;
    const equal = term.match(/^(\w+) = (:\w+)$/);
    if (!equal) throw new Error("The table does not know: " + term);
    return !!item && item[equal[1]]?.S === values[equal[2]].S;
  });
}

/** A table that keeps DynamoDB's rules for keys, conditions and pages. */
export function memoryTable({ page = 7 } = {}) {
  const items = new Map();
  const keyOf = ({ roomId, memberId }) => roomId.S + "/" + memberId.S;
  return {
    items,
    async query({ KeyConditionExpression, ...input }) {
      if (KeyConditionExpression !== "roomId = :room")
        throw new Error("The table does not know: " + KeyConditionExpression);
      const found = [...items.values()]
        .filter(
          (i) => i.roomId.S === input.ExpressionAttributeValues[":room"].S,
        )
        .sort((a, b) => (a.memberId.S < b.memberId.S ? -1 : 1));
      const from = input.ExclusiveStartKey
        ? found.findIndex((i) => keyOf(i) === keyOf(input.ExclusiveStartKey)) +
          1
        : 0;
      const Items = structuredClone(found.slice(from, from + page)),
        last = Items.at(-1);
      return from + page < found.length
        ? {
            Items,
            LastEvaluatedKey: { roomId: last.roomId, memberId: last.memberId },
          }
        : { Items };
    },
    async put({ Item, ConditionExpression, ExpressionAttributeValues }) {
      const old = items.get(keyOf(Item));
      if (!holds(ConditionExpression, old, ExpressionAttributeValues))
        throw refused();
      items.set(keyOf(Item), structuredClone(Item));
      return {};
    },
    async remove({ Key, ConditionExpression, ExpressionAttributeValues }) {
      const old = items.get(keyOf(Key));
      if (!holds(ConditionExpression, old, ExpressionAttributeValues))
        throw refused();
      items.delete(keyOf(Key));
      return {};
    },
  };
}

/** The ID token of an invented account, as `groupService` knows them. */
export const idTokenOf = (uid) => "signed-in-" + uid;
/** The same for an account whose email address is not confirmed. */
export const unverifiedTokenOf = (uid) => "unverified-" + uid;

/**
 * Calls the function with the event that a function URL gives it.
 * @param {{ now?: () => Date, table?: ReturnType<typeof memoryTable>, whoIs?: (token?: string) => Promise<{ uid: string, verified: boolean } | null> }} [options]
 */
export function groupService({
  now = () => new Date(),
  table,
  whoIs = async (token) => {
    const [, kind, uid] = token?.match(/^(signed-in|unverified)-(\w+)$/) ?? [];
    return uid ? { uid, verified: kind === "signed-in" } : null;
  },
} = {}) {
  const db = table ?? memoryTable(),
    logged = [];
  const handler = createHandler({
    store: roomStore(db, "rooms"),
    whoIs,
    now,
    log: (line) => logged.push(line),
  });
  /**
   * @param {string} method
   * @param {string} path
   * @param {{ body?: unknown, token?: string, idToken?: string, headers?: Record<string, string> }} [request]
   */
  async function call(
    method,
    path,
    { body, token, idToken, headers = {} } = {},
  ) {
    const answer = await handler({
      rawPath: path,
      requestContext: { http: { method } },
      headers: {
        ...(token && { "x-member-token": token }),
        ...(idToken && { "x-id-token": idToken }),
        ...headers,
      },
      ...(body !== undefined && {
        body: typeof body === "string" ? body : JSON.stringify(body),
      }),
      isBase64Encoded: false,
    });
    return {
      status: answer.statusCode,
      headers: answer.headers,
      text: answer.body,
      json: JSON.parse(answer.body),
    };
  }
  /** The code of a group that somebody with an account started. */
  async function invite(slug = "testberg") {
    const { json } = await call("POST", "/api/group/rooms", {
      idToken: idTokenOf("host"),
      body: { slug, memberId: "host-12345678" },
    });
    return json.roomId;
  }
  return { call, invite, handler, logged, db };
}

const sha256 = (text) => createHash("sha256").update(text).digest("hex");

/**
 * The service behind the site's own address, with the rules of the distribution:
 * every 403 and 404 becomes a page, and so does everything before the stack has
 * the function. A write must carry the hash of its body, or the function's URL
 * refuses it.
 */
export function distribution(service) {
  /** @typedef {{ method: string, path: string, headers?: Record<string, string>, body?: string }} Request */
  /** @type {{ status: number, headers: Record<string, string>, body: string }} */
  const page = {
    status: 404,
    headers: { "content-type": "text/html" },
    body: "<!doctype html>",
  };
  const site = {
    deployed: true,
    /** @type {Request[]} */
    requests: [],
    /** @param {Request} request */
    async answer({ method, path, headers = {}, body }) {
      site.requests.push({ method, path, body });
      if (!site.deployed) return page;
      if (
        !["GET", "HEAD"].includes(method) &&
        headers["x-amz-content-sha256"] !== sha256(body ?? "")
      )
        return page;
      const { statusCode, ...answer } = await service.handler({
        rawPath: path,
        requestContext: { http: { method } },
        // The signature of the distribution replaces this one.
        headers: { ...headers, authorization: "AWS4-HMAC-SHA256" },
        body,
        isBase64Encoded: false,
      });
      return [403, 404].includes(statusCode)
        ? page
        : { status: statusCode, headers: answer.headers, body: answer.body };
    },
  };
  return site;
}
