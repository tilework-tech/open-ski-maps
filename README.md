# Open Ski Maps

Open-source 3D maps of ski trails, glades, lifts and backcountry terrain, built by the people who ski them.

[openskimaps.com](https://openskimaps.com) · 3D mountains across the United States and Canada

![Sunset behind the Killington range](web/public/og.jpg)

At `/explore`, choose a region and zoom into a cluster, or use the table to see what is open today and filter it by **Live data**. Open a mountain from either view, switch mountains in the viewer, or choose **All Mountains** to return. Direct links use `/m/<slug>`, for example `/m/jay-peak`.

One [engine](engine) draws every mountain from a folder of data. It has no code for any single resort. WebGL 2 renders the 3D terrain. Other browsers get an interactive relief map.

Weather is live, estimated for the summit and base from the [US and Canadian weather services](docs/live-weather.md). If they do not answer, the map shows a dated snapshot. **Previous Day** replays yesterday hour by hour. Lifts and trails show status only where a resort reports it. What a report leaves out is drawn as closed and labelled as not reported. See [live lift and trail status](docs/live-feeds.md). In the United States, **Backcountry** leads with the [regional avalanche forecast](docs/avalanche-forecasts.md) where an avalanche center covers the mountain.

Use **Find** to search for a terrain park or halfpipe. The card shows the resort’s report when available. Zoom in on an open park to see illustrative obstacles along the mapped run. Their positions and number can differ from the actual setup.

Friends can share a link and see each other live on a map, once the group function is deployed. Starting a group needs a free account with a confirmed email address, and joining needs none. See [group sharing](docs/group-sharing.md).

To see parking, buses, ski shops, food and essentials in town, open **Layers** and switch on **Village**, once the village function is deployed. The places come from OpenStreetMap. See [village places](docs/village-places.md).

With such an account, you can also share public notes about a mountain and a day. Everyone can read them on the map and at `/feed`. Maps never need an account. See [accounts and shared notes](docs/accounts.md).

For days without a signal, open a mountain and choose **Layers**, then **Save offline**, which needs a free account. Its 3D map and your location then work without a connection, and the last weather and lift status show when they were read. See [offline maps](docs/offline-maps.md).

## Add what you know

You do not need to write code. To correct a run, lift, lodge or view, edit `mountains/<slug>/config.json`. To warn others about access or a closure, use **Add personal note** on the map. The note stays on your device and is not published. You can edit or delete it there at any time. To share one, add it to `mountains/<slug>/notes.json` in a pull request. [CONTRIBUTING.md](CONTRIBUTING.md) explains corrections and notes, and the MIT layers for your own GPS tracks.

To pin an obstacle, choose **Drop personal note** in **Notes** or **Layers**, tap its location and select **Terrain park feature**. Choose the type and mark it **Still here** or **Reshaped**. You can update that report from the pin. It stays on your device.

## Add a mountain

You need Node.js 22.12+ and [uv](https://docs.astral.sh/uv/). Set up once:

```sh
npm ci --ignore-scripts
uv venv .venv && uv pip install --python .venv/bin/python -r pipeline/raster/requirements.txt
```

Then give the resort's rough center. Outside the United States, add the country, for example `--state Québec --country CA`:

```sh
npm run mountain -- big-creek --init --name "Big Creek Ski Area" --state Ohio --center 41.6471,-81.1839
```

This downloads terrain, forest, map and weather data, writes and validates `mountains/big-creek/pack/`, and puts the mountain on the explorer. It ends with a list of what a person should review. Correct `mountains/big-creek/config.json` and run `npm run mountain -- big-creek` again until the list is clean.

To add a pack that was built elsewhere, run `npm run import:pack -- <pack folder>`. Its mountain must be in [mountains/index.json](mountains/index.json).

## Run it

Use Node.js 22.12 or later.

```sh
npm ci
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm test` | Site, infrastructure, engine and pack tests, including the scan for mountain names in the engine |
| `npm run check:mountains` | Validates every pack and contributed layer |
| `npm run test:e2e` | The site in desktop and mobile Chromium. Set `CHROME` to a local Chrome, and `SITE_URL` to test a running build |
| `npm run test:browser` | The engine in Chrome on every mountain and four screen types, notes and the visitor on the mountain, group sharing, and the built site without a connection. `ONLY=stowe,burke` picks the mountains for the engine and performance tests, which still open a few others |
| `npm run test:accounts` | Accounts, shared notes and the rules of the database, over the Firebase emulators. It needs Java 25. See [accounts](docs/accounts.md#test) |
| `npm run test:browser:part -- --shard=2/10` | One of the parts that CI runs side by side. When a run prints tests without a time, add them to [timings.json](test/browser/timings.json) to keep the parts equal. `--smoke` runs the few tests that CI uses for changes to maps and reports, as [ci-matrix.mjs](tools/ci-matrix.mjs) decides |
| `node bench/perf-bench.mjs --engines ../old,.` | Compares the speed and memory of two checkouts. See [bench](bench/README.md) |
| `npm run test:raster` | Terrain analysis. Run it inside the Python environment |
| `npm run build` | Builds the self-contained site in `dist/` |
| `npm run mountain -- <slug>` | Builds a mountain from its `config.json`. Add `--weather`, `--water` or `--lodges` to refresh only that part |
| `npm run backcountry [-- <slug>...]` | Rechecks existing packs for Backcountry and computes navigation for eligible mountains unless `config.json` sets `"navigation": false` |
| `npm run detail -- <slug>...` | Adds 1 m ground to built mountains with lidar. The map loads it only close up |
| `npm run live:weather` | Writes the live weather of every mountain into `.cache/live/weather`. See [live weather](docs/live-weather.md) |
| `npm run live:ops` | Reads lift and trail status from approved resort pages into `.cache/live/ops`. See [the guide](docs/live-feeds.md) |
| `npm run lint` | Formatting of the engine, pipeline and their tests |
| `npm run lifts:export` | Rebuilds the lift GLB files |

## What is where

| Folder | Contents |
| --- | --- |
| [web](web) | The website: Vite, TypeScript and Three.js |
| [engine](engine) | `mountSkiMap(container, pack, options)`, the shared 3D viewer |
| [bench](bench) | Speed, memory and pixel comparisons between two versions of the engine |
| [pipeline](pipeline) | Turns a small `config.json` into a map pack |
| [pack.schema.json](pack.schema.json) | The OpenSkiMountainPack v1 format. Every field is described there |
| [mountains](mountains) | Per mountain: `config.json` and `notes.json` from people, `pack/` from the builder |
| [assets/lifts](assets/lifts) | Lift models as GLB files, and the code that generates them |
| [infra](infra) | AWS hosting for the website |
| [firestore.rules](firestore.rules) | What the browser may read and write in the database of accounts and shared notes |
| [tools](tools) | Vite plugins for packs and offline use, importer, data checks, and the generators of the regional map, the skyline and the app icons |

## Analytics

openskimaps.com counts visits with PostHog. It keeps a random ID in the browser to tell new visits from repeat ones. It uses no cookies, names or session recording, and replaces IP addresses with a placeholder. Copies on any other address, including your computer and forks, send nothing. The code is in [web/src/analytics.ts](web/src/analytics.ts).

## Safety and licensing

These maps are not for navigation. Terrain, closures and snow change.

Code, lift models and original contribution layers use the [MIT license](LICENSE). The explorer index and OpenStreetMap-derived features use ODbL. Read [data sources, transformations and attribution](mountains/DATA.md) and [library and font licenses](web/public/THIRD-PARTY.txt). Elevation comes from the U.S. Geological Survey, Natural Resources Canada, and the governments of Québec, British Columbia, Ontario and Nova Scotia. A few lodge outlines come from other open sources. Weather comes from the National Weather Service and from Environment and Climate Change Canada. Neither endorses this project. Avalanche ratings come from US avalanche centers through [Avalanche.org](https://avalanche.org/), which do not endorse it either. Each map's info panel lists its own credits. The National Park typeface uses the [Open Font License](web/public/fonts-license.txt). Open Ski Maps is independent and not affiliated with any resort. Resort and lift names belong to their owners.
