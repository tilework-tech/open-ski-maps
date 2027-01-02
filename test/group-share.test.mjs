// The group service, called the way CloudFront calls it.
import test from "node:test";
import assert from "node:assert/strict";
import {
  groupService,
  idTokenOf,
  memoryTable,
  unverifiedTokenOf,
} from "./fixtures/group-service.mjs";

const MINUTE = 60 * 1000,
  HOUR = 60 * MINUTE;
const ada = "ada-1234567890",
  adaToken = "a".repeat(43),
  bo = "bo-1234567890",
  boToken = "b".repeat(43);
const spot = {
  name: "Ada",
  color: "#ff5d73",
  slug: "testberg",
  lat: 12.34567,
  lon: -45.6789,
  accuracy_m: 8,
  heading: 90,
};

/** A service whose clock the test moves. */
function service(options) {
  let time = Date.UTC(2027, 0, 9, 15);
  const group = groupService({ now: () => new Date(time), ...options });
  return { ...group, wait: (ms) => (time += ms) };
}
async function withRoom(options) {
  const group = service(options);
  const roomId = await group.invite(),
    room = "/api/group/rooms/" + roomId;
  return {
    ...group,
    room,
    roomId,
    put: (id, token, change = {}) =>
      group.call("PUT", room + "/members/" + id, {
        token,
        body: { ...spot, ...change },
      }),
    leave: (id, token) =>
      group.call("DELETE", room + "/members/" + id, { token }),
    see: async () => (await group.call("GET", room)).json,
  };
}

test("a group starts with a code that nobody can guess", async () => {
  const { call } = service();
  const codes = new Set();
  for (let i = 0; i < 200; i++) {
    const { status, json } = await call("POST", "/api/group/rooms", {
      idToken: idTokenOf("ada"),
      body: { slug: "testberg", memberId: ada },
    });
    assert.equal(status, 201);
    // Ten letters and digits without look-alikes hold 50 bits.
    assert.match(json.roomId, /^[0-9A-HJKMNP-TV-Z]{10}$/);
    codes.add(json.roomId);
  }
  assert.equal(codes.size, 200);
  // No place in the code stays the same or counts up.
  for (let i = 0; i < 10; i++)
    assert.ok(new Set([...codes].map((c) => c[i])).size > 20, "place " + i);
});

test("a group can start without a mountain, but not with a malformed one", async () => {
  const { call } = service();
  const start = async (body) =>
    (
      await call("POST", "/api/group/rooms", {
        idToken: idTokenOf("ada"),
        body,
      })
    ).status;
  assert.equal(await start({ memberId: ada }), 201);
  for (const slug of ["../x", "", 7, "A", "x".repeat(81)])
    assert.equal(await start({ slug, memberId: ada }), 400, String(slug));
  // The pin of whoever starts it is known from the start.
  for (const memberId of [undefined, "", 7, "#room", "a b c d e f"])
    assert.equal(await start({ memberId }), 400, String(memberId));
});

test("only people who are signed in start a group", async () => {
  const { call, db } = service();
  for (const idToken of [undefined, "forged"]) {
    const { status, json } = await call("POST", "/api/group/rooms", {
      idToken,
      body: { slug: "testberg", memberId: ada },
    });
    assert.equal(status, 401);
    assert.match(json.error, /sign in/i);
  }
  assert.equal(db.items.size, 0);
});

test("starting a group needs a confirmed email address, but going on with one does not", async () => {
  const { call, db } = service(),
    start = (idToken) =>
      call("POST", "/api/group/rooms", {
        idToken,
        body: { slug: "testberg", memberId: ada },
      });
  const { status, json } = await start(unverifiedTokenOf("ada"));
  // The website tells this from a 401, which asks to sign in again. 403 would become a page.
  assert.equal(status, 422);
  assert.match(json.error, /email/i);
  assert.equal(db.items.size, 0);

  // A group from before the address counted keeps its pin.
  const { roomId } = (await start(idTokenOf("ada"))).json,
    { status: moved } = await call(
      "PUT",
      `/api/group/rooms/${roomId}/members/${ada}`,
      { token: adaToken, idToken: unverifiedTokenOf("ada"), body: spot },
    );
  assert.equal(moved, 200);
});

test("whoever started the group shares a position only while signed in, and friends need no account", async () => {
  const { call, db, wait } = service(),
    { json } = await call("POST", "/api/group/rooms", {
      idToken: idTokenOf("ada"),
      body: { slug: "testberg", memberId: ada },
    }),
    room = "/api/group/rooms/" + json.roomId;
  const put = async (id, token, idToken) =>
    (
      await call("PUT", room + "/members/" + id, {
        token,
        idToken,
        body: spot,
      })
    ).status;
  assert.equal(await put(ada, adaToken), 401);
  assert.equal(await put(ada, adaToken, idTokenOf("bo")), 401);
  assert.deepEqual((await call("GET", room)).json.members, []);
  assert.equal(await put(ada, adaToken, idTokenOf("ada")), 200);
  assert.equal(await put(bo, boToken), 200);
  assert.equal((await call("GET", room)).json.members.length, 2);

  // The group still knows whose it is after it was extended.
  wait(13 * HOUR);
  assert.equal(await put(bo, boToken), 200);
  wait(13 * HOUR);
  assert.equal(await put(ada, adaToken), 401);
  assert.equal(await put(ada, adaToken, idTokenOf("ada")), 200);

  // Leaving always works, and neither the answers nor the table name the account.
  assert.equal(
    (await call("DELETE", room + "/members/" + ada, { token: adaToken }))
      .status,
    200,
  );
  const answer = await call("GET", room);
  assert.deepEqual(Object.keys(answer.json).sort(), [
    "members",
    "now",
    "roomId",
    "slug",
  ]);
  assert.ok(
    [...db.items.values()].every(({ owner }) => !owner || owner.S !== "ada"),
  );
});

test("a group from before there were accounts goes on for everybody", async () => {
  const { call, db, wait } = service(),
    roomId = "0123456789",
    room = "/api/group/rooms/" + roomId;
  db.items.set(roomId + "/#room", {
    roomId: { S: roomId },
    memberId: { S: "#room" },
    slug: { S: "testberg" },
    ttl: { N: String(Date.UTC(2027, 0, 10, 15) / 1000) },
  });
  const put = async () =>
    (
      await call("PUT", room + "/members/" + ada, {
        token: adaToken,
        body: spot,
      })
    ).status;
  assert.equal(await put(), 200);
  wait(20 * HOUR);
  assert.equal(await put(), 200);
  // That extended it.
  wait(20 * HOUR);
  assert.equal(await put(), 200);
});

test("people in a group see each other", async () => {
  const { put, see, roomId } = await withRoom();
  assert.equal((await put(ada, adaToken)).status, 200);
  await put(bo, boToken, { name: "Bo", heading: null, lat: 12.35 });
  const seen = await see();
  assert.equal(seen.roomId, roomId);
  assert.equal(seen.slug, "testberg");
  assert.deepEqual(
    seen.members.map(({ memberId, name, lat, lon, heading }) => ({
      memberId,
      name,
      lat,
      lon,
      heading,
    })),
    [
      { memberId: ada, name: "Ada", lat: 12.34567, lon: -45.6789, heading: 90 },
      { memberId: bo, name: "Bo", lat: 12.35, lon: -45.6789, heading: null },
    ],
  );
});

test("a new position replaces the last one", async () => {
  const { put, see, wait } = await withRoom();
  await put(ada, adaToken);
  wait(13000);
  await put(ada, adaToken, { lat: 12.4 });
  const { members, now } = await see();
  assert.equal(members.length, 1);
  assert.equal(members[0].lat, 12.4);
  assert.equal(members[0].updatedAt, now);
});

test("a position that is already old when it arrives says so", async () => {
  const { put, see } = await withRoom();
  await put(ada, adaToken, { age_s: 180 });
  const { members, now } = await see();
  assert.equal(Date.parse(now) - Date.parse(members[0].updatedAt), 180000);
});

test("nobody can move or remove another person's pin", async () => {
  const { put, leave, see } = await withRoom();
  await put(ada, adaToken);
  assert.equal((await put(ada, boToken, { lat: 0 })).status, 401);
  assert.equal((await leave(ada, boToken)).status, 401);
  const { members } = await see();
  assert.equal(members[0].lat, spot.lat);
});

test("writes without a strong token are refused", async () => {
  const { put, leave, see } = await withRoom();
  for (const token of [undefined, "short", "x".repeat(200), "ü".repeat(43)]) {
    assert.equal((await put(ada, token)).status, 401, String(token));
    assert.equal((await leave(ada, token)).status, 401, String(token));
  }
  assert.deepEqual((await see()).members, []);
});

test("a token never leaves the service and is never stored as it is", async () => {
  const { call, put, room, db, logged } = await withRoom();
  const answers = [(await put(ada, adaToken)).text];
  answers.push((await call("GET", room)).text);
  assert.doesNotMatch(answers.join(), /token|hash/i);
  assert.ok(!answers.join().includes(adaToken));
  assert.ok(!JSON.stringify([...db.items.values()]).includes(adaToken));
  assert.deepEqual(logged, []);
});

test("leaving removes the pin at once, and leaving twice is fine", async () => {
  const { put, leave, see } = await withRoom();
  await put(ada, adaToken);
  await put(bo, boToken);
  assert.equal((await leave(ada, adaToken)).status, 200);
  assert.equal((await leave(ada, adaToken)).status, 200);
  assert.deepEqual(
    (await see()).members.map((m) => m.memberId),
    [bo],
  );
});

test("a group holds twenty people, and a place opens when one goes quiet or leaves", async () => {
  const { put, leave, see, wait } = await withRoom();
  const person = (i) => [
    "person-" + String(i).padStart(4, "0"),
    "t".repeat(40) + i,
  ];
  for (let i = 0; i < 20; i++)
    assert.equal((await put(...person(i))).status, 200, "person " + i);
  assert.equal((await see()).members.length, 20);
  assert.equal((await put(...person(20))).status, 409);
  // Those inside still move.
  assert.equal((await put(...person(3))).status, 200);
  await leave(...person(0));
  assert.equal((await put(...person(20))).status, 200);
  assert.equal((await put(...person(21))).status, 409);
  wait(31 * MINUTE);
  assert.equal((await put(...person(21))).status, 200);
});

test("a group cannot grow without end, however its members come and go", async () => {
  const { put, wait, db } = await withRoom();
  let refused = 0;
  for (let round = 0; round < 12; round++) {
    for (let i = 0; i < 20; i++) {
      const id = `visitor-${round}-${i}-`.padEnd(16, "x");
      const { status } = await put(id, id.repeat(3));
      if (status === 409) refused++;
    }
    wait(31 * MINUTE);
  }
  assert.ok(refused > 0);
  assert.ok(db.items.size <= 101, db.items.size + " items");
});

test("someone out of reach stays for half an hour, then drops out", async () => {
  const { put, see, wait } = await withRoom();
  await put(ada, adaToken);
  wait(29 * MINUTE);
  await put(bo, boToken);
  assert.equal((await see()).members.length, 2);
  wait(2 * MINUTE);
  assert.deepEqual(
    (await see()).members.map((m) => m.memberId),
    [bo],
  );
  // Back in reach, with the same pin.
  assert.equal((await put(ada, adaToken)).status, 200);
  assert.equal((await see()).members.length, 2);
});

test("everything is due for deletion a day after the last sign of life", async () => {
  const { put, wait, db } = await withRoom();
  wait(5 * HOUR);
  await put(ada, adaToken);
  const seconds = Date.UTC(2027, 0, 9, 20) / 1000;
  for (const item of db.items.values()) {
    const left = Number(item.ttl.N) - seconds;
    assert.ok(left > 0 && left <= 24 * 3600, item.memberId.S + " " + left);
  }
});

test("a group in use outlives its first day, and an unused one ends", async () => {
  const { put, see, call, room, wait } = await withRoom();
  for (let hour = 0; hour < 30; hour++) {
    assert.equal((await put(ada, adaToken)).status, 200, "hour " + hour);
    wait(HOUR);
  }
  assert.equal((await see()).slug, "testberg");
  // DynamoDB can take days to delete what is due, so the item is still there.
  wait(25 * HOUR);
  assert.equal((await call("GET", room)).status, 410);
  assert.equal((await put(ada, adaToken)).status, 410);
});

test("a code that nobody was given leads nowhere", async () => {
  const { call } = await withRoom();
  const other = "/api/group/rooms/0000000000";
  assert.equal((await call("GET", other)).status, 410);
  const answer = await call("PUT", other + "/members/" + ada, {
    token: adaToken,
    body: spot,
  });
  assert.equal(answer.status, 410);
});

test("a position must be complete, possible and nothing more", async () => {
  const { put, see } = await withRoom();
  for (const change of [
    { lat: 90.1 },
    { lat: "12" },
    { lat: null },
    { lon: -181 },
    { accuracy_m: -1 },
    { accuracy_m: 1e6 },
    { heading: 361 },
    { heading: "north" },
    { age_s: -5 },
    { age_s: 99999 },
    // Nobody would ever see it, so it must not take room.
    { age_s: 1800 },
    { name: "" },
    { name: " \u0000\u202e " },
    { name: "x".repeat(25) },
    { name: { toString: 1 } },
    { color: "red" },
    { color: "#fff;background:url(//x)" },
    { slug: "../../x" },
    { slug: undefined },
    { email: "someone" },
    { ttl: 9999999999 },
    { updatedAt: "2030-01-01T00:00:00Z" },
  ])
    assert.equal(
      (await put(ada, adaToken, change)).status,
      400,
      JSON.stringify(change),
    );
  assert.deepEqual((await see()).members, []);
});

test("a name is plain text of up to 24 characters", async () => {
  const { put, see } = await withRoom();
  const shown = async (name) => {
    assert.equal((await put(ada, adaToken, { name })).status, 200, name);
    return (await see()).members[0].name;
  };
  assert.equal(await shown("  Zoë \u0007\u202e  K. "), "Zoë K.");
  assert.equal(await shown("<b>Bo</b>"), "bBo/b");
  assert.equal(await shown("⛷".repeat(24)), "⛷".repeat(24));
});

test("requests that make no sense get a plain answer, never the site's page", async () => {
  const { call, room } = await withRoom();
  const member = room + "/members/" + ada;
  const answers = [
    await call("GET", "/api/group/"),
    await call("GET", "/api/group/rooms"),
    await call("GET", "/api/group/rooms/short"),
    await call("GET", room + "/members"),
    await call("GET", member),
    await call("PATCH", member, { token: adaToken, body: spot }),
    await call("DELETE", room),
    await call("PUT", room + "/members/%23room", {
      token: adaToken,
      body: spot,
    }),
    await call("PUT", member, { token: adaToken, body: "{" }),
    await call("PUT", member, { token: adaToken, body: "[]" }),
    await call("PUT", member, { token: adaToken, body: "null" }),
    await call("PUT", member, { token: adaToken }),
    await call("PUT", member, {
      token: adaToken,
      body: { ...spot, name: "x".repeat(5000) },
    }),
  ];
  for (const { status, json, headers } of answers) {
    assert.ok([400, 405, 413].includes(status), String(status));
    assert.equal(typeof json.error, "string");
    assert.match(headers["content-type"], /json/);
  }
});

test("no answer is ever kept by a cache", async () => {
  const { call, room, put } = await withRoom();
  for (const { headers } of [
    await call("GET", room),
    await put(ada, adaToken),
    await call("GET", "/api/group/rooms/0000000000"),
  ])
    assert.equal(headers["cache-control"], "no-store");
});

test("a body that arrives in base64 is read too", async () => {
  const { handler, room, see } = await withRoom();
  const { statusCode } = await handler({
    rawPath: room + "/members/" + ada,
    requestContext: { http: { method: "PUT" } },
    headers: { "x-member-token": adaToken },
    body: Buffer.from(JSON.stringify(spot)).toString("base64"),
    isBase64Encoded: true,
  });
  assert.equal(statusCode, 200);
  assert.equal((await see()).members.length, 1);
});

test("when the table is out of reach the answer says so, and the log names nobody", async () => {
  const table = memoryTable();
  const { put, call, room, logged, roomId } = await withRoom({ table });
  table.query = async () => {
    throw Object.assign(new Error(`Throttled for ${roomId} Ada`), {
      name: "ThrottlingException",
    });
  };
  assert.equal((await call("GET", room)).status, 503);
  assert.equal((await put(ada, adaToken)).status, 503);
  assert.match(logged.join(), /ThrottlingException/);
  assert.ok(!logged.join().includes(roomId) && !logged.join().includes("Ada"));
});
