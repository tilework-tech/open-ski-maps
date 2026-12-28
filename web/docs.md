# Noridoc: Open Ski Maps web app

Path: @/web

### Overview

- [The homepage](index.html) and `/explore` share one explorer: a regional map and a table of every mountain. [The router](src/main.ts) hides the hero on `/explore` and keeps the explorer mounted while a mountain is open, so returning restores the view and filters.
- A mountain with a pack opens at `/m/<slug>` in the shared [engine](../engine/docs.md). Any other mountain opens a dialog that asks for contributions.
- The site holds no renderer code. Adding a mountain is a data task for the [pipeline](../pipeline/docs.md).

### How it fits into the larger codebase

```
mountains/index.json --> registry.ts --> atlas.ts, directory.ts   (explorer)
                             ^               |  choose a mountain
mountains/<slug>/pack        |               v
   --> tools/packs.mjs --> virtual:packs --> main.ts --> mountSkiMap (engine/)
```

- **Live means a pack exists.** [tools/packs.mjs](../tools/packs.mjs) is a Vite plugin that provides `virtual:packs`, a map from each slug with a pack to a function that opens it. [registry.ts](src/registry.ts) joins it to the [catalog](../mountains/index.json) and marks those mountains live, whatever status the catalog holds. The one exception is a partial build, described below.
- The catalog also supplies names, table facts, aliases and centers, in longitude, latitude order. The [builder and importer](../pipeline/lib/catalog.mjs) refresh its counts.
- [import-pack.mjs](../tools/import-pack.mjs) adds a pack that was built elsewhere. It validates the pack, gives it the catalog slug and refuses to replace an existing one unless told to.
- [CloudFront](../infra/site.cfn.yaml) serves the app shell for `/explore` and `/m/<slug>`. The router handles unknown slugs.

### Core Implementation

- **Explorer:** [atlas.ts](src/atlas.ts) projects mountain centers onto a Web Mercator relief image. Each camera frame [merges nearby pins](src/explorer.ts) by screen distance, so zooming separates clusters. The merge runs on every frame, so it must stay fast as the catalog grows. Choosing a region fits the map to its mountains, or filters the [table](src/directory.ts) when that is showing. The fitted map is at least about 50 miles wide, so a region with one mountain still shows its surroundings. It shifts when a pin, or the cluster that holds it, would lie under the zoom buttons or past the edge. Pins and table rows share one selection handler.
- **No mountain comes first.** The table and the map's switcher list mountains by name until the visitor picks another order.
- **Table search** matches the mountain name, the region code and the full state or province name, with or without accents.
- **Regions:** `regions` in [registry.ts](src/registry.ts) lists the filters.
- **Regional map image:** [bake-atlas.mjs](../tools/bake-atlas.mjs) draws the relief, the outlines and `frame.json`, which tells [atlas.ts](src/atlas.ts) which map tiles the image covers. The inputs are [public terrain tiles and Natural Earth shapes](../mountains/DATA.md#explorer), with the shapes pinned to one commit, so the map can be redrawn at any time. The land fades to the sea color at the edges, so the image has no visible border. The image is much larger than the area of the mountains. A phone that fits them from side to side also shows the land far north and south of them, and a wide screen shows land to the east and west.
- **Opening a mountain:** the engine is a lazy import, and no pack is requested before a mountain opens. The router passes the engine a `signal`, the live mountains in this build for its switcher, and `onMountain` and `onHome` callbacks, so all navigation stays in the router.
- **Leaving:** every route change aborts the current signal. The engine then removes the map, its page listeners and its WebGL context. This also covers a map that is still loading, and an import that finishes late is ignored.
- **Pack delivery** depends on the build:

  | Build | What `virtual:packs` returns | Where the data is |
  | --- | --- | --- |
  | Development | A folder URL | Read from `mountains/<slug>/pack/` on request |
  | Production | A folder URL | Static files under `mountains/<slug>/<content hash>/` |
  | Artifact with `TERRAIN_STORE` | A pack object | Compressed per-mountain chunks, plus a document store for the `dem` and `hazards` grids |

### Add a region

1. Add the postal code and name to `regions` in [registry.ts](src/registry.ts) and to `codes` in [catalog.mjs](../pipeline/lib/catalog.mjs). The builder refuses a new mountain in a state without a code.
2. Build or import the first mountain there, so that the catalog holds the region.
3. If the mountain lies outside the regional map or in its faded edge, change the `frame` line in [bake-atlas.mjs](../tools/bake-atlas.mjs).
4. Run `node tools/bake-atlas.mjs`. It draws fine outlines only for regions in the catalog, and coarse ones for their neighbors.
5. Add a label to `states` in [atlas.ts](src/atlas.ts), and the region to the tests in [web/test](test) and [e2e](../e2e/site.spec.ts).

### Things to Know

- **Pack addresses change with their content.** Browsers may cache pack files for a year, so the hash covers every file in the pack. A changed pack gets a new address and the others keep theirs.
- **The artifact is a second, sandboxed form of the site,** built with `--mode artifact`. It uses hash routes such as `#/m/killington`, and external links go through its host. The sandbox has no network and its bundle is limited to 50 MiB, so the two largest grids cannot be fetched or bundled.
- **Partial builds are only for these sandboxed previews.** One bundle cannot hold every map. `ONLY=stowe,burke` builds the listed packs, and an unknown slug stops the build. `VITE_PREVIEWS` is a JSON object from slug to web address for maps that another preview holds. Those maps count as live, but open a dialog with a link and stay out of the switcher. The production build sets neither, holds every map and has no size limit.
- **An artifact needs its store filled.** The build writes the grid parts as JSON files to the `TERRAIN_STORE` folder. They must be loaded into the `terrain` collection, with each file name (without `.json`) as the key. Keys include the slug, grid and content hash, so parts used by earlier versions must stay. [stored-pack.js](../tools/stored-pack.js) checks the order and count, and a missing part stops the map from loading.
- **Aliases keep old addresses working.** The router replaces an alias such as `/m/burke-mountain` with the canonical address before it opens anything.
- **Failures leave a way back.** If the engine or pack cannot load, the router aborts the mount and shows its own message with the All Mountains button and a button to try again.
- **Weather is live by default.** The visitor's browser asks the national weather service directly, and the map falls back to the pack's dated snapshot. `VITE_LIVE_WEATHER=false` at build time keeps every map on its snapshot. The artifact always does, because its sandbox has no network. `VITE_WEATHER_FEED` names a folder of ready reports to try first. [Live weather](../docs/live-weather.md) covers both settings.
- **Lift and trail status is a sample unless a live file exists.** Once the map is ready, [live-ops.ts](src/live-ops.ts) reads `/live/ops/index.json`, and then the mountain's own file only if the index lists it. [main.ts](src/main.ts) repeats this every 10 minutes until the visitor leaves. A failed request never blocks the map: the last status stays until the [engine](../engine/docs.md) finds it too old. The artifact makes no request. The committed index is empty, which avoids failed requests, and [nothing publishes live files yet](../docs/live-feeds.md#publish).

Created and maintained by Nori.
