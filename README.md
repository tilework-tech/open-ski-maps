# Open Ski Maps

Open-source 3D maps of ski trails, glades, lifts and backcountry terrain, built by the people who ski them.

**[openskimaps.com](https://openskimaps.com)** · First mountain: Killington, Vermont

![Sunset behind the Killington range](web/public/og.jpg)

Use the map or table at `/explore` to find a mountain. Pick a region and zoom into a group. Open Killington, Sugarbush or Mad River Glen in 3D and switch mountains in the viewer. Direct links use `/m/<slug>`, for example `/m/killington`. WebGL 2 renders the 3D terrain. Other browsers get an interactive relief map. **All Mountains** returns to the explorer.

The viewer shows dated weather snapshots and sample operations. Live weather refresh is opt-in for standalone builds with a permitted provider plan and `VITE_LIVE_WEATHER=true`. There is no automated resort polling.

## Add what you know

You do not need to write code. Killington's trails, glades, backcountry lines and places are GeoJSON files in [mountains/killington](mountains/killington). [CONTRIBUTING.md](CONTRIBUTING.md) explains how to add to them.

## Run it

Use Node.js 22.12 or later.

```sh
npm install
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm test` | Runs the unit and infrastructure checks |
| `npm run test:e2e` | Tests the app in desktop and mobile Chromium. Install the browser first with `npx playwright install chromium`. Set `SITE_URL` to test a running build. |
| `npm run check:mountains` | Checks the map data |
| `npm run build` | Checks types and builds the site into `dist/` |
| `npm run lifts:export` | Rebuilds the lift GLB files |

## What is where

| Folder | Contents |
| --- | --- |
| [web](web) | The website: Vite, TypeScript and Three.js |
| [mountains](mountains) | Map data and its schemas |
| [assets/lifts](assets/lifts) | Lift models as GLB files, and the code that generates them |
| [infra](infra) | AWS hosting for the website |
| [tools](tools) | Data checks and the skyline generator |

## Analytics

openskimaps.com counts visits with PostHog. It keeps a random ID in the browser to tell new visits from repeat ones. It uses no cookies, names or session recording, and replaces IP addresses with a placeholder. Copies on any other address, including your computer and forks, send nothing. The code is in [web/src/analytics.ts](web/src/analytics.ts).

## Safety and licensing

These maps are not for navigation. Terrain, closures and snow change.

Code, lift models and original contribution layers use the [MIT license](LICENSE). The explorer index and OpenStreetMap-derived features use ODbL. Read [data sources, transformations and attribution](mountains/DATA.md) and [library and font licenses](web/public/THIRD-PARTY.txt). Elevation data and summit names come from the U.S. Geological Survey, and Killington Peak's height from the National Geodetic Survey. Both are in the public domain. The National Park typeface uses the [Open Font License](web/public/fonts-license.txt). Open Ski Maps is independent and not affiliated with any resort. Resort and lift names belong to their owners.
