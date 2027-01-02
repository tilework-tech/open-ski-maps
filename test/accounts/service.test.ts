// The accounts and posts of the app, with the real Firebase SDK, rules and emulators.
import { deleteApp, getApps } from "firebase/app";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { startAccounts } from "../../web/src/account-service";
import { startPosts, type Draft } from "../../web/src/posts";
import {
  SETTINGS,
  all,
  confirm,
  emulated,
  empty,
  mails,
  pause,
  put,
} from "./emulators";

const real = globalThis.fetch;
beforeEach(async () => {
  await empty();
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
    const address = input instanceof Request ? input.url : String(input);
    return real(emulated(address) ?? address, init);
  });
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await forget();
});
/** What a closed browser leaves: nothing of the SDK. */
const forget = () => Promise.all(getApps().map(deleteApp));

const PASSWORD = "first tracks";
/** The site in a browser where nobody is signed in, or after a reload of the same one. */
async function open({ reload = false } = {}) {
  await forget();
  if (!reload) localStorage.clear();
  const [accounts, posts] = await Promise.all([
    startAccounts(SETTINGS),
    startPosts(SETTINGS),
  ]);
  return { accounts, posts };
}
/** Somebody who just signed up, and has not opened the link in the email. */
async function newcomer(handle: string, email = handle + "@example.com") {
  const app = await open(),
    { uid } = await app.accounts.signUp(email, PASSWORD, handle);
  return { ...app, me: { uid, handle } };
}
async function member(handle: string, email = handle + "@example.com") {
  const app = await newcomer(handle, email);
  await confirm(email);
  await app.accounts.refresh();
  return app;
}
type Member = Awaited<ReturnType<typeof member>>;
/** Posts one after the other, with the pause that the rules want. */
async function postAll({ posts, me }: Member, drafts: Draft[]) {
  const made = [];
  for (const one of drafts) {
    if (made.length) await pause(me.uid);
    made.push(await posts.create(me, one));
  }
  return made;
}
const draft = (change: Partial<Draft> = {}): Draft => ({
  mountainSlug: "testberg",
  mountainName: "Testberg",
  skiDate: "2027-01-01",
  body: "Soft below the trees.",
  category: "conditions",
  targetType: "mountain",
  ...change,
});
/** How many posts hold each name in the database, whatever the site shows. */
const stored = async () => {
  const counts: Record<string, number> = {};
  for (const { handle } of await all("posts"))
    counts[handle] = (counts[handle] ?? 0) + 1;
  return counts;
};
const bodies = ({ posts }: { posts: { body: string }[] }) =>
  posts.map((p) => p.body);

test("signing up gives an account with its handle, and signing in finds both again", async () => {
  const { accounts } = await open();
  expect(await accounts.current()).toBeNull();
  const made = await accounts.signUp("ada@example.com", PASSWORD, "ada_skis");
  expect(made).toMatchObject({
    email: "ada@example.com",
    handle: "ada_skis",
    password: true,
  });
  expect(await accounts.current()).toEqual(made);
  expect(await accounts.token()).toMatch(/\./);
  // A reload keeps the visitor signed in.
  expect(await (await open({ reload: true })).accounts.current()).toEqual(made);
});
test("signing out forgets the account on this device", async () => {
  const { accounts } = await member("ada_skis"),
    made = await accounts.current();
  await accounts.signOut();
  expect(await accounts.current()).toBeNull();
  expect(await accounts.token()).toBeNull();
  expect(await accounts.signIn("ada_skis@example.com", PASSWORD)).toEqual(made);
});
test("a taken handle stops the sign-up before there is an account", async () => {
  await member("ada_skis");
  const { accounts } = await open();
  await expect(
    accounts.signUp("bo@example.com", PASSWORD, "ada_skis"),
  ).rejects.toThrow("@ada_skis is taken");
  expect(await accounts.current()).toBeNull();
  // The same address still works with another handle.
  expect(
    (await accounts.signUp("bo@example.com", PASSWORD, "bo_skis")).handle,
  ).toBe("bo_skis");
});
test("a handle that somebody took leaves the one from before alone", async () => {
  await member("powder");
  const { accounts } = await member("bo_skis");
  await expect(accounts.claim("powder")).rejects.toThrow("@powder is taken");
  expect((await accounts.current())!.handle).toBe("bo_skis");
});
test("what goes wrong is said in plain words, and never whether an address has an account", async () => {
  const { accounts } = await member("ada_skis");
  await accounts.signOut();
  const wrong = await accounts
    .signIn("ada_skis@example.com", "wrong password")
    .catch((e) => e.message);
  const unknown = await accounts
    .signIn("nobody@example.com", "wrong password")
    .catch((e) => e.message);
  expect(wrong).toBe("That email and password do not match.");
  expect(unknown).toBe(wrong);
  await expect(
    accounts.signUp("ada_skis@example.com", PASSWORD, "ada_two"),
  ).rejects.toThrow("already has an account");
  await expect(
    accounts.signUp("bo@example.com", "123", "bo_skis"),
  ).rejects.toThrow("at least 6 characters");
  await expect(accounts.signUp("bo", PASSWORD, "bo_skis")).rejects.toThrow(
    "not an email address",
  );
  await expect(
    accounts.signUp("bo@example.com", PASSWORD, "Bo Skis"),
  ).rejects.toThrow("3 to 20");
});
test("a lost password gets a link by email", async () => {
  const { accounts } = await member("ada_skis");
  await accounts.signOut();
  await accounts.resetPassword("ada_skis@example.com");
  expect((await mails()).at(-1)).toMatchObject({
    email: "ada_skis@example.com",
    requestType: "PASSWORD_RESET",
  });
  // The page does not tell strangers who has an account.
  await accounts.resetPassword("nobody@example.com");
});
test("a new password needs the old one", async () => {
  const { accounts } = await member("ada_skis");
  await expect(
    accounts.changePassword("wrong password", "second tracks"),
  ).rejects.toThrow("current password is not right");
  await accounts.changePassword(PASSWORD, "second tracks");
  await accounts.signOut();
  await expect(
    accounts.signIn("ada_skis@example.com", PASSWORD),
  ).rejects.toThrow("do not match");
  expect(
    (await accounts.signIn("ada_skis@example.com", "second tracks")).handle,
  ).toBe("ada_skis");
});
test("a new email address needs the password, and changes only once its link was opened", async () => {
  const { accounts } = await member("ada_skis");
  await expect(
    accounts.changeEmail("wrong password", "ada@example.org"),
  ).rejects.toThrow("current password is not right");
  await accounts.changeEmail(PASSWORD, "ada@example.org");
  const mail = (await mails()).at(-1)!;
  expect(mail).toMatchObject({
    newEmail: "ada@example.org",
    requestType: "VERIFY_AND_CHANGE_EMAIL",
  });
  await accounts.signOut();
  expect((await accounts.signIn("ada_skis@example.com", PASSWORD)).handle).toBe(
    "ada_skis",
  );
  await real(mail.oobLink);
  await accounts.signOut();
  expect((await accounts.signIn("ada@example.org", PASSWORD)).handle).toBe(
    "ada_skis",
  );
});

test("signing up sends a link, and the account counts as confirmed only after it was opened", async () => {
  const { accounts } = await newcomer("ada_skis");
  expect((await mails()).at(-1)).toMatchObject({
    email: "ada_skis@example.com",
    requestType: "VERIFY_EMAIL",
  });
  expect((await accounts.current())!.verified).toBe(false);
  expect((await accounts.refresh())!.verified).toBe(false);
  await confirm("ada_skis@example.com");
  expect((await accounts.refresh())!.verified).toBe(true);
  expect((await accounts.current())!.verified).toBe(true);
});
test("the link can be sent again", async () => {
  const { accounts } = await newcomer("ada_skis"),
    sent = (await mails()).length;
  await accounts.sendConfirmation();
  expect(await mails()).toHaveLength(sent + 1);
  await confirm("ada_skis@example.com");
  expect((await accounts.refresh())!.verified).toBe(true);
});
test("an account is there even when the link could not be sent", async () => {
  const { accounts } = await open(),
    stubbed = globalThis.fetch;
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
    String(input instanceof Request ? input.url : input).includes("sendOobCode")
      ? Promise.reject(new TypeError("Failed to fetch"))
      : stubbed(input, init),
  );
  expect(
    await accounts.signUp("ada@example.com", PASSWORD, "ada_skis"),
  ).toMatchObject({ handle: "ada_skis", verified: false });
  await expect(accounts.sendConfirmation()).rejects.toThrow("No connection");
});
test("someone who opened the link and reloads the page can post at once", async () => {
  const { me } = await newcomer("ada_skis");
  await confirm("ada_skis@example.com");
  // The browser still holds a sign-in from before the link was opened.
  const { accounts, posts } = await open({ reload: true });
  expect((await accounts.current())!.verified).toBe(true);
  expect((await posts.create(me, draft())).handle).toBe("ada_skis");
});
test("without a confirmed address a post, an edit and a report say what is missing, and deleting works", async () => {
  const bo = await member("bo_skis"),
    { id: other } = await bo.posts.create(bo.me, draft());
  const { posts, me } = await newcomer("ada_skis"),
    ada = { ...me, unverified: true as const };
  await expect(posts.create(ada, draft())).rejects.toThrow(
    /confirm your email/i,
  );
  await expect(posts.report(ada, other, "spam")).rejects.toThrow(
    /confirm your email/i,
  );
  // A note from before addresses were confirmed.
  await put("posts/old", {
    ...draft(),
    authorId: me.uid,
    handle: me.handle,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  await expect(
    posts.edit(ada, "old", {
      body: "Firmer.",
      category: "note",
      skiDate: "2027-01-01",
    }),
  ).rejects.toThrow(/confirm your email/i);
  await posts.remove("old");
  expect(await posts.get("old")).toBeUndefined();
});
test("a second post right away is asked to wait, and goes through later", async () => {
  const { posts, me } = await member("ada_skis");
  await posts.create(me, draft({ body: "one" }));
  await expect(posts.create(me, draft({ body: "two" }))).rejects.toThrow(
    /half a minute/i,
  );
  expect(bodies(await posts.page({}))).toEqual(["one"]);
  await pause(me.uid);
  await posts.create(me, draft({ body: "two" }));
  expect(bodies(await posts.page({}))).toEqual(["two", "one"]);
});
test("a device with yesterday's date is asked to check its clock, not to wait", async () => {
  const { posts, me } = await member("ada_skis");
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() - 86400000 });
  try {
    await expect(posts.create(me, draft())).rejects.toThrow(/date/);
  } finally {
    vi.useRealTimers();
  }
  await posts.create(me, draft());
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() - 86400000 });
  try {
    await expect(posts.create(me, draft())).rejects.toThrow(/date/);
  } finally {
    vi.useRealTimers();
  }
});
test("after 30 posts in a day the next one says to come back tomorrow", async () => {
  const { posts, me } = await member("ada_skis");
  await posts.create(me, draft());
  await put(
    "postLimits/" + me.uid,
    { lastPostAt: new Date(Date.now() - 60000), dayCount: 30 },
    { only: true },
  );
  await expect(posts.create(me, draft())).rejects.toThrow(/30 notes/);
  await put("postLimits/" + me.uid, { day: "2026-01-01" }, { only: true });
  // Yesterday's count is over. Its first post of this day has to be another document.
  await posts.remove((await posts.page({})).posts[0].id);
  await posts.create(me, draft({ body: "a new day" }));
  expect(bodies(await posts.page({}))).toEqual(["a new day"]);
});

test("a post shows at once, to people without an account too", async () => {
  const { posts, me } = await member("ada_skis");
  const made = await posts.create(
    me,
    draft({
      targetType: "pin",
      coordinates: [43.61, -72.81],
      category: "hazard",
    }),
  );
  expect(made).toMatchObject({
    handle: "ada_skis",
    category: "hazard",
    coordinates: [43.61, -72.81],
  });
  const visitor = await open(),
    [seen] = (await visitor.posts.page({})).posts;
  // The time is that of the server.
  expect({ ...seen, createdAt: 0, updatedAt: 0 }).toEqual({
    ...made,
    createdAt: 0,
    updatedAt: 0,
  });
  expect(Math.abs(seen.createdAt - made.createdAt)).toBeLessThan(60000);
  expect(seen.updatedAt).toBe(seen.createdAt);
  expect(await visitor.posts.get(made.id)).toEqual(seen);
  expect(await visitor.posts.get("gone")).toBeUndefined();
});
test("a post that was stored counts as posted, even when nothing can be read after it", async () => {
  const { posts, me } = await member("ada_skis");
  const stubbed = globalThis.fetch;
  let stored = false;
  vi.stubGlobal(
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      if (stored) throw new TypeError("Failed to fetch");
      const response = await stubbed(input, init);
      const address = input instanceof Request ? input.url : String(input);
      stored = address.includes(":commit");
      return response;
    },
  );
  expect(await posts.create(me, draft())).toMatchObject({
    body: "Soft below the trees.",
    handle: "ada_skis",
    authorId: me.uid,
  });
  expect(stored).toBe(true);
});
test("a feed is chronological, newest first, and goes on page by page without gaps", async () => {
  const ada = await member("ada_skis"),
    { posts } = ada;
  await postAll(
    ada,
    ["one", "two", "three", "four", "five"].map((body) => draft({ body })),
  );
  const first = await posts.page({}, undefined, 2);
  expect(bodies(first)).toEqual(["five", "four"]);
  const second = await posts.page({}, first.next, 2);
  expect(bodies(second)).toEqual(["three", "two"]);
  const last = await posts.page({}, second.next, 2);
  expect(bodies(last)).toEqual(["one"]);
  expect(last.next).toBeUndefined();
});
test("a feed narrows to a mountain, a day, an author or a category", async () => {
  const ada = await member("ada_skis");
  await postAll(ada, [
    draft({ body: "here, new year" }),
    draft({
      body: "here, the day before",
      skiDate: "2026-12-31",
      category: "powder",
    }),
    draft({
      body: "elsewhere",
      mountainSlug: "otherberg",
      mountainName: "Otherberg",
    }),
  ]);
  const { posts, me } = await member("bo_skis");
  await posts.create(me, draft({ body: "from Bo" }));
  expect(bodies(await posts.page({ mountain: "testberg" }))).toEqual([
    "from Bo",
    "here, the day before",
    "here, new year",
  ]);
  expect(
    bodies(await posts.page({ mountain: "testberg", day: "2027-01-01" })),
  ).toEqual(["from Bo", "here, new year"]);
  expect(bodies(await posts.page({ day: "2026-12-31" }))).toEqual([
    "here, the day before",
  ]);
  expect(bodies(await posts.page({ category: "powder" }))).toEqual([
    "here, the day before",
  ]);
  expect(
    bodies(await posts.page({ author: (await posts.author("ada_skis"))! })),
  ).toEqual(["elsewhere", "here, the day before", "here, new year"]);
  expect(await posts.author("nobody_here")).toBeUndefined();
});
test("only the author edits and deletes, and an edit shows as one", async () => {
  const ada = await member("ada_skis"),
    { id } = await ada.posts.create(ada.me, draft()),
    { createdAt } = (await ada.posts.get(id))!;
  const bo = await member("bo_skis");
  await expect(
    bo.posts.edit(bo.me, id, {
      body: "Mine",
      category: "note",
      skiDate: "2027-01-01",
    }),
  ).rejects.toThrow();
  await expect(bo.posts.remove(id)).rejects.toThrow();
  const back = await open();
  await back.accounts.signIn("ada_skis@example.com", PASSWORD);
  await back.posts.edit(ada.me, id, {
    body: "Firmer now.",
    category: "hazard",
    skiDate: "2026-12-31",
  });
  const edited = (await back.posts.get(id))!;
  expect(edited).toMatchObject({
    body: "Firmer now.",
    category: "hazard",
    skiDate: "2026-12-31",
    createdAt,
  });
  expect(edited.updatedAt).toBeGreaterThan(createdAt);
  await back.posts.remove(id);
  expect(await back.posts.get(id)).toBeUndefined();
});
test("a post can be reported once by each person", async () => {
  const ada = await member("ada_skis"),
    { id } = await ada.posts.create(ada.me, draft());
  const { posts, me } = await member("bo_skis");
  await posts.report(me, id, "spam");
  await expect(posts.report(me, id, "spam")).rejects.toThrow(
    "already reported",
  );
});
test("a post shows the name that its author has now, and not one that somebody else got since", async () => {
  const mallory = await member("mallory");
  // A client that skips the last step of a rename leaves the old name on the post.
  const { id } = await mallory.posts.create(mallory.me, draft());
  await put("posts/" + id, {
    ...draft(),
    authorId: mallory.me.uid,
    handle: "jane_skis",
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  const jane = await member("jane_skis");
  expect((await jane.posts.get(id))!.handle).toBe("mallory");
  expect((await jane.posts.page({})).posts.map((p) => p.handle)).toEqual([
    "mallory",
  ]);
});
test("a rename that loses its signal halfway still counts, and every post shows the new name", async () => {
  const ada = await member("ada_skis");
  await postAll(
    ada,
    Array.from({ length: 23 }, (_, i) => draft({ body: "Run " + i })),
  );
  const stubbed = globalThis.fetch;
  let commits = 0;
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
    const address = input instanceof Request ? input.url : String(input);
    // The names, and then the first posts. The signal goes after that.
    if (address.includes(":commit") && ++commits > 2)
      return Promise.reject(new TypeError("Failed to fetch"));
    return stubbed(input, init);
  });
  expect((await ada.accounts.claim("ada_rides")).handle).toBe("ada_rides");
  vi.stubGlobal("fetch", stubbed);
  expect(await stored()).toEqual({ ada_rides: 20, ada_skis: 3 });
  expect((await ada.accounts.current())!.handle).toBe("ada_rides");
  const { posts } = await ada.posts.page({ author: ada.me.uid }, undefined, 50);
  expect(posts).toHaveLength(23);
  expect(new Set(posts.map((p) => p.handle))).toEqual(new Set(["ada_rides"]));
});
test("a new handle follows the author to old posts, and the old one is free again", async () => {
  const ada = await member("ada_skis");
  // More than one batch.
  await postAll(
    ada,
    Array.from({ length: 23 }, (_, i) => draft({ body: "Run " + i })),
  );
  expect((await ada.accounts.claim("ada_rides")).handle).toBe("ada_rides");
  expect(await stored()).toEqual({ ada_rides: 23 });
  const shown = await ada.posts.page({ author: ada.me.uid }, undefined, 50);
  expect(shown.posts).toHaveLength(23);
  for (const { handle, createdAt, updatedAt } of shown.posts) {
    expect(handle).toBe("ada_rides");
    expect(updatedAt).toBe(createdAt);
  }
  expect(await ada.posts.author("ada_skis")).toBeUndefined();
  const bo = await member("ada_skis", "bo@example.com");
  expect(await bo.posts.author("ada_skis")).toBe(bo.me.uid);
});
