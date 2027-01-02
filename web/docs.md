# Noridoc: Open Ski Maps web app

Path: @/web

### Overview

- [The homepage](index.html) and `/explore` share one explorer: a regional map of every mountain and a table of those with a 3D map. [The router](src/main.ts) hides the hero on `/explore` and keeps the explorer mounted while a mountain is open, so returning restores the view and filters.
- A mountain with a pack opens at `/m/<slug>` in the shared [engine](../engine/docs.md). Any other mountain opens a dialog that asks for contributions.
- `/feed`, `/account` and `/u/<name>` stand in place of the explorer. They belong to [accounts and shared notes](../docs/accounts.md), which a build can also leave out.
- The site holds no renderer code. Adding a mountain is a data task for the [pipeline](../pipeline/docs.md).

### How it fits into the larger codebase

```
tiles.mapterhorn.com --> terrain.worker.ts --> basemap.ts <-- shipped tiles
                                                   |
mountains/index.json                               v
mountains/regions.json --> registry.ts --> atlas.ts, directory.ts, search.ts   (explorer)
                             ^               |  choose a mountain
mountains/<slug>/pack        |               v
   --> tools/packs.mjs --> virtual:packs --> main.ts --> mountSkiMap (engine/)
                                               |
                                               v
                                          offline.ts --> Cache Storage --> sw.js   (saved mountains)
tools/offline.mjs --> /sw.js: the page and the list of app files

main.ts --> auth.ts ------------------> account-service.ts --> Firebase Auth, Firestore
        --> community.ts, feed.ts ----> posts.ts ------------> Firestore   (shared notes)
```

- **Live means a pack exists.** [tools/packs.mjs](../tools/packs.mjs) is a Vite plugin that provides `virtual:packs`, a map from each slug with a pack to a function that opens it. [registry.ts](src/registry.ts) joins it to the [catalog](../mountains/index.json) and marks those mountains live, whatever status the catalog holds. The one exception is a partial build, described below. The plugin also provides `virtual:pack-sizes`, the bytes that each map reads to open, so the site can say how large a download is.
- The catalog also supplies names, table facts, aliases and centers, in longitude, latitude order. The [builder and importer](../pipeline/lib/catalog.mjs) refresh its counts. `liveOps` says whether the resort has a [live report](../docs/live-feeds.md) that the site may read. The builder sets it from the [providers](../pipeline/live/ops/wired.mjs), and `node pipeline/live/ops/coverage.mjs` sets it for every mountain.
- **One list names the regions.** [regions.json](../mountains/regions.json) holds the code and name of every state and province in the United States and Canada. The site, the [builder](../pipeline/lib/catalog.mjs) and the [map drawing tool](../tools/bake-atlas.mjs) all read it.
- **The explorer map uses one outside service.** The visitor's browser asks `tiles.mapterhorn.com` for elevation when the map is closer than the shipped tiles. [DATA.md](../mountains/DATA.md#explorer) lists the sources and licenses.
- [import-pack.mjs](../tools/import-pack.mjs) adds a pack that was built elsewhere. It validates the pack, gives it the catalog slug and refuses to replace an existing one unless told to.
- [CloudFront](../infra/site.cfn.yaml) serves the app shell for `/explore`, `/feed`, `/account` and `/u/<name>`, and for `/m/<slug>` the mountain's own page. A missing page falls back to the app shell with status 404, and the router handles the address.

### Core Implementation

- **Explorer:** [atlas.ts](src/atlas.ts) holds the camera, pins, names and state outlines. Each camera frame [merges nearby pins](src/explorer.ts) by screen distance, so zooming separates clusters. Each group tracks its nearest later neighbor. If the horizontal or vertical gap alone exceeds the current best distance, the search skips that candidate. Ties go to the earlier pin. Choosing a place hides the pins outside it and fits the map to the rest, or filters the [table](src/directory.ts) when that is showing. The fitted map is at least about 50 miles wide, so a region with one mountain still shows its surroundings. It shifts when a pin, or the cluster that holds it, would lie under the zoom buttons or past the edge. A state name moves up or down when a pin stands in the middle of the state. It takes its place before the labels of the pins, and is hidden when no place is free. Pins, table rows and search results share one selection handler.
- **No mountain comes first.** The table and the map's switcher list mountains by name until the visitor picks another order.
- **Table status:** "Live data" or "Map only" comes from `liveOps`, and the filter uses it. A mountain without a report today still says "Live data".
- **Open counts:** the trails, lifts and acres that are open come from one request to [`/api/ops/summary`](../docs/live-feeds.md#summary) when the table is shown. The totals beside them are what the resort reports on, as in the map's panel, and not the mapped counts of the other columns. A dash means that nothing was reported, and such rows sort last in both directions. When the lifts have closed for the night, Trails open says "Closed overnight" and sorts as 0.
- **One place and one search:** [main.ts](src/main.ts) holds the chosen place and the search text for both views, so they stay when the view changes. The address holds neither. When they leave out a mountain, the number of those left shows by the title. Otherwise that element is empty, but it keeps its place in the page, because screen readers announce only its changes.
- **Search:** `searcher` in [explorer.ts](src/explorer.ts) ranks the matches. The name as typed comes first, then short forms such as Mt, Mount and Mont, then older addresses, and the state or province. Accents, punctuation and spaces do not matter. The name of a broad region counts only when no mountain matches otherwise, so "Alaska" means the state and not all of West Coast & Alaska.
- **Search results:** on the map, a search hides the pins that do not match. The camera moves only when every match lies outside the view, and comes back when the search ends. [search.ts](src/search.ts) lists the best matches, with those outside the chosen place under "Elsewhere". Enter opens the active result, or the first one. Escape clears the search. In the table the rows are the results, so no list opens.
- **Regions:** `regions` in [registry.ts](src/registry.ts) keeps the entries of [regions.json](../mountains/regions.json) that hold a mountain in the catalog, in the order of that file. Those with a live map react to a tap on the map.
- **Broad regions:** `BROAD` in [registry.ts](src/registry.ts) groups the states and provinces and sets the order of their buttons. A place is the code of a state, the name of a broad region, or empty for everything, and `inPlace` tests it. The explorer shows a row of broad regions, and under it the states of the open one. Only those with a live map get a button. A tap on a state on the map also opens its broad region.
- **Camera:** positions are in Web Mercator units from [mercator.ts](src/mercator.ts), where the whole world is 256 wide. At a scale of 2^z, one unit is one pixel of zoom z.
- **Relief:** [basemap.ts](src/basemap.ts) draws 512-pixel tiles on a canvas under the outlines and pins. [tiles.ts](src/tiles.ts) picks them for each view. Until a tile arrives, the matching part of a coarser one stands in.

  | Levels | Area | Where the tiles come from |
  | --- | --- | --- |
  | 0 to 3 | The world | Shipped with the site |
  | 4 and 5 | Around North America | Shipped with the site |
  | Up to 12, where no tile is shipped | All land | Elevation from Mapterhorn, painted in the browser |

- **Painting:** [terrain.worker.ts](src/terrain.worker.ts) fetches elevation tiles and colors them away from the page, so panning stays smooth. It uses the same [shade.ts](src/shade.ts) as the drawing tool, so shipped and fetched tiles match. Contour lines start at level 10. Lakes come from Natural Earth, because elevation does not say where the water is.
- **Few requests:** the map asks for tiles only when it comes to rest or when a flight starts. It cancels tiles that leave the view, limits how many load at once, and keeps only the most recently used.
- **Drawing the shipped files:** [bake-atlas.mjs](../tools/bake-atlas.mjs) writes the tiles in `web/src/basemap/`, and the outlines, lakes, names and `coverage.json`. The Natural Earth shapes are pinned to one commit. Run `node tools/bake-atlas.mjs` with Node.js 22.18 or later, because it imports TypeScript. Downloads stay in `.cache/atlas`.
- **Share card:** the description in [index.html](index.html) is fixed text and holds no counts. Search engines and link previews read it without running the page. [vite.config.ts](../vite.config.ts) would still fill `%MOUNTAINS%` and `%REGIONS%` from the catalog, but the page uses neither now.
- **A page for each mountain:** in the production build only, [tools/pages.mjs](../tools/pages.mjs) copies the finished homepage to `m/<slug>/index.html` for every live mountain and each of its aliases, with its own title, description, canonical address and Open Graph tags. An alias page names the current address as canonical. The description takes the vertical from the pack, and mentions backcountry or live status only where the map has them. The build stops if [index.html](index.html) lacks one of these tags. The plugin also writes `sitemap.xml`, which [robots.txt](public/robots.txt) names.
- **Titles:** [meta.ts](src/meta.ts) holds the mountain title that these pages share with the router. The router updates the title and the canonical address on every address change.
- **Opening a mountain:** the engine is a lazy import, and no pack is requested before a mountain opens. The router passes the engine a `signal`, the live mountains in this build for its switcher, and `onMountain` and `onHome` callbacks, so all navigation stays in the router. `onInterest` sends the `live_updates_requested` event with the mountain's slug when a visitor votes for live lift and trail status. The vote fetches no status.
- **Layers follow the visitor:** [layers.ts](src/layers.ts) keeps the layers that the visitor switched in `localStorage`, under one key for all mountains. [main.ts](src/main.ts) passes them to the engine as `savedLayers` and gives it `keepLayers` as `onLayers`. Each change is merged into what is stored at that moment, because another tab can have changed it. Values that are not true or false are ignored. When storage is blocked or full, the choices stay in memory until the page closes.
- **Group sharing:** [group.ts](src/group.ts) gives the engine its `group` option. It owns the requests, the GPS and what the browser remembers, and the engine only draws. It makes no request and does not ask for the GPS until the visitor starts or joins a group. The router hands it the account, which only starting a group needs. [Group sharing](../docs/group-sharing.md) explains the behavior, the privacy rules and the requests.
- **Village places:** [village.ts](src/village.ts) gives the engine its `village` option. It makes no request until the engine asks. Then it reads `/live/village.json`, and asks `/api/village/<slug>` only if that file says that the service is there. The artifact has no such layer. [Village places](../docs/village-places.md) explains the requests.
- **Accounts:** `createAccounts` in [auth.ts](src/auth.ts) knows who is signed in. Its `require` checks the account with Firebase, or opens the dialog of [account-ui.ts](src/account-ui.ts), and resolves without a person when the visitor declines. Saving a map, starting a group, and posting, editing, deleting and reporting notes all go through it. Where `needsEmail` says so, it also asks for a [confirmed email address](../docs/accounts.md#email-confirmation). [account-service.ts](src/account-service.ts) holds everything that needs the SDK for sign-in.
- **Shared notes:** `createCommunity` in [community.ts](src/community.ts) gives the engine its `community` option, in the same way as `group`. It holds the notes of the chosen day, and the engine only draws them. [posts.ts](src/posts.ts) asks Firestore, and [post-ui.ts](src/post-ui.ts) has the forms. [Accounts and shared notes](../docs/accounts.md) explains the data, the rules and the privacy.
- **Feed and people:** `pageAt` in [main.ts](src/main.ts) picks the page, and [feed.ts](src/feed.ts) draws the feed and the notes of one person. Both use one list, which reads page by page and ends with the signal of the route. Some filters run in the browser, as [Indexes](../docs/accounts.md#indexes) explains.
- **Offline maps:** `createKeeper` in [offline.ts](src/offline.ts) holds one cache for each saved mountain. The router asks it for the folder to open, gives the engine its `offline` controls and `savedWeather`, and hands it each new weather report and status. `gatedCopy` in [auth.ts](src/auth.ts) wraps these controls, so that saving asks for an account. Updates of a saved map go through the keeper itself and never ask. [saved.ts](src/saved.ts) draws the Offline maps button and its dialog. [atlas.ts](src/atlas.ts) and [directory.ts](src/directory.ts) mark what is saved. [sw.js](src/sw.js) answers page visits, app files and saved packs, and [tools/offline.mjs](../tools/offline.mjs) builds it. [Offline maps](../docs/offline-maps.md) explains what is kept and what a deploy changes.
- **Leaving:** every route change aborts the current signal. The engine then removes the map, its page listeners and its WebGL context. This also covers a map that is still loading, and an import that finishes late is ignored.
- **Pack delivery** depends on the build:

  | Build | What `virtual:packs` returns | Where the data is |
  | --- | --- | --- |
  | Development | A folder URL | Read from `mountains/<slug>/pack/` on request |
  | Production | A folder URL | Static files under `mountains/<slug>/<content hash>/` |
  | Artifact with `TERRAIN_STORE` | A pack object | Compressed per-mountain chunks, plus a document store for the `dem` and `hazards` grids |

### Add a region

In the United States and Canada, the explorer already knows every state and province. Build or import the first mountain there, and its button appears under its broad region. Then add the region to the lists in [explorer.test.ts](test/explorer.test.ts) and [site.spec.ts](../e2e/site.spec.ts). The second list also names the broad region.

For another country, follow these steps, then add the region to the same test lists:

1. Add the code and name of the region to [regions.json](../mountains/regions.json). The builder refuses a new mountain in a region that is not listed. If a postal code is already taken, use an ISO 3166-2 style code.
2. Include the country's shapes and region names, under the same codes, in [bake-atlas.mjs](../tools/bake-atlas.mjs), and run it. It stops when a listed region has no outline. Without an outline, the button and pins work, but the region cannot be highlighted or tapped on the map.
3. To group the regions your own way, add a broad region with their codes to `BROAD` in [registry.ts](src/registry.ts). Otherwise, regions with ISO 3166-2 style codes, such as `JP-01`, share the name of their country. Any other region stands alone, without a second row.

The relief needs no change, because elevation tiles cover land worldwide.

### Things to Know

- **The keeper is optional.** `startOffline` returns nothing in development, in the artifact, and in browsers without service workers or Cache Storage. The explorer then hides its offline controls, and the engine offers none.
- **A save is complete or does not count.** The record of a mountain goes into its cache last. A newer map is downloaded beside the older copy, which goes on the next visit, because an open map may still read it.
- **The caches are the truth.** Other tabs save and remove maps too, so the keeper reads the record again under a lock before it changes anything.
- **A saved mountain keeps its pack folder.** The published address can change with a deploy, so the router opens the folder that the keeper names. With a connection the keeper first saves the published one again, and gives the older copy only when that takes too long.
- **`navigator.onLine` can be wrong.** `disconnected` in [offline.ts](src/offline.ts) trusts it only when it says that there is no connection. Requests that would fail are then skipped. A connection that leads nowhere is covered by time limits.
- **Two files name the relief that works offline.** Levels 0 to 2 are kept on the device. `OFFLINE` in [tiles.ts](src/tiles.ts) and the filter in [tools/offline.mjs](../tools/offline.mjs) must agree, or the explorer asks for tiles that are not there.
- **Zoom stops at level 12.** Mapterhorn covers the whole world only down to that level, and a closer view would stretch the terrain. Clusters no longer merge there. The last neighbors stand in a circle instead, so that each pin can be opened. The zoom buttons are disabled at both limits.
- **Open sea is never requested.** The service answers 404 there, which would log errors in the console. `coverage.json` lists the one-degree cells of the Copernicus GLO-30 model that hold land.
- **The map works without the terrain service.** A failed tile rests for 30 seconds, and the shipped tiles stay on screen. When nothing sharper will come, the relief around North America fades to plain land with crisp state borders instead of a blur.
- **Some browsers get only the shipped tiles.** The worker needs `OffscreenCanvas`. It also checks that the canvas returns the pixels it was given, because protection against fingerprinting changes them, and in elevation data that means false cliffs. The artifact never starts the worker and requests no terrain.
- **Why Mapterhorn:** its [terms](https://mapterhorn.com/faq/) allow commercial use of the public endpoint, and browsers may read its tiles from another site. The Terrain Tiles bucket on AWS is meant for use inside AWS, not for visitors' browsers.
- **Pack addresses change with their content.** Browsers may cache pack files for a year, so the hash covers every file in the pack, with the tiles of [streamed ground](../engine/docs.md#core-implementation) in `detail/`. A changed pack gets a new address and the others keep theirs.
- **The artifact is a second, sandboxed form of the site,** built with `--mode artifact`. It uses hash routes such as `#/m/killington`, and external links go through its host. The sandbox has no network and its bundle is limited to 50 MiB, so the two largest grids cannot be fetched or bundled. Its maps have no streamed ground.
- **Partial builds are only for these sandboxed previews.** One bundle cannot hold every map. `ONLY=stowe,burke` builds the listed packs, and an unknown slug stops the build. `VITE_PREVIEWS` is a JSON object from slug to web address for maps that another preview holds. Those maps count as live, but open a dialog with a link and stay out of the switcher. The production build sets neither, holds every map and has no size limit.
- **An artifact needs its store filled.** The build writes the grid parts as JSON files to the `TERRAIN_STORE` folder. They must be loaded into the `terrain` collection, with each file name (without `.json`) as the key. Keys include the slug, grid and content hash, so parts used by earlier versions must stay. [stored-pack.js](../tools/stored-pack.js) checks the order and count, and a missing part stops the map from loading.
- **Aliases keep old addresses working.** The router replaces an alias such as `/m/burke-mountain` with the canonical address before it opens anything.
- **Failures leave a way back.** If the engine or pack cannot load, the router aborts the mount and shows its own message with the All Mountains button and a button to try again. If the engine's script itself is missing, as in a page that was open during a deploy, that button reloads the page. A mountain that is not saved says so without a connection, and opens when the connection returns.
- **Weather is live by default.** The visitor's browser asks the national weather service directly, and the map falls back to the report kept with a saved mountain, or to the pack's dated snapshot. `VITE_LIVE_WEATHER=false` at build time keeps every map on its snapshot. The artifact always does, because its sandbox has no network. `VITE_WEATHER_FEED` names a folder of ready reports to try first. [Live weather](../docs/live-weather.md) covers both settings.
- **Backcountry shows the avalanche forecast of the region.** [main.ts](src/main.ts) switches it on everywhere except in the artifact. The visitor's browser asks Avalanche.org only after Backcountry opens on a US map. [Avalanche forecasts](../docs/avalanche-forecasts.md) has the details.
- **Lift and trail status appears only where there is a report.** [live-ops.ts](src/live-ops.ts) asks `/api/ops/<slug>` first. If that has no status, it reads `/live/ops/index.json`, and then the mountain's own file only if the index lists it. The first request starts while the map loads, and [main.ts](src/main.ts) keeps this going every 10 minutes until the visitor leaves.
- **The site works without the status service.** [A function](../docs/live-feeds.md#on-demand) answers `/api/ops` once the stack is updated. A JSON `null` means that the mountain has no feed. A web page or a plain 404 means that the host has no service, and the site does not ask again during that visit. Any other error, or no answer within 20 seconds, counts as a failed request.
- **The table never waits for the open counts.** It draws at once and fills them in when they arrive. While it is on the screen it is drawn again every 10 minutes and when its tab returns, and asks for new counts after 10 minutes, or one minute after a failure. A failure keeps the last counts, but [directory.ts](src/directory.ts) drops each row at its `validUntil`. The artifact makes no request and shows dashes.
- **A failed status request never blocks the map.** The last status stays until the [engine](../engine/docs.md) finds it too old. If this visit has none, a saved mountain brings the one that the device kept. Both are passed on as `saved`, so the panel gives their time. Without a connection no request is made. The artifact makes no request and tells the map that there is no status. The committed index is empty, which avoids failed requests, and [nothing publishes status files yet](../docs/live-feeds.md).
- **An invitation lives in the address.** `navigate` in [main.ts](src/main.ts) carries `#group=<code>` through alias redirects and to another mountain, but not to the explorer. There the signal aborts, and sharing stops.
- **Change the fragment only with `history.replaceState`.** Assigning `location.hash` fires `popstate`, and the router would mount the map again.
- **Group writes need their own headers.** CloudFront signs requests for the function but cannot hash a body, so the page sends `x-amz-content-sha256`. The signature replaces `Authorization`, so the token of a pin travels in `x-member-token`. Whoever started the group also sends a Firebase ID token in `x-id-token`.
- **The site works without the group service.** An answer that is not JSON means that the host has none, and the panel says that sharing is offline. The artifact has no group, because its sandbox has no network.
- **Accounts are optional.** Without all four required `VITE_FIREBASE_*` variables, and always in the artifact, `accounts` in [main.ts](src/main.ts) is undefined. The links to the feed and the account stay hidden, their addresses lead to the explorer like any unknown one, and saving a map asks for nothing. The group service still refuses to start a group.
- **Firebase never delays a map.** Only [account-service.ts](src/account-service.ts), [posts.ts](src/posts.ts) and [firebase-app.ts](src/firebase-app.ts) import the SDK, and the router loads them with a dynamic import. Anything else may import only their types. With the optional key for App Check, `appFor` starts it before the first request of either service, from a chunk of its own. The first request for notes waits until the browser is idle. [A test](../test/accounts/e2e/accounts.spec.ts) checks the order of the requests.
- **The remembered name is a hint.** The browser keeps the account ID, the username and whether the email address is unconfirmed, so that the menu and the Notes panel show them at once. They prove nothing. Ask `require` before any work that needs the account.
- **Notes and usernames are untrusted.** They come from other people. `node` in [sheet.ts](src/sheet.ts) takes only text, so build their elements with it.
- **A link to a note lives in the address.** `/m/<slug>?note=<id>` loads the day of the note, and then the router passes its ID to `select`. An alias redirect keeps it. A note that is gone, or that belongs to another mountain, gives a message in the panel.

Created and maintained by Nori.
