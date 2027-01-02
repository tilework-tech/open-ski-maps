// The rules of the database, asked by clients that do not follow the app.
import { readFileSync } from "node:fs";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  Timestamp,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Firestore,
} from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

let env: RulesTestEnvironment;
beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-open-ski-maps",
    firestore: {
      rules: readFileSync("firestore.rules", "utf8"),
      host: "127.0.0.1",
      port: 8790,
    },
  });
});
beforeEach(() => env.clearFirestore());
afterAll(() => env.cleanup());

/** Somebody who is signed in, with a confirmed email address unless the test says otherwise. */
const as = (uid: string, token: object = { email_verified: true }) =>
  env.authenticatedContext(uid, token).firestore() as unknown as Firestore;
const visitor = () =>
  env.unauthenticatedContext().firestore() as unknown as Firestore;
const now = () => serverTimestamp();
const dayFromNow = (days: number) =>
  new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);

function claim(db: Firestore, uid: string, handle: string, user: object = {}) {
  const batch = writeBatch(db);
  batch.set(doc(db, "usernames", handle), { uid, createdAt: now() });
  batch.set(doc(db, "users", uid), {
    handle,
    createdAt: now(),
    updatedAt: now(),
    ...user,
  });
  return batch.commit();
}
function rename(
  db: Firestore,
  uid: string,
  from: string,
  to: string,
  { release = true } = {},
) {
  const batch = writeBatch(db);
  batch.set(doc(db, "usernames", to), { uid, createdAt: now() });
  batch.update(doc(db, "users", uid), { handle: to, updatedAt: now() });
  if (release) batch.delete(doc(db, "usernames", from));
  return batch.commit();
}
const note = (change: object = {}) => ({
  authorId: "ada",
  handle: "ada_skis",
  mountainSlug: "testberg",
  mountainName: "Testberg",
  skiDate: "2027-01-01",
  body: "Wind-packed on top, soft below the trees.",
  category: "conditions",
  targetType: "mountain",
  createdAt: now(),
  updatedAt: now(),
  ...change,
});
const TODAY = dayFromNow(0);
const idOf = (count = 1, uid = "ada", day = TODAY) => `${uid}_${day}_${count}`;
/** What counts the posts of a person. */
const limits = (change: object = {}) => ({
  lastPostAt: now(),
  day: TODAY,
  dayCount: 1,
  ...change,
});
/** Posts as the app does: the post and the count of its author go together. */
function post(
  db: Firestore,
  change: object = {},
  { uid = "ada", count = 1, id = idOf(count, uid) } = {},
) {
  const batch = writeBatch(db);
  batch.set(doc(db, "posts", id), note(change));
  batch.set(doc(db, "postLimits", uid), limits({ dayCount: count }));
  return batch.commit();
}
/** Writes past the rules, as an administrator does. */
const put = (path: string, fields: object) =>
  env.withSecurityRulesDisabled((context) =>
    setDoc(doc(context.firestore() as unknown as Firestore, path), fields, {
      merge: true,
    }),
  );
/** Lets time go by since the last post of a person. */
const pause = (seconds = 31, uid = "ada") =>
  put("postLimits/" + uid, {
    lastPostAt: Timestamp.fromMillis(Date.now() - seconds * 1000),
  });
/** Ada, who has a handle, and her database. */
async function ada() {
  const db = as("ada");
  await assertSucceeds(claim(db, "ada", "ada_skis"));
  return db;
}

test("a handle is claimed together with its profile, and everybody can look it up", async () => {
  await ada();
  const owner = await assertSucceeds(
    getDoc(doc(visitor(), "usernames", "ada_skis")),
  );
  expect(owner.data()!.uid).toBe("ada");
  expect(
    (await assertSucceeds(getDoc(doc(visitor(), "users", "ada")))).data()!
      .handle,
  ).toBe("ada_skis");
});
test("half a claim is refused, from either side", async () => {
  const db = as("ada");
  await assertFails(
    setDoc(doc(db, "usernames", "ada_skis"), { uid: "ada", createdAt: now() }),
  );
  await assertFails(
    setDoc(doc(db, "users", "ada"), {
      handle: "ada_skis",
      createdAt: now(),
      updatedAt: now(),
    }),
  );
});
test("nobody takes a handle that is in use, or claims one for somebody else", async () => {
  await ada();
  await assertFails(claim(as("bo"), "bo", "ada_skis"));
  await assertFails(claim(as("bo"), "cleo", "cleo"));
  await assertFails(claim(visitor(), "bo", "bo_skis"));
});
test("of two people who claim a handle at the same time, one gets it", async () => {
  const results = await Promise.allSettled([
    claim(as("ada"), "ada", "powder"),
    claim(as("bo"), "bo", "powder"),
  ]);
  expect(results.map((r) => r.status).sort()).toEqual([
    "fulfilled",
    "rejected",
  ]);
});
test.each(["ab", "a".repeat(21), "Ada", "ada-skis", "ada skis", "ädä"])(
  'the handle "%s" is refused',
  async (handle) => {
    await assertFails(claim(as("ada"), "ada", handle));
  },
);
test("a profile takes a display name, and nothing that the app does not know", async () => {
  await assertSucceeds(
    claim(as("ada"), "ada", "ada_skis", { displayName: "Ada" }),
  );
  await assertFails(claim(as("bo"), "bo", "bo_skis", { displayName: "" }));
  await assertFails(
    claim(as("bo"), "bo", "bo_skis", { email: "bo@example.com" }),
  );
  await assertFails(
    claim(as("bo"), "bo", "bo_skis", { createdAt: Timestamp.fromMillis(0) }),
  );
});
test("a new handle frees the old one, for anybody", async () => {
  const db = await ada();
  await assertSucceeds(rename(db, "ada", "ada_skis", "ada_rides"));
  expect((await getDoc(doc(db, "usernames", "ada_skis"))).exists()).toBe(false);
  await assertSucceeds(claim(as("bo"), "bo", "ada_skis"));
});
test("nobody keeps two handles, or gives up the one in use", async () => {
  const db = await ada();
  await assertFails(
    rename(db, "ada", "ada_skis", "ada_rides", { release: false }),
  );
  await assertFails(deleteDoc(doc(db, "usernames", "ada_skis")));
  await assertFails(deleteDoc(doc(db, "users", "ada")));
});
test("a stranger cannot rename or release", async () => {
  await ada();
  const bo = as("bo");
  await assertSucceeds(claim(bo, "bo", "bo_skis"));
  await assertFails(deleteDoc(doc(bo, "usernames", "ada_skis")));
  await assertFails(
    updateDoc(doc(bo, "users", "ada"), { handle: "bo_skis", updatedAt: now() }),
  );
  await assertFails(updateDoc(doc(bo, "usernames", "ada_skis"), { uid: "bo" }));
});
test("the list of people is not public", async () => {
  await ada();
  for (const name of ["users", "usernames", "reports"])
    await assertFails(getDocs(query(collection(as("ada"), name), limit(1))));
});

test("a post is public at once, and everyone can read the feed", async () => {
  const db = await ada();
  await assertSucceeds(post(db));
  const feed = query(
    collection(visitor(), "posts"),
    orderBy("createdAt", "desc"),
    limit(20),
  );
  expect((await assertSucceeds(getDocs(feed))).size).toBe(1);
  // Nobody empties the collection with one request.
  await assertFails(getDocs(collection(visitor(), "posts")));
});
test("a note can be about a feature or a pin", async () => {
  const db = await ada();
  await assertSucceeds(
    post(db, {
      targetType: "trail",
      targetId: "way/12",
      targetName: "Superstar",
    }),
  );
  await pause();
  await assertSucceeds(
    post(db, { targetType: "pin", coordinates: [43.6, -72.8] }, { count: 2 }),
  );
  await pause();
  // Whole degrees arrive as whole numbers.
  await assertSucceeds(
    post(db, { targetType: "pin", coordinates: [43, -72] }, { count: 3 }),
  );
});
test("posting needs an account with a handle, and a name that is its own", async () => {
  await ada();
  await assertFails(post(visitor()));
  const mine = { authorId: "bo", handle: "bo_skis" };
  await assertFails(post(as("bo"), mine, { uid: "bo" }));
  await assertSucceeds(claim(as("bo"), "bo", "bo_skis"));
  await assertFails(post(as("bo"), {}, { uid: "bo" }));
  await assertFails(post(as("bo"), { authorId: "bo" }, { uid: "bo" }));
  await assertSucceeds(post(as("bo"), mine, { uid: "bo" }));
});
test.each<[string, object]>([
  ["an empty body", { body: "" }],
  ["a blank body", { body: " \n " }],
  ["a body of 501 characters", { body: "x".repeat(501) }],
  ["a body that is not text", { body: 7 }],
  ["an unknown category", { category: "advert" }],
  ["an unknown target", { targetType: "person" }],
  ["a trail without its ID", { targetType: "trail" }],
  ["a mountain with the ID of a trail", { targetId: "way/12" }],
  ["a pin without a place", { targetType: "pin" }],
  ["a pin off the Earth", { targetType: "pin", coordinates: [91, 0] }],
  ["a pin with three numbers", { targetType: "pin", coordinates: [1, 2, 3] }],
  ["a pin in words", { targetType: "pin", coordinates: ["43", "-72"] }],
  ["an address that is no slug", { mountainSlug: "../x" }],
  ["no mountain name", { mountainName: "" }],
  ["a date in words", { skiDate: "today" }],
  ["a day that does not exist", { skiDate: "2026-02-30" }],
  ["a day after tomorrow", { skiDate: dayFromNow(3) }],
  [
    "a date that the author chose for the post",
    { createdAt: Timestamp.fromMillis(0) },
  ],
  ["a field that the app does not know", { pinned: true }],
  ["a missing field", { mountainName: deleteField() }],
])("a post with %s is refused", async (_, change) => {
  const db = await ada();
  const fields = Object.fromEntries(
    Object.entries(note(change)).filter(
      ([, v]) => (v as { _methodName?: string })?._methodName !== "deleteField",
    ),
  );
  const batch = writeBatch(db);
  batch.set(doc(db, "posts", idOf()), fields);
  batch.set(doc(db, "postLimits", "ada"), limits());
  await assertFails(batch.commit());
});
test("a note can be about today, where it is already tomorrow", async () => {
  const db = await ada();
  await assertSucceeds(post(db, { skiDate: dayFromNow(0) }));
  await pause();
  await assertSucceeds(post(db, { skiDate: dayFromNow(1) }, { count: 2 }));
});
test("a body of 500 characters fits", async () => {
  await assertSucceeds(post(await ada(), { body: "x".repeat(500) }));
});
test("the author edits the text, the category and the day, and nothing else", async () => {
  const db = await ada(),
    mine = doc(db, "posts", idOf());
  await assertSucceeds(post(db));
  await assertSucceeds(
    updateDoc(mine, {
      body: "Softer now.",
      category: "powder",
      skiDate: "2026-12-31",
      updatedAt: now(),
    }),
  );
  await assertFails(updateDoc(mine, { body: "Without a time." }));
  await assertFails(updateDoc(mine, { body: "", updatedAt: now() }));
  for (const change of [
    { mountainSlug: "otherberg" },
    { authorId: "bo" },
    { createdAt: now() },
    { targetType: "pin", coordinates: [1, 2] },
    { handle: "someone_else" },
  ])
    await assertFails(updateDoc(mine, { ...change, updatedAt: now() }));
});
test("nobody else edits or deletes a post, and its author can delete it", async () => {
  const db = await ada();
  await assertSucceeds(post(db));
  await assertSucceeds(claim(as("bo"), "bo", "bo_skis"));
  for (const other of [as("bo"), visitor()]) {
    await assertFails(
      updateDoc(doc(other, "posts", idOf()), {
        body: "Mine now.",
        updatedAt: now(),
      }),
    );
    await assertFails(deleteDoc(doc(other, "posts", idOf())));
  }
  await assertSucceeds(deleteDoc(doc(db, "posts", idOf())));
});
test("after a rename the author brings old posts up to date without marking them as edited", async () => {
  const db = await ada(),
    mine = doc(db, "posts", idOf());
  await assertSucceeds(post(db));
  await assertSucceeds(rename(db, "ada", "ada_skis", "ada_rides"));
  await assertFails(updateDoc(mine, { handle: "ada_skies" }));
  await assertSucceeds(updateDoc(mine, { handle: "ada_rides" }));
});

test("nobody posts under a name while giving it up", async () => {
  const db = await ada(),
    batch = writeBatch(db);
  batch.set(doc(db, "usernames", "ada_rides"), {
    uid: "ada",
    createdAt: now(),
  });
  batch.update(doc(db, "users", "ada"), {
    handle: "ada_rides",
    updatedAt: now(),
  });
  batch.delete(doc(db, "usernames", "ada_skis"));
  batch.set(doc(db, "posts", idOf()), note());
  batch.set(doc(db, "postLimits", "ada"), limits());
  await assertFails(batch.commit());
});

test("without a confirmed email address, a person takes a handle and a new one, but shares nothing", async () => {
  for (const token of [{ email_verified: false }, {}]) {
    await env.clearFirestore();
    const db = as("ada", token);
    await assertSucceeds(claim(db, "ada", "ada_skis"));
    await assertSucceeds(rename(db, "ada", "ada_skis", "ada_rides"));
    await assertFails(post(db, { handle: "ada_rides" }));
    // The same post goes through once the address is confirmed.
    await assertSucceeds(post(as("ada"), { handle: "ada_rides" }));
  }
});
test("without a confirmed email address, an author cannot change an old post, but can delete it", async () => {
  await assertSucceeds(post(await ada()));
  const db = as("ada", { email_verified: false }),
    mine = doc(db, "posts", idOf()),
    change = { body: "Softer now.", updatedAt: now() };
  await assertFails(updateDoc(mine, change));
  await assertSucceeds(updateDoc(doc(as("ada"), "posts", idOf()), change));
  await assertSucceeds(deleteDoc(mine));
});

test("the next post waits for half a minute", async () => {
  const db = await ada();
  await assertSucceeds(post(db));
  await assertFails(post(db, {}, { count: 2 }));
  await pause(25);
  await assertFails(post(db, {}, { count: 2 }));
  await pause(30);
  await assertSucceeds(post(db, {}, { count: 2 }));
});
test("deleting a post gives neither the time nor the count back", async () => {
  const db = await ada();
  await assertSucceeds(post(db));
  await assertSucceeds(deleteDoc(doc(db, "posts", idOf())));
  await assertFails(post(db, {}, { count: 2 }));
  await pause();
  await assertFails(post(db));
  await assertSucceeds(post(db, {}, { count: 2 }));
});
test("edits and deletes need no pause, and do not count", async () => {
  const db = await ada();
  await assertSucceeds(post(db));
  for (const body of ["One.", "Two.", "Three."])
    await assertSucceeds(
      updateDoc(doc(db, "posts", idOf()), { body, updatedAt: now() }),
    );
  await assertSucceeds(deleteDoc(doc(db, "posts", idOf())));
  const counted = await getDoc(doc(db, "postLimits", "ada"));
  expect(counted.data()!.dayCount).toBe(1);
});
test("a day has room for 30 posts, and the next day starts again", async () => {
  const db = await ada();
  await put("postLimits/ada", { day: TODAY, dayCount: 29 });
  await pause();
  await assertSucceeds(post(db, {}, { count: 30 }));
  await pause();
  await assertFails(post(db, {}, { count: 31 }));
  // Starting again at one is for the next day.
  await assertFails(post(db));
  await put("postLimits/ada", { day: dayFromNow(-1) });
  await assertFails(post(db, {}, { count: 31 }));
  await assertSucceeds(post(db));
});
test("a new day does not shorten the pause", async () => {
  const db = await ada();
  await put("postLimits/ada", { day: dayFromNow(-1), dayCount: 4 });
  await pause(5);
  await assertFails(post(db));
  await pause();
  await assertSucceeds(post(db));
});
test("a post without its count is refused", async () => {
  const db = await ada();
  await assertFails(setDoc(doc(db, "posts", idOf()), note()));
  // The count of a post that is gone does not stand for a new one.
  await assertSucceeds(post(db));
  await assertSucceeds(deleteDoc(doc(db, "posts", idOf())));
  await assertFails(setDoc(doc(db, "posts", idOf()), note()));
});
test("one count does not carry several posts", async () => {
  const db = await ada(),
    batch = writeBatch(db);
  for (const count of [1, 2]) batch.set(doc(db, "posts", idOf(count)), note());
  batch.set(doc(db, "postLimits", "ada"), limits());
  await assertFails(batch.commit());
  await assertFails(post(db, {}, { id: "another" }));
});
test("nobody posts on the count of somebody else", async () => {
  await ada();
  const bo = as("bo"),
    batch = writeBatch(bo);
  await assertSucceeds(claim(bo, "bo", "bo_skis"));
  batch.set(
    doc(bo, "posts", idOf()),
    note({ authorId: "bo", handle: "bo_skis" }),
  );
  batch.set(doc(bo, "postLimits", "ada"), limits());
  await assertFails(batch.commit());
  // Nor does anybody take the place of the next post of somebody else.
  const mine = { authorId: "bo", handle: "bo_skis" };
  await assertFails(post(bo, mine, { uid: "bo", id: idOf() }));
  await assertSucceeds(post(bo, mine, { uid: "bo" }));
});
test("of two posts at the same time, one gets through", async () => {
  await ada();
  const results = await Promise.allSettled(
    ["One.", "Two."].map((body) => post(as("ada"), { body })),
  );
  expect(results.map((r) => r.status).sort()).toEqual([
    "fulfilled",
    "rejected",
  ]);
});
test.each<[string, object]>([
  ["a time in the past", { lastPostAt: Timestamp.fromMillis(0) }],
  ["yesterday", { day: dayFromNow(-1) }],
  ["tomorrow", { day: dayFromNow(1) }],
  ["a day in another form", { day: TODAY.replaceAll("-", "/") }],
  ["a day that is no text", { day: 20270102 }],
  ["a count of zero", { dayCount: 0 }],
  ["a count that starts high", { dayCount: 2 }],
  ["a count in words", { dayCount: "1" }],
  ["a field that the app does not know", { extra: 1 }],
  ["no day", { day: undefined }],
])("a count with %s is refused", async (_, change) => {
  const db = await ada(),
    fields = Object.fromEntries(
      Object.entries(limits(change)).filter(([, v]) => v !== undefined),
    );
  await assertFails(setDoc(doc(db, "postLimits", "ada"), fields));
});
test("only its owner reads a count, and nobody removes or rewinds it", async () => {
  const db = await ada(),
    mine = doc(db, "postLimits", "ada");
  await assertSucceeds(post(db));
  expect((await assertSucceeds(getDoc(mine))).data()!.dayCount).toBe(1);
  for (const other of [as("bo"), visitor()])
    await assertFails(getDoc(doc(other, "postLimits", "ada")));
  await assertFails(getDocs(query(collection(db, "postLimits"), limit(1))));
  await pause();
  await assertFails(deleteDoc(mine));
  await assertFails(setDoc(mine, limits()));
  await assertFails(setDoc(mine, limits({ dayCount: 3 })));
  await assertFails(post(db, {}, { count: 3 }));
  await assertFails(
    setDoc(doc(as("bo"), "postLimits", "ada"), limits({ dayCount: 2 })),
  );
});

const report = (
  db: Firestore,
  uid: string,
  change: object = {},
  id = idOf() + "_" + uid,
) =>
  setDoc(doc(db, "reports", id), {
    postId: idOf(),
    reporterId: uid,
    reason: "spam",
    createdAt: now(),
    ...change,
  });
test("people who are signed in report a post once, and nobody reads the reports", async () => {
  await assertSucceeds(post(await ada()));
  const bo = as("bo");
  await assertFails(report(visitor(), "bo"));
  await assertSucceeds(report(bo, "bo"));
  await assertFails(report(bo, "bo"));
  await assertFails(report(bo, "bo", {}, "another-id"));
  await assertFails(getDoc(doc(bo, "reports", idOf() + "_bo")));
  await assertFails(deleteDoc(doc(bo, "reports", idOf() + "_bo")));
});
test("a report needs a confirmed email address", async () => {
  await assertSucceeds(post(await ada()));
  await assertFails(report(as("bo", { email_verified: false }), "bo"));
  await assertFails(report(as("bo", {}), "bo"));
  await assertSucceeds(report(as("bo"), "bo"));
});
test("a report is about a post that exists, in the name of the reporter, with a reason", async () => {
  await assertSucceeds(post(await ada()));
  const bo = as("bo");
  await assertFails(report(bo, "bo", { postId: "gone" }, "gone_bo"));
  await assertFails(report(bo, "bo", { reporterId: "ada" }));
  for (const reason of ["", "x".repeat(301), 7])
    await assertFails(report(bo, "bo", { reason }));
  await assertFails(report(bo, "bo", { extra: 1 }));
});
test("no other collection takes anything", async () => {
  const db = await ada();
  await assertFails(setDoc(doc(db, "anything", "x"), { a: 1 }));
  await assertFails(getDoc(doc(db, "anything", "x")));
});
