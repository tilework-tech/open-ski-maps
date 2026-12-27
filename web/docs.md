# Noridoc: Open Ski Maps web app

Path: @/web

### Overview

- [The homepage](index.html) and `/explore` share one explorer. [The router](src/main.ts) hides the hero on `/explore` and keeps the map and table mounted while a mountain is open. Returning restores the active view and filters.
- A pin and its table row use the same selection handler. Available maps open at `/m/:slug`. Other mountains show a contribution dialog.

### How it fits into the larger codebase

- [CloudFront](../infra/site.cfn.yaml) serves the app shell for explorer and mountain deep links. [The router](src/main.ts) handles unknown slugs and keeps a return link available during loading and on failure.
- [MountainRegistry](src/registry.ts) joins [catalog entries](../mountains/index.json) to files discovered by Vite under `mountains/<slug>/pack/`. Catalog centers use longitude then latitude. Distances are great-circle miles from the Killington entry.
- The v6 viewer needs `mountain.json`, `field.json`, `osm.json`, `snapshot.json`, `cover.png` and `lighting.png`. [Killington](../mountains/killington/pack/) also supplies optional `scene.json` and `notes.json`. Rebuild after adding files. A complete file set overrides the catalog status and enables the mountain switcher entry.

### Core Implementation

- [The atlas](src/atlas.ts) projects mountain centers onto a Web Mercator relief map. Each camera frame [merges nearby pins](src/explorer.ts) by screen distance, so zooming separates clusters. Region selection fits the camera to the region’s mountains and sets the [table filter](src/directory.ts).
- The router loads the shared [viewer](src/viewer/main.js) and the selected pack in parallel. [Data activation](src/viewer/data.js) decompresses the terrain and checks grid dimensions. After texture decoding, the viewer starts [WebGL 2](src/viewer/world.js) or [Canvas relief](src/viewer/software.js).
- Only one pack can be active. Route changes abort the previous mount, stop timers and animation, dispose of rendering resources and release the shared grids. Late imports and image decodes check the abort signal before continuing.

### Things to Know

- Live 3D means the pack files are present. [Trail, lift and queue readings](src/viewer/status.js) are illustrative.
- [Weather](src/viewer/conditions.js) uses the saved snapshot by default. Refresh requires `VITE_LIVE_WEATHER=true`, scene weather settings and a top-level HTTP(S) page. Failed requests retain the last sample.
