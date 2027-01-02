# Group sharing

Friends share a link and see each other live on a map. Starting a group needs an [account](accounts.md) with a [confirmed email address](accounts.md#email-confirmation), and joining needs none. The link is `/m/<slug>#group=<code>`, and the code is the only key to the group. The website sends positions only while a map is open, and works without the service.

[Privacy](#privacy) · [On the map](#on-the-map) · [Requests](#requests) · [Where the code is](#where-the-code-is)

## Privacy

- **Whoever has the link can see the group.** They see the name, color, position, accuracy, heading, open mountain and time of everyone who was heard from in the last 30 minutes. They can look without showing a pin of their own.
- **A link cannot be withdrawn.** Nobody can remove another person or end the group. To shut someone out, leave and start a new group.
- **Only the last position is kept.** Each new one replaces the one before, so there is no track.
- **Leaving deletes the pin at once.** Without signal, the last position can stay visible for up to 30 minutes, and the panel says so.
- **Everything expires.** A position is due for deletion 24 hours after its last update. The group itself ends 12 to 24 hours after the last position. DynamoDB can delete days late, so the service checks the times itself and never shows what is too old.
- **The table holds no username and no email address.** About the account that started the group, it keeps only a hash of the account ID. Friends see only the name that someone typed for the group.
- **The table is encrypted** on the server side and has no backups. The service can read the positions, so this is not end-to-end encryption.
- **The log holds no names, codes or positions.** A failure writes only the name of the error.
- **The code is in the fragment of the address.** Browsers do not send that part when they ask for a page, and [analytics](../web/src/analytics.ts) removes it. Only the requests below carry the code.

## On the map

- **Nothing starts by itself.** The map asks for the GPS only after the visitor starts or joins a group.
- **Starting asks for an account.** Without one, or without a confirmed email address, the sign-in dialog opens, and the group starts right after it. Whoever opens a link only types a name.
- **The pin of the starter needs their sign-in.** If they sign out, the pin stops moving, and the panel asks them to sign in again. They still see the others, and the others go on.
- **Pace:** the page sends its position and reads the others, then waits 13 seconds.
- **In the background it is silent.** A hidden page stops the GPS and the requests. It catches up when it returns.
- **Age:** after one minute, a pin turns gray and says how old it is. After 20 minutes it leaves the map. The list keeps the friend until the service drops them after 30 minutes.
- **After a reload the group goes on** with the same pin and without a question. The browser remembers the name, the code and the token. If storage is blocked, the group lasts for one visit.
- **Another mountain keeps the group.** The explorer does not. Sharing stops there, and the pin ages until it disappears. The link leads back.
- **One browser is in one group.** Leaving, or starting another group, in one tab ends the sharing in the other tabs too.
- **No GPS:** until the phone has found its position, the panel says so, because nobody sees the visitor yet. Someone who refuses the GPS still sees the others.
- **No signal:** the last pins stay and get older. The page keeps trying.
- **Without a connection,** when the device itself knows that it has none, the page makes no requests. Nobody can start or join a group then: the panel says why, and the button is disabled. A group that is already running goes on when the connection returns. My location needs no connection. See [offline maps](offline-maps.md).
- **No button** appears where the browser has no GPS or the page is not secure.

## Requests

Answers are JSON and are never cached.

| Request | Success | Answer |
| --- | --- | --- |
| `POST /api/group/rooms` with `{ "slug": "…", "memberId": "…" }` | 201 | `roomId`, which is the code, and `slug` |
| `GET /api/group/rooms/<code>` | 200 | The group and its members, as below |
| `PUT /api/group/rooms/<code>/members/<id>` with a position | 200 | `memberId`, `updatedAt` |
| `DELETE /api/group/rooms/<code>/members/<id>` | 200 | `memberId`, `left`. Leaving twice is fine |

`slug` can be left out of the `POST`. `memberId` is the member ID that the starter will use for their own pin.

```json
{
  "roomId": "7K2M9QXR4T",
  "slug": "example-mountain",
  "now": "2026-12-29T17:00:05.000Z",
  "members": [
    {
      "memberId": "3f9c1e7a52b08d46",
      "name": "Ada",
      "color": "#4cc9f0",
      "slug": "example-mountain",
      "lat": 44.12346,
      "lon": -71.5,
      "accuracy_m": 8,
      "heading": null,
      "updatedAt": "2026-12-29T17:00:00.000Z"
    }
  ]
}
```

The outer `slug` is the mountain where the group started, or null. The list includes the person who asks, and the website leaves them out. `now` lets a browser with a wrong clock work out how old a position is.

**A position** has these fields and no others:

| Field | Value |
| --- | --- |
| `name` | 1 to 24 characters. The service removes control and invisible characters, `<` and `>` |
| `color` | Like `#12ab9f` |
| `slug` | The mountain that is open |
| `lat`, `lon` | Degrees, kept to five decimals, about a meter |
| `accuracy_m` | 0 to 100000 |
| `heading` | 0 to 360, or null. Optional |
| `age_s` | How old the position is, 0 to 1799 seconds. Optional |

**Headers for writes:**

- `x-amz-content-sha256` holds the SHA-256 of the body in hex, also for an empty body. CloudFront signs each request for the function but cannot hash a body.
- `x-member-token` goes with `PUT` and `DELETE`. It has 32 to 128 letters, digits, `_` or `-`. The browser makes it up, together with a member ID of 8 to 40 such characters. The first `PUT` ties the two together, and only that token can move or remove the pin. The table keeps only a hash of it. The token is not in `Authorization`, because CloudFront's signature replaces that header.
- `x-id-token` holds a Firebase ID token, which proves who is signed in. Two requests need it: the `POST` that starts a group, and the `PUT` of the member who started it. The `POST` also needs the token to say that the email address is confirmed. The `PUT` does not, so a running group goes on. Only the account that started the group can move that pin. `GET`, `DELETE` and the `PUT` of everyone else need none.

**Refusals** carry `{ "error": "…" }`:

| Status | Meaning |
| --- | --- |
| 400 | The address or the body is not valid |
| 401 | A token is missing, malformed or expired, or belongs to somebody else. "Sign in first" means the ID token |
| 405 | The address does not have this method |
| 409 | The group is full |
| 410 | The group has ended, or never existed |
| 413 | The body is longer than 2048 characters |
| 422 | "Confirm your email address first": the account cannot start a group yet |
| 503 | The table, or Google's list of public keys, is out of reach |

The function never answers 403 or 404, because the distribution replaces both with a page. So an unconfirmed address gets 422. The website takes any answer that is not JSON as a missing service.

**Limits:** a code has ten random characters, which hold 50 bits. A group has room for 20 people who were heard from in the last 30 minutes. Two people who join in the same instant can both take the last place. Pins of people who went quiet stay in the table for a day, and a group takes nobody new while it holds 100 of them. An account can start any number of groups.

**Groups without an owner:** a group from before there were accounts has no owner. It keeps working, and none of its pins needs an ID token.

## Where the code is

- [handler.mjs](../infra/group-share-lambda/handler.mjs) checks and answers requests. [store.mjs](../infra/group-share-lambda/store.mjs) reads and writes the table. [identity.mjs](../infra/group-share-lambda/identity.mjs) checks ID tokens with Google's public keys, and reads whether the email address is confirmed. [Hosting](../infra/README.md#group-sharing) covers the stack.
- [group.ts](../web/src/group.ts) talks to the service and the GPS for the website. [auth.ts](../web/src/auth.ts) gives it the account.
- [people.js](../engine/people.js) draws the button, the panel and the pins.
- [group-service.mjs](../test/fixtures/group-service.mjs) runs the real handler over a table in memory. The tests use it, so they need no AWS account.
