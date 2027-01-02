# Accounts and shared notes

A visitor can create an account, share public notes about a mountain and a day, and read those of everybody in a feed. Accounts are in Firebase Auth. Usernames, notes and reports are in Firestore, and the browser talks to both directly. [firestore.rules](../firestore.rules) is the only check on what it may write.

[What needs an account](#what-needs-an-account) · [Email confirmation](#email-confirmation) · [Posting limits](#posting-limits) · [Usernames](#usernames) · [Privacy](#privacy) · [Data](#data) · [Rules](#rules) · [Indexes](#indexes) · [What loads when](#what-loads-when) · [Moderation](#moderation) · [Settings](#settings) · [Publish the rules](#publish-the-rules) · [Roll out the abuse protections](#roll-out-the-abuse-protections) · [Test](#test) · [Where the code is](#where-the-code-is)

## What needs an account

| Without an account | With an account | With a confirmed email address too |
| --- | --- | --- |
| Open every map | Choose a username, and change it | Post a shared note |
| Read shared notes, the feed and the page of a person | Save a map [offline](offline-maps.md) | Edit your own notes |
| Join a [group](group-sharing.md) | Delete your own notes | Report a note |
| Open and remove saved maps | | Start a group |
| Write personal notes, which stay on the device | | |

- **The map asks only when it must.** The dialog says why an account is needed, and asks for a confirmed address only where the table does. After that, the visitor goes on with what they wanted. Closing the dialog changes nothing.
- **Two ways to sign in:** email with a password, or Google.
- **The account page** at `/account` changes the username, the password and the email address, lists the visitor's notes and signs out. A new email address counts only after its link was opened.

## Email confirmation

- **Signing up with a password sends an email.** The address is confirmed once its link was opened. If the email could not be sent, the account is there anyway.
- **Google accounts are confirmed from the start.**
- **Accounts from before this check** are unconfirmed too, unless they came from Google. They never got an email, so their owners send one with the button.
- **Two buttons help.** The dialog and `/account` have **Resend verification email** and **I verified — refresh**. The Notes panel shows a notice with **Confirm your email**, which opens the dialog.
- **The site only asks. The rules and the [group function](group-sharing.md#requests) decide.** Both read the ID token of the sign-in, which can be up to an hour older than the confirmation. When Firebase says that the address is confirmed and the token does not, [account-service.ts](../web/src/account-service.ts) gets a new token.

## Posting limits

- **At least 30 seconds between two new notes, and at most 30 new notes a day.** The day is in UTC. The pause also holds across midnight.
- **Edits and deletes do not count.** Deleting a note gives neither the time nor the count back.
- **The note and the count are written together** or not at all. The ID of the note holds the day and the count, so one count cannot carry several notes.
- **The clock of the device must have the right day in UTC.** Otherwise the note is refused, and the form says to check the date and the time.

## Usernames

- **Form:** 3 to 20 of the characters `a-z`, `0-9` and `_`. Capitals are not allowed, so that two people cannot differ only by them.
- **One person, one name.** An account without a username does not count as signed in. This happens after a first sign-in with Google, and the dialog then asks for a name.
- **A rename releases the old name.** Anybody can take it from then on.
- **A note always shows the name that its author has now.** The site looks it up in the profile behind `authorId`. So a name that somebody else took never stands on old notes of the person before, whatever the note itself says.
- **A rename rewrites old notes too.** Each note holds a copy of its author's name. The name and the profile change together or not at all. The notes follow in groups of 20 and do not count as edited. Without a confirmed email address, they keep the old copy, and the site still shows the current name.

## Privacy

- **Public:** the username, and everything in a shared note. So are the random ID of the account and the time when it was created, because the documents hold them. The ID of a new note, and so the link to it, holds the account ID, the day in UTC and which note of that day it was.
- **Only its owner can read the document in `postLimits`,** with the time of the last note and the count of the day.
- **The email address stays in Firebase Auth.** Firestore never gets it, and no page shows it to others.
- **The group table stores only a hash of the account ID.** Friends see the name that someone typed for the group, not the username. See [group sharing](group-sharing.md#privacy).
- **Analytics never gets a username.** [analytics.ts](../web/src/analytics.ts) reports `/u/<name>` as `/u`, and removes the ID of a note from the address.
- **On the device,** the browser keeps the account ID, the username and whether the email address is unconfirmed in `localStorage`, and Firebase keeps the session.
- **App Check brings in reCAPTCHA,** if the build [has its key](#settings). Google then receives what its script collects, also from visitors without an account.

## Data

| Collection | ID of a document | Fields |
| --- | --- | --- |
| `users` | The account ID | `handle`, `createdAt`, `updatedAt`. The rules also allow `displayName`, which the site never writes |
| `usernames` | The username | `uid`, `createdAt` |
| `posts` | `<account ID>_<day>_<dayCount>`, from `postLimits`. Older notes have a random one | `authorId`, `handle`, `mountainSlug`, `mountainName`, `skiDate`, `body`, `category`, `targetType`, `createdAt`, `updatedAt`, and the target below |
| `postLimits` | The account ID | `lastPostAt`, `day` and `dayCount`. `day` is the day in UTC, like `2027-01-02`, and `dayCount` the number of notes posted on it |
| `reports` | `<post ID>_<account ID>` | `postId`, `reporterId`, `reason`, `createdAt` |

`handle` is the username. `skiDate` is the day on the mountain, like `2027-01-02`. `targetType` says what a note is about:

| `targetType` | More fields |
| --- | --- |
| `mountain` | None |
| `trail`, `lift`, `lodge` | `targetId`, the pack ID, and `targetName` if the feature has a name |
| `pin` | `coordinates`, as latitude and longitude. The site keeps five decimals |

The address `/m/<slug>?note=<post ID>` opens a map with that note and its day.

## Rules

- **Everybody can read** a note, a profile or a username by its ID, and lists of notes. Nobody can list profiles, usernames, counts or reports.
- **A list holds at most 50 notes.** A query without a limit, or with a higher one, is refused.
- **A username and its profile belong together.** Neither can be created, changed or released without the other.
- **Posting, editing and reporting need a confirmed email address.** The rules read `email_verified` in the ID token. Deleting a note and changing a username do not need it.
- **A new note needs its count.** Both are in one write, and the ID of the note must match. A count goes up by one, and starts again at one on a new day. Nobody can delete it or set it back.
- **A note carries the current username of its author.** It has 1 to 500 characters and one of the known categories. Its day must exist and can be at most one day ahead, because it can already be tomorrow at the mountain.
- **Only the author changes a note.** They can change the text, the category and the day, but not the mountain or the target. Only they can delete it.
- **Times come from the server.** The browser cannot choose them.
- **One report for each person and note.** It needs a note that exists and a reason of up to 300 characters. Nobody can read, change or delete it from the site.
- **Everything else is refused,** also unknown fields and other collections.

The categories are in the rules and in [post.ts](../web/src/post.ts). Change both together.

## Indexes

[firestore.indexes.json](../firestore.indexes.json) holds an index for each filtered list. All lists show the newest first.

| Filter | Fields of the index | Used by |
| --- | --- | --- |
| Mountain and day | `mountainSlug`, `skiDate`, `createdAt` | A map, and the feed |
| Mountain | `mountainSlug`, `createdAt` | All days on a map, and the feed |
| Author | `authorId`, `createdAt` | `/u/<name>`, `/account` and a rename |
| Category | `category`, `createdAt` | The feed |
| Day | `skiDate`, `createdAt` | The feed |

- **Other filters run in the browser.** These are the region, and a category together with a mountain or a day. Firestore then filters by the mountain with its day, or else by the day, or else by the category. The browser leaves out what does not match the rest.
- **Such a search has an end.** It reads at most five pages of 50 notes at a time. The button under the list then goes on with older ones.

## What loads when

- **Nothing of Firebase loads in the explorer.** A map asks for its notes once the browser is idle, or after three seconds at most. A link to a note asks as soon as the map is ready. `/feed`, `/account` and `/u/<name>` ask at once.
- **Reading needs only Firestore Lite,** the small version of the SDK without live updates. The same day is not asked for again within a minute.
- **App Check loads only if the build has its key.** It then starts before the first request to Firestore or Auth, with its own part of the SDK and the reCAPTCHA script of Google. So reading notes loads them too, also without an account. Without the key, neither loads.
- **The SDK for sign-in loads when somebody needs the account.** It is the larger part.
- **The browser remembers who is signed in.** The stored name is only a hint for the menu and the buttons. Before anything uses the account, the site asks Firebase, and opens the dialog if the session has ended.
- **Without a connection** the map says that shared notes need one, and asks again when it returns.

## Moderation

The site has no page for moderators. People with access to the Firebase project do this in the Firebase console:

- **Read reports** in the collection `reports`. `postId` names the note.
- **Delete a note** in the collection `posts`.
- **Leave `postLimits` alone.** After its document is deleted, the count starts again at one. The person then cannot post again on that day in UTC while a note with the same ID exists.
- **Close an account** in Authentication, by disabling it. Its notes stay until someone deletes them.

The site also has no button to delete an account.

## Settings

The build reads these variables. They are public, because every browser gets them. The [deploy workflow](../infra/README.md#set-up) takes them from GitHub Actions variables. Never write their values in this repository.

| Variable | Value |
| --- | --- |
| `VITE_FIREBASE_PROJECT_ID` | The ID of the Firebase project |
| `VITE_FIREBASE_API_KEY` | The web API key |
| `VITE_FIREBASE_AUTH_DOMAIN` | The domain for the Google window |
| `VITE_FIREBASE_APP_ID` | The ID of the web app |
| `VITE_FIREBASE_APP_CHECK_SITE_KEY` | Optional. The site key of reCAPTCHA v3, which switches on App Check. [Add the attribution first](#roll-out-the-abuse-protections) |

- **All or none of the first four.** If one is missing, the site has no accounts, no feed and no shared notes, and a map is saved without an account.
- **Groups still need an account then.** The [group function](group-sharing.md#requests) checks by itself, so nobody can start a group on such a build. Joining works.
- **The sandboxed preview never has accounts,** whatever the variables say.
- **The project needs** both ways to sign in switched on in Authentication, and the address of the site in its authorized domains. The group function must [name the same project](../infra/README.md#group-sharing).

## Publish the rules

The deploy workflow does not publish [firestore.rules](../firestore.rules) or [firestore.indexes.json](../firestore.indexes.json). Use the Firebase CLI from the root of the repository, or paste the rules and add the indexes in the console:

```sh
firebase deploy --only firestore --project <project ID>
```

- **When:** before a deploy that needs the change, or right after it. Until then, the site can ask for something that the old rules refuse.
- **Indexes take time.** A filter fails until its index is built. The console shows the progress.

## Roll out the abuse protections

1. **Publish the rules** [as above](#publish-the-rules), right after the `deploy` workflow of the merge has finished. Until both are live, new notes fail: the new site needs `postLimits`, and the old site does not write it. Pages that were open before need a reload. Reading is not affected, and the indexes do not change.

   To check it, use two test accounts on the site:

   - The one without a confirmed address is asked to confirm it, and cannot post. The site itself stops it, so this alone does not prove that the rules are live.
   - The confirmed one posts a note. The old rules would refuse it.
   - A second note within 30 seconds is refused, and the form says to wait.

2. **The group function needs no step.** The `deploy` workflow publishes its code on every push to `main`, so the email check is live with the merge. Run [deploy-stack.yml](../.github/workflows/deploy-stack.yml) only if that step failed or the stack itself changed. Running it anyway is harmless, because it publishes the same code. Start it when [no `deploy` run is waiting](../infra/README.md#set-up).

3. **Switch on App Check.** It is optional and can come later.

   1. Add the attribution to the site. The SDK hides the reCAPTCHA badge, and Google then wants a visible line: "This site is protected by reCAPTCHA", with links to Google's privacy policy and terms. The site does not have this line yet. Do not set the key before it does.
   2. [Create a reCAPTCHA v3 key](https://www.google.com/recaptcha/admin/create) for the domains of the site. It has two parts, a site key and a secret key.
   3. In the Firebase console, open **Security > App Check > Apps** and register the web app with the **secret** key. That key goes nowhere else.
   4. Set the **site** key as the GitHub Actions variable `VITE_FIREBASE_APP_CHECK_SITE_KEY`, and run the `deploy` workflow.
   5. Under **App Check > APIs**, watch the metrics of Cloud Firestore until almost all requests are verified.
   6. Press **Enforce** for Cloud Firestore. This can take up to 15 minutes.

   Some blockers stop reCAPTCHA. Notes still load for these visitors until App Check is enforced, and not after that. On a network that drops Google's requests without an answer, notes and signing in can wait for up to a minute. To go back, press **Unenforce**.

## Test

```sh
npm run test:accounts
```

This needs Java 25. It starts the Firebase emulators and runs three parts:

| Part | What it asks |
| --- | --- |
| [rules.test.ts](../test/accounts/rules.test.ts) | The rules, with good and bad writes |
| [service.test.ts](../test/accounts/service.test.ts) | Accounts and notes through the real SDK |
| [accounts.spec.ts](../test/accounts/e2e/accounts.spec.ts) | The built site, on a computer and on a phone |

- **The app has no setting for the emulators.** The tests send its requests there instead, through [emulators.ts](../test/accounts/emulators.ts). No test reaches a real project.
- **Chrome:** set `CHROME` to a local Chrome, as for the other browser tests.
- **`npm test` needs no emulator.** It covers the [notes on a map](../web/test/community.test.ts), the [questions for an account](../web/test/auth.test.ts), the [start of App Check](../web/test/firebase-app.test.ts) and the [drawing](../test/community.test.mjs) without a Firebase project.

## Where the code is

- [auth.ts](../web/src/auth.ts) reads the settings, remembers who is signed in and asks for an account. `needsEmail` says what needs a confirmed address. It also puts the question before **Save offline**. It holds no Firebase code.
- [account-service.ts](../web/src/account-service.ts) talks to Firebase Auth, sends the email that confirms an address and claims usernames. [account-ui.ts](../web/src/account-ui.ts) has the dialog, the account page and the buttons for the confirmation.
- [community.ts](../web/src/community.ts) gives the engine the notes of one map. [posts.ts](../web/src/posts.ts) reads and writes them in Firestore. [firebase-app.ts](../web/src/firebase-app.ts) makes the one app that both services share, and starts App Check.
- [post.ts](../web/src/post.ts) describes a note. [post-ui.ts](../web/src/post-ui.ts) has its forms and its card in a list. [feed.ts](../web/src/feed.ts) has the feed and the page of a person.
- [sheet.ts](../web/src/sheet.ts) has the dialog and the fields that all of them use, with [account.css](../web/src/account.css).
- [engine/community.js](../engine/community.js) draws the panel, the pins and the notes on the cards. The [engine](../engine/docs.md) stores nothing itself.
- [firestore.rules](../firestore.rules) and [firestore.indexes.json](../firestore.indexes.json) belong to the database. [firebase.json](../firebase.json) names them and the ports of the emulators.
- [identity.mjs](../infra/group-share-lambda/identity.mjs) checks a sign-in for the group function, and says whether the email address is confirmed.
