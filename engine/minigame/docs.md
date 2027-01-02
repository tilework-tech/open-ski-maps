# Skiing and snowboarding

The map imports [the ride](index.js) only on **Drop in here** or **Shift+S**. The [offline build](../../tools/offline.mjs) excludes it from background downloads. The ride uses the map’s render loop, camera and lighting.

## Ground and motion

[The terrain sampler](mountain.js) reuses a numeric buffer for the horizontal coordinates and the resulting height. It interpolates the drawn triangle under the rider, reads the four bays of each nearby ski bridge from its rendered instance, then applies streamed relief and visible jumps. The sampler divides out the map’s vertical exaggeration before [physics](physics.js) calculates slope and speed. A grounded rider checks contact again before drawing in case a survey tile arrived.

Both views widen with speed, bank into turns and dip on landing. Reduced motion disables those effects. The chase camera samples the ground between the rider and the lens so it can rise over a crest immediately and ease back down.

**Esc** or **Exit** restores the saved camera and orbit target. If the aspect ratio changed during the ride, the camera uses the new aspect ratio and the map’s field of view for it. Exit and map teardown release the ride’s graphics, controls, audio and survey observer.

## Light and snow

[The rider](rider.js) uses different roughness for fabric and polished steel. The visor reflects a simulated horizon and sun more strongly at grazing angles. [Snow effects](effects.js) fit the contact shadow and headlamp pool to the ground.

Each track segment stores the snow firmness where it was cut, so icy ridges keep their glint after the rider enters powder. The spray shader moves fine crystals on firm snow and expands softer clouds in powder. The sun lights their edges by day and the headlamp warms them at night.

## Checks

- `node --test test/minigame.test.mjs` checks physics, warm allocations and snow effects.
- `npm run test:e2e -- minigame.spec.ts` checks both screen sizes, reduced motion and repeated exits.
- With `MESA` and `SHADER_DB` set as in the [benchmark guide](../../bench/README.md), run `RIDE=1 node bench/phones.mjs` to check ride shaders for register spills and fills.
