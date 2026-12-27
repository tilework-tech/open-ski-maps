# Open Ski Maps

Public, MIT-licensed 3D ski maps. [README.md](README.md) lists folders and commands. [CONTRIBUTING.md](CONTRIBUTING.md) defines the data format.

## Rules

- This repository is public. Never commit keys, account IDs, internal links or personal contact details. Deployment values are GitHub Actions variables.
- Never invent map data. Every feature needs a real `source`. Do not copy resort data. Keep OpenStreetMap-derived data in separate files marked ODbL, never in the MIT layers.
- Run `npm test` and `npm run build` before you finish.
- Deploy only with the `deploy` workflow, run manually from `main`. Never sync files to the bucket from a computer.

## Web app

- `web/index.html` holds the page content. `web/src/main.ts` connects it.
- The 3D Killington map replaces the lift scene in `#stage`. Follow `mountLiftScene` in `web/src/lift-scene.ts`: take a container, return `null` without WebGL 2, stop drawing off screen, and start paused when the visitor prefers reduced motion.
- Load Three.js with a dynamic import so it stays out of the first load.
- `web/src/skyline.svg` is generated. Edit `tools/draw-skyline.mjs`, run it, and copy the printed peak positions into `web/index.html`. It downloads USGS elevation data.
- Three.js stays at 0.180. The lift models import a font that is missing from 0.188.

## Analytics

- `web/src/analytics.ts` sends events only from `openskimaps.com` and `www.openskimaps.com`, and only when the build has `VITE_POSTHOG_KEY`. Keep both conditions.
- Events carry no personal data. Page addresses keep only `utm_*` parameters, referrers keep only their origin, and the IP address is replaced.
- Add an event by putting `data-cta` on a link, or by calling `track`.
- In the browser console, `openSkiAnalytics.enable()` prints events. `disable()` stops, and `status()` reports the setting. It never changes what is sent.

## Hosting

[infra/README.md](infra/README.md) covers setup and deployment.
