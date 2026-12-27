# Noridoc: Open Ski Maps web app

Path: @/web

### Overview

- [The homepage](index.html) and `/explore` share one explorer. [The router](src/main.ts) hides the hero on `/explore` and keeps the map and table mounted while a mountain is open. Returning restores the active view and filters.
- A pin and its table row use the same selection handler. Available maps open at `/m/:slug`. Other mountains show a contribution dialog. The artifact uses hash routes such as `#/m/killington` inside its frame.

### How it fits into the larger codebase

- [CloudFront](../infra/site.cfn.yaml) serves the app shell for explorer and mountain deep links. [The router](src/main.ts) handles unknown slugs and keeps a return link available during loading and on failure.
- [MountainRegistry](src/registry.ts) joins [catalog entries](../mountains/index.json) to files discovered by Vite under `mountains/<slug>/pack/`. Catalog centers use longitude then latitude. Distances are great-circle miles from the Killington entry.
- The [importer](../tools/import-pack.mjs) reads a parent `pack.json` manifest. The projection ID matches the source slug, which can differ from the catalog slug (`magic` maps to `magic-mountain`). The registry checks [required files](../mountains/schema/pack-files.json) to determine availability in the map, table and switcher.
- The importer copies the manifest’s `projection` file (`config.json`) to `pack/mountain.json` for [coordinate conversion](src/viewer/coordinates.js). The input’s `mountain.json` holds separate catalog metadata. Presentation, mapped places and weather settings become `pack/scene.json`.

### Core Implementation

- [The atlas](src/atlas.ts) projects mountain centers onto a Web Mercator relief map. Each camera frame [merges nearby pins](src/explorer.ts) by screen distance, so zooming separates clusters. Region selection fits the camera to the region’s mountains and sets the [table filter](src/directory.ts).
- [Vite](../vite.config.ts) emits lazy chunks under `dist/mountains/<slug>/`. The router loads the shared [viewer](src/viewer/main.js) and only the selected pack in parallel. [Data activation](src/viewer/data.js) decompresses the terrain and checks grid dimensions. After texture decoding, the viewer starts [WebGL 2](src/viewer/world.js) or [Canvas relief](src/viewer/software.js).
- [Terrain packing](../tools/pack-terrain.mjs) applies the Engine v1 [lossless grid codec](src/viewer/grid.js) to the near and distant elevations during builds. It selects a predictor by compressed size and encodes differences from neighboring samples. The viewer restores the original quarter-meter heights. Development reads the unmodified source grids.
- [Lift animation](src/viewer/lifts.js) uses one [model kit](src/viewer/astra/models.js) for open and bubble chairs, surface lifts, gondolas and trams. Mixed lifts repeat a block of chairs and a cabin. A reversible tram moves two cabins in opposite lanes. Transfers board at both ends. [Historical lifts](src/viewer/status.js) have no wait and remain closed even when animated.
- In Night mode, [routes](src/viewer/routes.js) draw a glow beneath lit segments to preserve the difficulty colors. The viewer counts unique mapped ways and hides the night badge when none are tagged.
- Only one pack can be active. Route changes abort the previous mount, stop timers and animation, dispose of rendering resources and release the shared grids. Late imports and image decodes check the abort signal before continuing.

### Things to Know

- Standalone builds include all terrain in the lazy chunks. In `--mode artifact`, setting `TERRAIN_STORE` to an output directory writes field chunks there and puts their key prefix and count in the build. The artifact owner must seed and verify the `terrain` collection with viewer read and owner write access. Keep chunks referenced by earlier versions. Keys include the slug, a content hash and a sequence number.
- The [loader](src/registry.ts) reads matching pages from the artifact store on selection and checks the sequence and count before decoding. Missing chunks trigger the router’s retry message. A store-backed build requires the artifact SDK and its populated store.
- 3D Live means the pack files are present. [Trail, lift and queue readings](src/viewer/status.js) are illustrative.
- [Weather](src/viewer/conditions.js) uses the saved snapshot by default. Refresh requires `VITE_LIVE_WEATHER=true`, scene weather settings and a top-level HTTP(S) page. Failed requests retain the last sample.

Created and maintained by Nori.
