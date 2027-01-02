# Open Ski Maps

Public, MIT-licensed 3D ski maps. [README.md](README.md) lists folders and commands. [CONTRIBUTING.md](CONTRIBUTING.md) explains corrections and new mountains.

## Rules

- This repository is public. Never commit keys, account IDs, internal links or personal contact details. Deployment values are GitHub Actions variables, except the AWS role, which is a secret because Actions logs are public.
- Never invent map data. Every feature needs a real `source`. Do not copy resort data. Do not copy coordinates or ratings from commercial trail apps. Credit every source with its license. `test/credits.test.mjs` fails when a new credit has no license, but it cannot find a source that nobody credited. Keep OpenStreetMap-derived data in separate files marked ODbL, never in the MIT layers.
- Never show a status that nobody reported. No samples, placeholders or guesses for lifts, trails, waits, grooming or snow depth. Without a report, the map says nothing. Where nobody reports lifts, they stand still outside typical hours, and a map without any report labels that as typical hours. When no report lists groomed runs, a card and the map may show typical grooming from OpenStreetMap, always labelled as map data. On a day with a report, a lift or trail that it leaves out is drawn as closed but labelled as not reported. Crowds come only from reported lift waits. Label estimates as estimates.
- Run `npm test`, `npm run check:mountains`, `npm run lint` and `npm run build` before you finish.
- Run `npm run test:accounts` too when you change accounts, shared notes, group sign-in or `firestore.rules`. It needs Java 25.
- Commit with `NORI_CHAT_RESOLVER=none git commit`, so that no internal link reaches this public repository.
- The `deploy` workflow publishes every push to `main`. Never sync files to the bucket from a computer.

## Weather

- [docs/live-weather.md](docs/live-weather.md) explains live weather. Use only services whose terms allow commercial use, and never Open-Meteo without a paid plan. The sandboxed preview must stay offline.
- [docs/avalanche-forecasts.md](docs/avalanche-forecasts.md) explains avalanche ratings. Never show a rating that has expired or that does not match the mountain's zone. Canada stays off, because its service needs a private key.

## Live status

- [docs/live-feeds.md](docs/live-feeds.md) explains live lift and trail status. Read only public reports, never get past a login, a key or a bot challenge, and add a resort that asks us to stop to `pipeline/live/ops/opt-out.mjs`.
- `/api/ops/<slug>` runs `infra/live-ops-lambda/`. It never answers 403 or 404, which the distribution replaces with a page.

## Group sharing

- [docs/group-sharing.md](docs/group-sharing.md) explains how friends see each other on a map. Never log or track names, codes or positions, and never add backups of the table.
- Names and colors come from other people. Treat them as untrusted.
- `/api/group/*` runs `infra/group-share-lambda/`. It never answers 403 or 404 either.

## Village places

- [docs/village-places.md](docs/village-places.md) explains the places in town. The layer must stay off at first, and the map must ask for nothing before a visitor wants it.
- `/api/village/<slug>` runs `infra/village-lambda/`. It never answers 403 or 404 either.
- Ask only `overpass.private.coffee`, and never `overpass-api.de`, whose operator asks apps to stay away.
- Names and links come from OpenStreetMap, where anyone can edit them. Treat them as untrusted.

## Accounts and shared notes

- [docs/accounts.md](docs/accounts.md) explains accounts, the data and the rules. Opening maps, reading notes and joining a group never need an account.
- Load the Firebase SDK only through a dynamic import, and never in the first load of a map.
- Usernames and notes come from other people. Treat them as untrusted text, and never as HTML.
- Change `firestore.rules` together with `test/accounts/rules.test.ts`. No workflow publishes the rules or the indexes.
- The Firebase settings come only from the `VITE_FIREBASE_*` variables. Never write their values in this repository.
- Never send usernames or account IDs to analytics.

## Offline maps

- [docs/offline-maps.md](docs/offline-maps.md) explains how a saved mountain opens without a connection.
- The service worker never touches `/api/*`, `/live/*` or other sites. It never deletes a saved mountain.
- Saved weather and status always show the time when they were read. Saved status follows the same age rules as live status. Never keep an avalanche forecast on the device.
- `OFFLINE` in `web/src/tiles.ts` and the relief level in `tools/offline.mjs` must match.
- Never cache `sw.js` as immutable.

## Engine and packs

- Keep `engine/` free of mountain names, coordinates and special cases. If a mountain needs something new, add an optional field to [pack.schema.json](pack.schema.json) and read it in the engine. `test/decoupled.test.mjs` enforces this.
- Never edit `mountains/<slug>/pack/`. Change `config.json` or `notes.json` and rebuild, or import a whole pack.
- Treat packs as untrusted. Put their text in the page with `textContent` or `escape`, and pass links through `createPack`.
- A change to the format needs the schema, `pipeline/lib/validate.mjs`, the invented resort in `test/fixtures/resort.mjs` and [engine/docs.md](engine/docs.md). Changes that existing packs cannot satisfy need a new version number.
- Three.js stays at 0.180. The lift lettering uses a font that is missing from 0.188.

## Web app

- `web/index.html` holds the page content. `web/src/main.ts` connects it.
- [web/docs.md](web/docs.md) explains the explorer, registry and mount lifecycle. Load the engine and packs only when a mountain opens, and always leave through the mount's abort signal, which frees its graphics memory.
- The original USGS skyline source is archived in `tools/draw-skyline.mjs`. The homepage uses a decorative winter illustration.

## Analytics

- `web/src/analytics.ts` sends events only from `openskimaps.com` and `www.openskimaps.com`, and only when the build has `VITE_POSTHOG_KEY`. Keep both conditions.
- Events carry no personal data. Page addresses keep only `utm_*` parameters, `/u/<name>` becomes `/u`, referrers keep only their origin, and the IP address is replaced.
- Events without a connection are dropped. Never store them or send them later.
- Add an event by putting `data-cta` on a link, or by calling `track`.
- In the browser console, `openSkiAnalytics.enable()` prints events. `disable()` stops, and `status()` reports the setting. It never changes what is sent.

## Hosting

[infra/README.md](infra/README.md) covers setup and deployment.
