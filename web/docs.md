# Noridoc: Open Ski Maps web app

Path: @/web

### Overview

- [The homepage](index.html) and `/explore` share one explorer: a regional map and a table of every mountain. [The router](src/main.ts) hides the hero on `/explore` and keeps the explorer mounted while a mountain is open, so returning restores the view and filters.
- A mountain with a pack opens at `/m/<slug>` in the shared [engine](../engine/docs.md). Any other mountain shows a contribution dialog.
- The site holds no renderer code. Adding a mountain is a data task for the [pipeline](../pipeline/docs.md).

### How it fits into the larger codebase

```
mountains/index.json --> registry.ts --> atlas.ts, directory.ts   (explorer)
                             ^               |  choose a mountain
mountains/<slug>/pack        |               v
   --> tools/packs.mjs --> virtual:packs --> main.ts --> mountSkiMap (engine/)
```

- **Live means a pack exists.** [tools/packs.mjs](../tools/packs.mjs) is a Vite plugin that provides `virtual:packs`, a map from each slug with a pack to a function that opens it. [registry.ts](src/registry.ts) joins it to the [catalog](../mountains/index.json) and marks exactly those mountains live, whatever status the catalog holds.
- The catalog also supplies names, table facts, aliases and centers, in longitude, latitude order. The [builder and importer](../pipeline/lib/catalog.mjs) refresh its counts. Distances are great-circle miles from the Killington entry.
- [import-pack.mjs](../tools/import-pack.mjs) adds a pack that was built elsewhere. It validates the pack, gives it the catalog slug and refuses to replace an existing one unless told to.
- [CloudFront](../infra/site.cfn.yaml) serves the app shell for `/explore` and `/m/<slug>`. The router handles unknown slugs.

### Core Implementation

- **Explorer:** [atlas.ts](src/atlas.ts) projects mountain centers onto a Web Mercator relief image. Each camera frame [merges nearby pins](src/explorer.ts) by screen distance, so zooming separates clusters. Choosing a region fits the map to its mountains, or filters the [table](src/directory.ts) when that is showing. Pins and table rows share one selection handler.
- **Regions:** the filters are Vermont, New Hampshire, Maine, New York, Massachusetts and Québec. Connecticut and Rhode Island hills appear only under All regions.
- **Opening a mountain:** the engine is a lazy import, and no pack is requested before a mountain opens. The router passes the engine a `signal`, the live mountains for its switcher, and `onMountain` and `onHome` callbacks, so all navigation stays in the router.
- **Leaving:** every route change aborts the current signal. The engine then removes the map, its page listeners and its WebGL context. This also covers a map that is still loading, and an import that finishes late is ignored.
- **Pack delivery** depends on the build:

  | Build | What `virtual:packs` returns | Where the data is |
  | --- | --- | --- |
  | Development | A folder URL | Read from `mountains/<slug>/pack/` on request |
  | Production | A folder URL | Static files under `mountains/<slug>/<content hash>/` |
  | Artifact with `TERRAIN_STORE` | A pack object | Compressed per-mountain chunks, plus a document store for the `dem` and `hazards` grids |

### Things to Know

- **Pack addresses change with their content.** Browsers may cache pack files for a year, so the hash covers every file in the pack. A changed pack gets a new address and the others keep theirs.
- **The artifact is a second, sandboxed form of the site,** built with `--mode artifact`. It uses hash routes such as `#/m/killington`, and external links go through its host. The sandbox has no network and its bundle is limited to 50 MiB, so the two largest grids cannot be fetched or bundled.
- **An artifact needs its store filled.** The build writes the grid parts as JSON files to the `TERRAIN_STORE` folder. They must be loaded into the `terrain` collection, with each file name (without `.json`) as the key. Keys include the slug, grid and content hash, so parts used by earlier versions must stay. [stored-pack.js](../tools/stored-pack.js) checks the order and count, and a missing part stops the map from loading.
- **Aliases keep old addresses working.** The router replaces an alias such as `/m/burke-mountain` with the canonical address before it opens anything.
- **Failures leave a way back.** If the engine or pack cannot load, the router aborts the mount and shows its own message with the All Mountains button.
- **Weather is a saved snapshot by default.** Live weather needs `VITE_LIVE_WEATHER=true` at build time and is never used in the artifact. Lift and trail status is illustrative.

Created and maintained by Nori.
