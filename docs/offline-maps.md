# Offline maps

Phones lose their signal on chairlifts. A visitor can save a mountain, and its 3D map then opens without a connection, also after the browser was closed. My location works there too. Most mountains take about 2 MB. Saving needs an [account](accounts.md). Opening and removing a saved map needs none.

[What a visitor sees](#what-a-visitor-sees) · [What is kept](#what-is-kept) · [Without a connection](#without-a-connection) · [Deploys and versions](#deploys-and-versions) · [Where the code is](#where-the-code-is)

## What a visitor sees

- **Save offline** is in Layers, under the legend. It gives the size first, then the progress, then the time of the copy and a button to remove it. The page has to stay open during the download.
- **Saving asks for an account.** Without one, the sign-in dialog opens, and the download starts right after it. A build [without accounts](accounts.md#settings) does not ask.
- **Offline maps** is a button in the explorer. Its dialog lists the saved mountains with their size and date, gives the total, and opens or removes each one.
- **The explorer marks what is saved.** Pins have a mark, and the table has a label and the filter **Saved offline**.
- **Problems have a message:** the device is full, the download broke off, or the browser blocks storage. A failed save leaves no half map, and an older copy stays.
- **On an iPhone or iPad, the site belongs on the Home Screen first.** An app on the Home Screen and Safari have separate storage, so a map saved in one is missing in the other. Safari can also clear its storage after a week without a visit. The dialog says so in Safari.

## What is kept

| Part | When | Where |
| --- | --- | --- |
| The site itself: page, scripts, styles, fonts, icons and the coarse relief of the explorer | After the first map has opened. An app on the Home Screen does it at its first start | `openskimaps-shell-<version>` |
| A mountain: every pack file that the map reads | When the visitor saves it | `openskimaps-mountain-<slug>` |
| The latest weather, and the latest lift and trail status | With a saved mountain, and again after each new report | The same cache as the mountain |

Both are caches in the browser's Cache Storage.

- **Who only looks at the explorer downloads nothing for this.** The engine is most of the site, so it waits for the first map.
- **With Data Saver on,** the site itself is kept only once the visitor saves a mountain.
- **A save counts only when it is complete.** The record of a mountain is written last. A later visit removes a download without a record, unless another tab still works on it.
- **Tabs share the maps.** They take turns through Web Locks, and tell each other when a map came or went.
- **The browser is asked to protect the storage** with `navigator.storage.persist()` after a save. It may refuse, and can then clear the maps when space runs low.
- **Avalanche forecasts are never kept.** An old rating could mislead. See [Avalanche forecasts](avalanche-forecasts.md).
- **Analytics, the scripts of Firebase and the finer relief are not kept,** because they need a connection anyway.
- **Streamed ground is not kept.** A few mountains load finer ground close up, in tiles that would add about 5 MB. Without a connection, a saved map shows its plain ground there. The size before the download leaves the tiles out.

## Without a connection

- **Weather and status show their age.** They read "Offline · Saved" with the time when they were read, or only "Saved" while the device says that it has a connection.
- **The age rules for status still apply.** Status that was read more than 12 hours ago or on another day at the resort is refused, and the panel says that the saved report is too old to show. A report that was read today but has an earlier date shows its snow, notes and groomed runs with that date, but [no status](live-feeds.md#response). Weather has no such limit, so its time matters.
- **A mountain that is not saved says so.** The page offers the way back and opens the map when the connection returns.
- **Group sharing pauses.** The panel says that it needs a connection, and nobody can start or join a group. [Group sharing](group-sharing.md#on-the-map) has the details.
- **Shared notes need a connection.** The panel says so, and the notes come when it returns. Personal notes are on the device and still show.
- **The explorer shows only the coarse relief.** It asks for no sharper tiles until the connection returns.
- **Analytics sends nothing.** Events are dropped, not sent later. A visit that begins without a connection sends none at all.
- **A connection can lead nowhere.** The browser then still reports one. Page visits stop waiting after 3.5 seconds, and a mountain with an outdated copy after 6 seconds. Both then open what is kept.

## Deploys and versions

The build writes `/sw.js`, a service worker that holds the HTML of the page, a list of files and a version made from their content. `/shell.json` holds the same list for workers of older versions.

- **Page visits go to the network first:** `/`, `/explore`, `/feed`, `/account`, `/u/<name>` and `/m/<slug>`. They skip the browser's own cache, so a deploy shows at once. The kept page opens only when the server fails, answers with a 5xx status or takes too long.
- **A saved mountain opens in a new version only when its scripts are there.** The worker reads `/shell.json` and brings the new files first. If that takes too long, the kept version opens once more, because a new page without its scripts would stay blank.
- **App files and saved mountains come from the device first.** Their addresses change with their content.
- **Everything else passes through:** `/api/*`, `/live/*`, other sites, and requests that are not `GET`.
- **A new version installs whole or not at all.** It then takes over at once and deletes the older shells. It never deletes a saved mountain.
- **Saved mountains outlive a deploy.** A changed pack has a new address, and the record remembers the old one. Without a connection the old copy opens. With one, the new map is saved first and then opens. If that takes too long, the old copy opens and the download goes on. This needs no account. The old files go on the next visit. The dialog says when a newer map is waiting.
- **Only production builds have the worker.** A development server does not register it. The sandboxed preview, built with `--mode artifact`, has neither the worker nor the manifest.

[Hosting](../infra/README.md#deploy) explains how `sw.js` must be cached.

## Where the code is

- [tools/offline.mjs](../tools/offline.mjs) is the Vite plugin that writes `sw.js` and links the [manifest](../web/public/manifest.webmanifest). It decides which files are kept. New files in `assets/` are included by themselves, and files in `web/public` must be added to its list.
- [sw.js](../web/src/sw.js) is the worker.
- [offline.ts](../web/src/offline.ts) saves, replaces and removes mountains, keeps the reports, and registers the worker. `gatedCopy` in [auth.ts](../web/src/auth.ts) asks for the account before a save.
- [saved.ts](../web/src/saved.ts) draws the button and the dialog in the explorer.
- [engine/offline.js](../engine/offline.js) draws the controls in Layers. The [engine](../engine/docs.md) stores nothing itself.
- [tools/packs.mjs](../tools/packs.mjs) gives the size of each mountain before the download.
- [tools/draw-icons.mjs](../tools/draw-icons.mjs) draws the app icons from the favicon. Run it after changing the favicon.
- [offline.test.mjs](../test/browser/offline.test.mjs) builds the site, serves it by the rules of the distribution, and opens it in Chrome without a connection. It is part of `npm run test:browser`.
