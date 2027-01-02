// Accounts, gates and shared notes on the site as it is published. Firebase is the emulators with the
// real rules, and the group service is the real handler.
import { mkdirSync, readFileSync } from "node:fs";
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import { distribution, groupService } from "../../fixtures/group-service.mjs";
import {
  PROJECT,
  all,
  confirm,
  emulated,
  empty,
  mails,
  pause,
  put,
  register,
} from "../emulators";

const SMALL = "saskadena-six",
  PASSWORD = "first tracks",
  proof = process.env.PROOF;
if (proof) mkdirSync(proof, { recursive: true });
const shot = async (page: Page, name: string, settle = 0) => {
  if (proof) await page.waitForTimeout(settle);
  if (proof)
    await page.screenshot({
      path: `${proof}/${name}-${test.info().project.name}.png`,
    });
};
/** The day at the mountains when a test starts, so that midnight changes nothing within it. */
let started = "";
const today = () => started;
const dayBefore = (day: string) =>
  new Date(Date.parse(day) - 86400000).toISOString().slice(0, 10);

let site: ReturnType<typeof distribution>;
/** Every request to Google, by page, so that a test can say that there was none. */
let google: Map<Page, string[]>;
test.beforeEach(async ({ context }) => {
  await empty();
  started = new Date().toLocaleDateString("en-CA", {
    timeZone: "America/New_York",
  });
  google = new Map();
  site = distribution(
    groupService({
      // The emulator does not sign its tokens.
      whoIs: async (token) => {
        const claims =
          token &&
          JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
        return claims &&
          claims.aud === PROJECT &&
          claims.exp > Date.now() / 1000
          ? { uid: claims.sub, verified: claims.email_verified === true }
          : null;
      },
    }),
  );
  await connect(context);
});
/** Leads the requests of a browser to the emulators and the group service. Nothing else answers. */
async function connect(context: BrowserContext) {
  await context.route(
    ({ hostname, pathname }) =>
      hostname !== "localhost" || pathname.startsWith("/api/"),
    async (route) => {
      const request = route.request(),
        url = new URL(request.url()),
        own = emulated(request.url());
      if (/google|firebase/.test(url.hostname)) {
        const page = request.frame().page();
        google.set(page, [
          ...(google.get(page) ?? []),
          url.hostname + url.pathname,
        ]);
      }
      if (own)
        return route
          .fulfill({ response: await route.fetch({ url: own }) })
          .catch(() => {});
      if (url.pathname.startsWith("/api/group/"))
        return route.fulfill(
          await site.answer({
            method: request.method(),
            path: url.pathname,
            headers: request.headers(),
            body: request.postData() ?? undefined,
          }),
        );
      if (url.hostname === "localhost") return route.fulfill({ json: null });
      return route.abort();
    },
  );
}
/** Another person with another browser. */
async function another(browser: Browser) {
  const { viewport, isMobile, hasTouch, baseURL } = test.info().project.use;
  const context = await browser.newContext({
    viewport,
    isMobile,
    hasTouch,
    baseURL,
  });
  await connect(context);
  return { context, page: await context.newPage() };
}

const dialog = (page: Page) => page.getByRole("dialog");
async function signUp(page: Page, handle = "ada_skis") {
  const box = dialog(page);
  await box.getByRole("button", { name: "Create account" }).click();
  await box.getByLabel("Username").fill(handle);
  await box.getByLabel("Email").fill(handle + "@example.com");
  await box.getByLabel("Password").fill(PASSWORD);
  await box.getByRole("button", { name: "Create my account" }).click();
}
/** Somebody who just signed up, and has not opened the link in the email. */
async function newcomer(page: Page, handle = "ada_skis", path = "/account") {
  await page.goto("/account");
  await signUp(page, handle);
  await expect(page.locator("#page .handle")).toHaveText("@" + handle);
  if (path !== "/account") await page.goto(path);
}
/** Somebody who has an account already, on a page of the site. */
async function member(page: Page, handle = "ada_skis", path = "/account") {
  await newcomer(page, handle);
  await confirm(handle + "@example.com");
  // The browser learns of it with the next page.
  await page.goto("/account");
  await expect(page.locator("#page")).toContainText("Signed in as");
  await expect(
    page.getByRole("button", { name: "Resend verification email" }),
  ).toHaveCount(0);
  if (path !== "/account") await page.goto(path);
}
async function drawn(page: Page) {
  await expect(page.locator("#load")).toHaveCount(0, { timeout: 90000 });
  await expect(page.locator(".loading")).toHaveCount(0);
}
let count = 0;
async function seed(change: Record<string, unknown> = {}, minutesAgo = 5) {
  const id = "seed-" + ++count,
    at = new Date(Date.now() - minutesAgo * 60000),
    handle = (change.handle as string) ?? "bo_skis";
  await put("usernames/" + handle, { uid: "uid-" + handle, createdAt: at });
  await put("posts/" + id, {
    authorId: "uid-" + handle,
    handle,
    mountainSlug: SMALL,
    mountainName: "Saskadena Six",
    skiDate: today(),
    body: "Groomed to the edges.",
    category: "conditions",
    targetType: "mountain",
    createdAt: at,
    updatedAt: at,
    ...change,
  });
  return id;
}
const openNotes = (page: Page) =>
  page.getByRole("button", { name: "Notes", exact: true }).click();
const panel = (page: Page) => page.getByRole("region", { name: "Notes" });

test("a visitor creates an account, changes the username and signs out", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#account").click();
  await expect(dialog(page)).toContainText("Your account");
  await expect(
    dialog(page).getByRole("button", { name: "Continue with Google" }),
  ).toBeVisible();
  await shot(page, "sign-in");
  await signUp(page);
  await expect(page.locator("#page .handle")).toHaveText("@ada_skis");
  await expect(page.locator("#account")).toHaveAttribute(
    "aria-label",
    "Your account, @ada_skis",
  );
  await expect(page.locator("#page")).toContainText(
    "You have not shared a note yet",
  );
  await page.locator("summary", { hasText: "Username" }).click();
  const name = page.getByLabel("Username");
  // Capitals and spaces never get in.
  await name.fill("Ada Rides");
  await expect(name).toHaveValue("adarides");
  await page.getByRole("button", { name: "Save username" }).click();
  await expect(page.locator("#page .handle")).toHaveText("@adarides");
  await page.reload();
  await expect(page.locator("#page .handle")).toHaveText("@adarides");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(
    page.getByRole("button", { name: "Sign in or create account" }),
  ).toBeVisible();
  await expect(page.locator("#account")).toHaveAttribute(
    "aria-label",
    "Sign in",
  );
});
test("signing in says what is wrong, and a lost password gets a link", async ({
  page,
}) => {
  await member(page);
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByRole("button", { name: "Sign in or create account" }).click();
  const box = dialog(page);
  await expect(
    box.getByRole("button", { name: "Continue with Google" }),
  ).toBeEnabled();
  await box.getByLabel("Email").fill("ada_skis@example.com");
  await box.getByLabel("Password").fill("wrong password");
  await box.getByRole("button", { name: "Sign in with email" }).click();
  await expect(
    box.getByRole("alert").filter({ hasText: "do not match" }),
  ).toBeVisible();
  await box.getByRole("button", { name: "Forgot password?" }).click();
  await expect(box.getByLabel("Email")).toHaveValue("ada_skis@example.com");
  await box.getByRole("button", { name: "Email me a link" }).click();
  await expect(box.getByRole("status")).toContainText("a link is on its way");
  expect((await mails()).at(-1)).toMatchObject({
    email: "ada_skis@example.com",
    requestType: "PASSWORD_RESET",
  });
  await box.getByRole("button", { name: "Back to sign in" }).click();
  await box.getByLabel("Password").fill(PASSWORD);
  await box.getByRole("button", { name: "Sign in with email" }).click();
  await expect(page.locator("#page .handle")).toHaveText("@ada_skis");
});
test("an account without a username chooses one before anything else", async ({
  page,
}) => {
  // Like the first time with Google, or after somebody else was faster.
  await register("ada@example.com", PASSWORD);
  await page.goto("/m/" + SMALL);
  await drawn(page);
  await openNotes(page);
  await panel(page).getByRole("button", { name: "Post shared note" }).click();
  await dialog(page).getByRole("button", { name: "Sign in", exact: true }).click(); // prettier-ignore
  await dialog(page).getByLabel("Email").fill("ada@example.com");
  await dialog(page).getByLabel("Password").fill(PASSWORD);
  await dialog(page).getByRole("button", { name: "Sign in with email" }).click(); // prettier-ignore
  await expect(dialog(page)).toContainText("Choose a username");
  await seed({ handle: "powder" });
  await dialog(page).getByLabel("Username").fill("powder");
  await dialog(page).getByRole("button", { name: "Save username" }).click();
  await expect(dialog(page).getByRole("alert")).toContainText("@powder is taken"); // prettier-ignore
  // With Google, the address is confirmed from the start. Here a link does it.
  await dialog(page).getByLabel("Username").fill("ada_skis");
  await dialog(page).getByRole("button", { name: "Save username" }).click();
  await dialog(page).getByRole("button", { name: "Resend verification email" }).click(); // prettier-ignore
  await expect(dialog(page).getByRole("status")).toContainText("ada@example.com"); // prettier-ignore
  await confirm("ada@example.com");
  await dialog(page).getByRole("button", { name: "I verified — refresh" }).click(); // prettier-ignore
  await expect(dialog(page)).toContainText("Post shared note");
});
test("a password changes only with the current one", async ({ page }) => {
  await member(page);
  await page.locator("summary", { hasText: "Password" }).click();
  await page.getByLabel("Current password").first().fill("wrong password");
  await page.getByLabel("New password").fill("second tracks");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "current password is not right" }),
  ).toBeVisible();
  await page.getByLabel("Current password").first().fill(PASSWORD);
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("Your password is changed.")).toBeVisible();
});

test("saving a map asks for an account, and the download starts right after signing up", async ({
  page,
}) => {
  await page.goto("/m/" + SMALL);
  await drawn(page);
  await page.getByRole("button", { name: "Layers" }).click();
  const save = page.getByRole("button", { name: /^Save offline/ });
  await save.click();
  await expect(dialog(page)).toContainText("Save maps offline");
  await expect(dialog(page)).toContainText(
    "You need a free account to save maps on this device",
  );
  await expect(
    dialog(page).getByRole("button", { name: "Continue with Google" }),
  ).toBeVisible();
  await shot(page, "save-offline");
  // Closing it saves nothing.
  await dialog(page).getByRole("button", { name: "Close" }).click();
  await expect(dialog(page)).toHaveCount(0);
  expect(
    (await page.evaluate(() => caches.keys())).filter((name) =>
      name.includes("mountain"),
    ),
  ).toEqual([]);
  await save.click();
  await signUp(page);
  await expect(page.locator("#keep").getByText("Saved offline")).toBeVisible({
    timeout: 90000,
  });
  await expect(dialog(page)).toHaveCount(0);
});
test("starting a group asks for an account and goes on, and a friend joins without one", async ({
  page,
  context,
  browser,
}) => {
  const here = { latitude: 43.66, longitude: -72.5 };
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation(here);
  await page.goto("/m/" + SMALL);
  await drawn(page);
  await page.getByRole("button", { name: "Share group" }).click();
  await page.getByRole("textbox", { name: "Your name" }).fill("Ada");
  await page.getByRole("button", { name: "Start a group" }).click();
  await expect(dialog(page)).toContainText(
    "You need a free account to start a group",
  );
  await expect(
    dialog(page).getByRole("button", { name: "Continue with Google" }),
  ).toBeVisible();
  await shot(page, "share-location");
  await dialog(page).getByRole("button", { name: "Close" }).click();
  expect(site.requests).toEqual([]);
  await page.getByRole("button", { name: "Start a group" }).click();
  await signUp(page);
  await expect(dialog(page)).toContainText("Confirm your email");
  expect(site.requests).toEqual([]);
  await confirm("ada_skis@example.com");
  await dialog(page).getByRole("button", { name: "I verified — refresh" }).click(); // prettier-ignore
  const link = page.getByRole("textbox", { name: "Group link" });
  await expect(link).toBeVisible();

  const friend = await another(browser);
  await friend.context.grantPermissions(["geolocation"]);
  await friend.context.setGeolocation(here);
  await friend.page.goto(await link.inputValue());
  await drawn(friend.page);
  await friend.page.getByRole("textbox", { name: "Your name" }).fill("Bo");
  await friend.page.getByRole("button", { name: "Join the group" }).click();
  await expect(
    friend.page.getByRole("region", { name: "Group" }),
  ).toContainText("Ada");
  await expect(dialog(friend.page)).toHaveCount(0);
  expect(
    (google.get(friend.page) ?? []).filter((r) => !r.startsWith("firestore")),
  ).toEqual([]);
  await expect(page.getByRole("region", { name: "Group" })).toContainText(
    "Bo",
    { timeout: 30000 },
  );
  await friend.context.close();
});

test("a shared note goes from the map to the feed, and its author edits and deletes it", async ({
  page,
  browser,
}) => {
  await member(page, "ada_skis", "/m/" + SMALL);
  await drawn(page);
  await openNotes(page);
  await expect(panel(page)).toContainText("No shared notes for this day yet");
  await panel(page).getByRole("button", { name: "Post shared note" }).click();
  await dialog(page).getByRole("radio", { name: "Powder" }).check();
  await dialog(page).getByLabel("Your note").fill("Knee deep in the glades.");
  await shot(page, "compose");
  await dialog(page).getByRole("button", { name: "Post note" }).click();
  const mine = panel(page)
    .getByRole("article")
    .filter({ hasText: "Knee deep in the glades." });
  await expect(mine).toContainText("Powder");
  await expect(mine).toContainText("@ada_skis");
  expect(await all("posts")).toMatchObject([
    {
      mountainSlug: SMALL,
      category: "powder",
      skiDate: today(),
      handle: "ada_skis",
    },
  ]);

  const other = await another(browser);
  await other.page.goto("/feed");
  await expect(other.page.getByRole("article")).toContainText(
    "Knee deep in the glades.",
  );
  await expect(other.page.getByRole("button", { name: "Edit" })).toHaveCount(0);
  await other.context.close();

  await mine.getByRole("button", { name: "Edit" }).click();
  await dialog(page).getByLabel("Your note").fill("Tracked out by noon.");
  await dialog(page).getByRole("button", { name: "Save note" }).click();
  const edited = panel(page)
    .getByRole("article")
    .filter({ hasText: "Tracked out by noon." });
  await expect(edited).toContainText("Edited");
  // The button that opened the form is gone, and the keyboard is still in the panel.
  await expect(panel(page).locator(":focus")).toHaveCount(1);
  await edited.getByRole("button", { name: "Delete" }).click();
  await edited.getByRole("button", { name: "Confirm delete" }).click();
  await expect(panel(page)).toContainText("No shared notes for this day yet");
  expect(await all("posts")).toEqual([]);
});
test("a new account confirms its email address before it posts, and then waits between two notes", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await newcomer(page);
  await expect(page.locator("#page")).toContainText("Confirm your email");
  await shot(page, "account-unconfirmed");
  await page.goto("/m/" + SMALL);
  await drawn(page);
  await openNotes(page);
  await expect(
    panel(page).getByRole("button", { name: "Confirm your email" }),
  ).toBeVisible();
  await shot(page, "notes-unconfirmed");
  await panel(page).getByRole("button", { name: "Post shared note" }).click();
  await expect(dialog(page)).toContainText("Confirm your email");
  await expect(dialog(page)).toContainText("ada_skis@example.com");
  await expect(dialog(page).getByLabel("Your note")).toHaveCount(0);
  await shot(page, "confirm-email");
  // Pressing it too early says so.
  await dialog(page).getByRole("button", { name: "I verified — refresh" }).click(); // prettier-ignore
  await expect(dialog(page).getByRole("alert")).toContainText("not confirmed yet"); // prettier-ignore
  const before = (await mails()).length;
  await dialog(page).getByRole("button", { name: "Resend verification email" }).click(); // prettier-ignore
  await expect(dialog(page).getByRole("status")).toContainText("ada_skis@example.com"); // prettier-ignore
  expect(await mails()).toHaveLength(before + 1);
  await confirm("ada_skis@example.com");
  await dialog(page).getByRole("button", { name: "I verified — refresh" }).click(); // prettier-ignore
  // It goes on with what the visitor wanted.
  await dialog(page).getByLabel("Your note").fill("First tracks.");
  await dialog(page).getByRole("button", { name: "Post note" }).click();
  await expect(panel(page).getByRole("article")).toHaveText([/First tracks/]);
  await expect(
    panel(page).getByRole("button", { name: "Confirm your email" }),
  ).toBeHidden();

  await panel(page).getByRole("button", { name: "Post shared note" }).click();
  await dialog(page).getByLabel("Your note").fill("Second tracks.");
  await dialog(page).getByRole("button", { name: "Post note" }).click();
  await expect(dialog(page).getByRole("alert")).toContainText("half a minute");
  await shot(page, "too-soon");
  // The text is still there for the next try.
  await expect(dialog(page).getByLabel("Your note")).toHaveValue("Second tracks."); // prettier-ignore
  const { uid } = (await all("usernames"))[0];
  await pause(uid);
  await dialog(page).getByRole("button", { name: "Post note" }).click();
  await expect(panel(page).getByRole("article")).toHaveCount(2);
  expect(errors).toEqual([]);
});
test("the account page confirms an email address, and an unconfirmed author can only delete", async ({
  page,
}) => {
  await newcomer(page);
  const { uid } = (await all("usernames"))[0];
  await seed({ body: "From before.", handle: "ada_skis", authorId: uid }, 10);
  await put("usernames/ada_skis", { uid, createdAt: new Date() });
  await seed({ body: "From before too.", handle: "ada_skis", authorId: uid }, 20); // prettier-ignore
  await put("usernames/ada_skis", { uid, createdAt: new Date() });
  await page.reload();
  const posts = page.locator("#page").getByRole("article");
  await expect(posts).toHaveCount(2);
  await posts.first().getByRole("button", { name: "Edit" }).click();
  await posts.first().getByLabel("Your note").fill("Better.");
  await posts.first().getByRole("button", { name: "Save note" }).click();
  await expect(dialog(page)).toContainText("Confirm your email");
  await dialog(page).getByRole("button", { name: "Close" }).click();
  await expect(posts.first().getByRole("alert")).toContainText(/confirm your email/i); // prettier-ignore
  await expect(posts.first().getByLabel("Your note")).toHaveValue("Better.");
  await posts.last().getByRole("button", { name: "Delete" }).click();
  await posts.last().getByRole("button", { name: "Confirm delete" }).click();
  await expect(posts).toHaveCount(1);
  await expect(dialog(page)).toHaveCount(0);

  const confirmed = page.getByRole("button", { name: "I verified — refresh" });
  await confirm("ada_skis@example.com");
  await confirmed.click();
  await expect(confirmed).toHaveCount(0);
  // What was typed before is still there.
  await expect(posts.getByLabel("Your note")).toHaveValue("Better.");
  await posts.getByRole("button", { name: "Save note" }).click();
  await expect(posts).toContainText("Better.");
  await expect(posts).toContainText("Edited");
});
test("an author from before addresses were confirmed saves an edit right after confirming", async ({
  page,
}) => {
  await newcomer(page);
  const { uid } = (await all("usernames"))[0];
  await seed({ body: "From before.", handle: "ada_skis", authorId: uid }, 10);
  await put("usernames/ada_skis", { uid, createdAt: new Date() });
  // That browser remembers only the account and its name.
  await page.evaluate(() => {
    const key = "openskimaps.account",
      { uid, handle } = JSON.parse(localStorage.getItem(key)!);
    localStorage.setItem(key, JSON.stringify({ uid, handle }));
  });
  await page.goto("/u/ada_skis");
  const posts = page.locator("#page").getByRole("article");
  await posts.getByRole("button", { name: "Edit" }).click();
  await posts.getByLabel("Your note").fill("Better.");
  await posts.getByRole("button", { name: "Save note" }).click();
  await expect(dialog(page)).toContainText("Confirm your email");
  await expect(posts.getByLabel("Your note")).toHaveValue("Better.");
  await confirm("ada_skis@example.com");
  await dialog(page).getByRole("button", { name: "I verified — refresh" }).click(); // prettier-ignore
  await expect(posts).toContainText("Better.");
  await expect(posts).toContainText("Edited");
});
test("someone who corrects a mistyped address is led back to signing in", async ({
  page,
}) => {
  await newcomer(page);
  await page.locator("summary", { hasText: "Email" }).click();
  await page.getByLabel("New email").fill("ada@example.org");
  await page.getByLabel("Current password").last().fill(PASSWORD);
  await page.getByRole("button", { name: "Send confirmation link" }).click();
  await expect(page.locator("#page")).toContainText("Open the link that we sent to ada@example.org"); // prettier-ignore
  await fetch((await mails()).at(-1)!.oobLink);
  // Firebase then ends every sign-in from before, which the emulator does not.
  await page.route(/accounts:lookup/, (route) =>
    route.fulfill({
      status: 400,
      json: { error: { code: 400, message: "TOKEN_EXPIRED" } },
    }),
  );
  await page.getByRole("button", { name: "I verified — refresh" }).click();
  await expect(page.locator("#page")).toContainText("Sign in to share notes");
  await page.unroute(/accounts:lookup/);
  await page.getByRole("button", { name: "Sign in or create account" }).click();
  await dialog(page).getByLabel("Email").fill("ada@example.org");
  await dialog(page).getByLabel("Password").fill(PASSWORD);
  await dialog(page).getByRole("button", { name: "Sign in with email" }).click(); // prettier-ignore
  await expect(page.locator("#page")).toContainText("Signed in as ada@example.org"); // prettier-ignore
  await expect(page.locator("#page")).not.toContainText("Confirm your email");
});
test("a note can be pinned to a place on the map", async ({
  page,
  isMobile,
}) => {
  await member(page, "ada_skis", "/m/" + SMALL);
  await drawn(page);
  await openNotes(page);
  await panel(page).getByRole("button", { name: "Pin a shared note" }).click();
  await expect(
    page.getByText("Tap terrain to pin a shared note"),
  ).toBeVisible();
  const { width, height } = page.viewportSize()!;
  const at = [width / 2, height * 0.55] as const;
  await (isMobile ? page.touchscreen.tap(...at) : page.mouse.click(...at));
  await dialog(page).getByRole("radio", { name: "Hazard" }).check();
  await dialog(page).getByLabel("Your note").fill("Open water under the snow.");
  await dialog(page).getByRole("button", { name: "Post note" }).click();
  await expect(dialog(page)).toHaveCount(0);
  const [post] = await all("posts");
  expect(post).toMatchObject({ targetType: "pin", category: "hazard" });
  await openNotes(page);
  await panel(page)
    .getByRole("article")
    .getByRole("button", { name: "Show on the map" })
    .click();
  await expect(page.locator("#feature")).toContainText(
    "Open water under the snow.",
  );
});
test("the days of the panel show their notes, and a stranger can report one", async ({
  page,
}) => {
  await seed();
  await seed(
    { body: "Rain crust yesterday.", skiDate: dayBefore(today()) },
    1500,
  );
  await seed({
    body: "Elsewhere.",
    mountainSlug: "killington",
    mountainName: "Killington",
  });
  await member(page, "ada_skis", "/m/" + SMALL);
  await drawn(page);
  await openNotes(page);
  const notes = panel(page).getByRole("article");
  await expect(notes).toHaveCount(1);
  await expect(notes).toContainText("Groomed to the edges.");
  await panel(page).getByRole("button", { name: "Previous day" }).click();
  await expect(notes).toHaveText([/Rain crust yesterday/]);
  await panel(page).getByRole("button", { name: "All days" }).click();
  await expect(notes).toHaveText([
    /Groomed to the edges/,
    /Rain crust yesterday/,
  ]);
  await expect(notes.first().getByRole("button", { name: "Edit" })).toHaveCount(
    0,
  );
  await notes.first().getByRole("button", { name: "Report" }).click();
  await dialog(page).getByText("Spam or advertising").click();
  await dialog(page).getByRole("button", { name: "Send report" }).click();
  await expect(panel(page)).toContainText("Thank you");
  expect(await all("reports")).toMatchObject([{ reason: "spam" }]);
});

test("shared notes stand on the map of a large mountain", async ({ page }) => {
  const pack = JSON.parse(
    readFileSync("mountains/killington/pack/lifts.json", "utf8"),
  ) as { features: { id: string; name: string }[] };
  const lift = pack.features.find((f) => f.name)!;
  const here = { mountainSlug: "killington", mountainName: "Killington" };
  await seed(
    { ...here, body: "Firm corduroy until ten, then soft on the sunny side." },
    90,
  );
  await seed(
    {
      ...here,
      body: "Short line, fast laps.",
      category: "vibe",
      targetType: "lift",
      targetId: lift.id,
      targetName: lift.name,
      handle: "cleo",
    },
    45,
  );
  const id = await seed(
    {
      ...here,
      body: "Thin cover and a hidden rock left of the trees.",
      category: "hazard",
      targetType: "pin",
      coordinates: [43.6195, -72.805],
    },
    12,
  );
  await page.goto("/m/killington?note=" + id);
  await drawn(page);
  await expect(page.locator("#feature")).toContainText(
    "Thin cover and a hidden rock",
  );
  await shot(page, "killington-pin", 4000);
  await openNotes(page);
  await expect(panel(page).getByRole("article")).toHaveCount(3);
  await shot(page, "killington-notes", 500);
  await panel(page)
    .getByRole("article")
    .nth(1)
    .getByRole("button", { name: "Show on the map" })
    .click();
  await expect(page.locator("#feature")).toContainText(lift.name);
  await expect(page.locator("#feature")).toContainText(
    "Short line, fast laps.",
  );
});
test("the feed is chronological, filters, and leads to the note on its map", async ({
  page,
}) => {
  const lift = { targetType: "pin", coordinates: [43.6655, -72.5185] };
  await seed({ body: "The oldest.", category: "hazard" }, 60);
  await seed(
    {
      body: "From the west.",
      mountainSlug: "alta",
      mountainName: "Alta",
      category: "powder",
    },
    40,
  );
  const id = await seed(
    { body: "Ice under the lift.", category: "hazard", ...lift },
    20,
  );
  await seed(
    { body: "The newest.", handle: "cleo", skiDate: dayBefore(today()) },
    1,
  );
  await page.goto("/");
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Feed" })
    .click();
  const posts = page.locator("#page").getByRole("article");
  await expect(posts).toHaveText([
    /The newest/,
    /Ice under the lift/,
    /From the west/,
    /The oldest/,
  ]);
  await shot(page, "feed");
  const filters = page.locator("#page .filters");
  await filters.getByLabel("Category", { exact: true }).selectOption("hazard");
  await expect(posts).toHaveText([/Ice under the lift/, /The oldest/]);
  await filters.getByLabel("Region", { exact: true }).selectOption("UT");
  await expect(posts).toHaveCount(0);
  await expect(page.locator("#page")).toContainText(
    "No shared notes match these filters",
  );
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(posts).toHaveCount(4);
  await filters.getByLabel("Mountain", { exact: true }).fill("alta ski");
  await filters.getByLabel("Mountain", { exact: true }).press("Enter");
  await expect(filters.getByLabel("Mountain", { exact: true })).toHaveValue(
    "Alta Ski Area, UT",
  );
  await expect(posts).toHaveText([/From the west/]);
  await filters.getByLabel("Mountain", { exact: true }).fill("");
  await filters.getByLabel("Day", { exact: true }).fill(dayBefore(today()));
  await expect(posts).toHaveText([/The newest/]);
  await page.getByRole("button", { name: "Clear filters" }).click();
  await posts.nth(1).getByRole("link", { name: "Open on the map" }).click();
  await expect(page).toHaveURL(`/m/${SMALL}?note=${id}`);
  await drawn(page);
  await expect(page.locator("#feature")).toContainText("Ice under the lift.");
});
test("the feed goes on page by page", async ({ page }) => {
  for (let i = 0; i < 23; i++) await seed({ body: `Note ${i}.` }, i + 1);
  await page.goto("/feed");
  const posts = page.locator("#page").getByRole("article");
  await expect(posts).toHaveCount(20);
  await page.getByRole("button", { name: "Show older notes" }).click();
  await expect(posts).toHaveCount(23);
  await expect(posts.last()).toContainText("Note 22.");
  await expect(
    page.getByRole("button", { name: "Show older notes" }),
  ).toHaveCount(0);
});
test("a filter looks further back when the newest notes do not match, and tries again after an error", async ({
  page,
}) => {
  // More than one step reads.
  await Promise.all(
    Array.from({ length: 260 }, (_, i) => seed({ body: `Near ${i}.` }, i + 10)),
  );
  await seed(
    { body: "Far away.", mountainSlug: "alta", mountainName: "Alta" },
    2000,
  );
  await page.goto("/feed");
  const posts = page.locator("#page").getByRole("article");
  await expect(posts).toHaveCount(20);
  await page.locator("#page").getByLabel("Region", { exact: true }).selectOption("UT"); // prettier-ignore
  await expect(page.locator("#page")).toContainText("Nothing among the newest notes"); // prettier-ignore
  await page.route(/firestore/, (route) => route.abort());
  await page.getByRole("button", { name: "Look further back" }).click();
  await expect(page.locator("#page")).toContainText("That did not work");
  await page.unroute(/firestore/);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(posts).toHaveText([/Far away/]);
});
test("people have pages, and an author edits and deletes in place", async ({
  page,
}) => {
  await member(page);
  const uid = (await all("usernames")).find(Boolean)!.uid;
  await seed({ body: "My first.", handle: "ada_skis", authorId: uid }, 10);
  await put("usernames/ada_skis", { uid, createdAt: new Date() });
  await seed({ body: "Somebody else." });
  await page.goto("/account");
  const posts = page.locator("#page").getByRole("article");
  await expect(posts).toHaveText([/My first/]);
  await shot(page, "account");
  await posts.getByRole("button", { name: "Edit" }).click();
  await posts.getByLabel("Your note").fill("My first, better.");
  await posts.getByRole("button", { name: "Save note" }).click();
  await expect(posts).toContainText("My first, better.");
  await expect(posts).toContainText("Edited");
  // Without a signal, an edit does not pretend that it was saved.
  await posts.getByRole("button", { name: "Edit" }).click();
  await posts.getByLabel("Your note").fill("Never stored.");
  await page.route(/identitytoolkit|firestore/, (route) => route.abort());
  await posts.getByRole("button", { name: "Save note" }).click();
  await expect(dialog(page)).toContainText("Sign-in is out of reach");
  await dialog(page).getByRole("button", { name: "Close" }).click();
  await expect(posts.getByRole("alert")).not.toBeEmpty();
  await expect(posts.getByLabel("Your note")).toHaveValue("Never stored.");
  await page.unroute(/identitytoolkit|firestore/);
  await posts.getByRole("button", { name: "Cancel" }).click();
  await expect(posts).toContainText("My first, better.");
  await posts.getByRole("button", { name: "Delete" }).click();
  await posts.getByRole("button", { name: "Confirm delete" }).click();
  await expect(posts).toHaveCount(0);
  await page.goto("/u/bo_skis");
  await expect(posts).toHaveText([/Somebody else/]);
  await expect(posts.getByRole("button", { name: "Edit" })).toHaveCount(0);
  await page.goto("/u/nobody_here");
  await expect(page.locator("#page")).toContainText(
    "Nobody has this username.",
  );
});

test("a map opens before anything of Firebase, never loads sign-in for a visitor, and then rests", async ({
  page,
}) => {
  await seed({ targetType: "pin", coordinates: [43.6655, -72.5185] });
  const files: string[] = [];
  // Without motion, a map draws only when something changed.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    const counted = window as unknown as { draws: number },
      { prototype } = WebGL2RenderingContext;
    counted.draws = 0;
    for (const name of [
      "drawElements",
      "drawArrays",
      "drawElementsInstanced",
      "drawArraysInstanced",
    ] as const) {
      const native = prototype[name] as (...args: unknown[]) => void;
      Object.assign(prototype, {
        [name](...args: unknown[]) {
          counted.draws++;
          return native.apply(this, args);
        },
      });
    }
  });
  page.on("request", (request) => files.push(new URL(request.url()).pathname));
  await page.goto("/explore", { waitUntil: "networkidle" });
  await expect(page.locator("#pins button").first()).toBeVisible();
  expect(
    files.filter((file) => /firebase|account|posts|feed/.test(file)),
  ).toEqual([]);
  expect(google.get(page)).toBeUndefined();
  await page.goto("/m/" + SMALL);
  await drawn(page);
  await expect(page.locator("#community b")).toHaveText("1");
  const first = (pattern: RegExp) =>
    files.findIndex((file) => pattern.test(file));
  expect(first(/firebase-app/)).toBeGreaterThan(first(/dem\.bin/));
  expect(files.filter((file) => /account/.test(file))).toEqual([]);
  expect(
    google
      .get(page)!
      .every((request) => request.startsWith("firestore.googleapis.com")),
  ).toBe(true);
  const asked = google.get(page)!.length,
    draws = () =>
      page.evaluate(() => (window as unknown as { draws: number }).draws);
  // The map still prepares things in idle time. After that it stays as it is.
  let before = -1;
  await expect
    .poll(
      async () => {
        const now = await draws(),
          rests = now === before;
        before = now;
        return rests;
      },
      { intervals: [4000], timeout: 90000 },
    )
    .toBe(true);
  await page.waitForTimeout(4000);
  expect(await draws()).toBe(before);
  expect(before).toBeGreaterThan(0);
  expect(google.get(page)).toHaveLength(asked);
});
