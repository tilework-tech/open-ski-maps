# Noridoc: engine

Path: @/engine

### Overview

- The shared Three.js renderer. `mountSkiMap` in [index.js](index.js) draws any OpenSkiMountainPack v1 inside a container element.
- It replaces a prototype that was hardwired to one resort. Everything specific to a mountain now comes from the pack, and [decoupled.test.mjs](../test/decoupled.test.mjs) fails if a renderer file names one.
- This file documents the API and grid storage. [pack.schema.json](../pack.schema.json) describes every pack field, and [AGENTS.md](../AGENTS.md) holds the rules for changing the format.

### How it fits into the larger codebase

```
mountains/<slug>/pack --> readFiles --> worker.js --> prepare.js   grids, ground mask, terrain, forest
                              |                          |
                              v                          v
                          outlinePack ------------> index.js (state, controls)
                                                       |-- world.js     WebGL 2
                                                       |-- software.js  2D relief
                                                       |-- inspect.js   cards, search, trail lines
```

- Packs come from [pipeline/](../pipeline/docs.md). The renderer does not run the JSON Schema. Full validation happens there, and [pack.js](pack.js) repeats only the checks a browser needs.
- [pack.js](pack.js) and [conditions.js](conditions.js) use no DOM or WebGL because the pipeline imports them, for the grid codec and the weather snapshot. A change to either affects builds as well as the map. Tests run [prepare.js](prepare.js) and what it imports in Node too, so keep the DOM out of those as well.
- [web/src/main.ts](../web/src/main.ts) is the host page. The engine never changes mountains or addresses itself. It reports the visitor's choice, and the [site](../web/docs.md) ends one map and mounts another.

### Core Implementation

- **API:** `mountSkiMap(container, source, options)` returns at once. The container needs a height. `source` is a pack folder URL, its `mountain.json` URL, or a pack object with grids as bytes or base64. [index.d.ts](index.d.ts) has the types.

  | Returned       | Effect                                                                             |
  | -------------- | ---------------------------------------------------------------------------------- |
  | `ready`        | Resolves to the decoded pack, or rejects after showing the reason in the container |
  | `destroy()`    | Removes the map and frees its graphics memory, also while loading                  |
  | `select(id)`   | Pins a feature by pack ID. Returns whether it was found                            |
  | `camera(view)` | Flies to a view by index or name. Returns whether it exists                        |
  | `set(change)`  | Changes `time`, `weather`, `previous` or `layers`. Unknown names are ignored       |

  | Option             | Effect                                                                                                            |
  | ------------------ | ----------------------------------------------------------------------------------------------------------------- |
  | `mountains`        | List of `{ slug, name, state }`. Replaces the title with a mountain switcher                                      |
  | `onMountain(slug)` | Called when the visitor picks another mountain                                                                    |
  | `home`             | Address of the All Mountains link, which appears beside the switcher                                              |
  | `onHome()`         | Handles a plain click on that link. Clicks with a modifier key still open a new tab or window                     |
  | `liveWeather`      | Fetches weather on load and then regularly, if the pack names its weather points. A failure keeps the last report |
  | `openLink(url)`    | Receives external links, for hosts that control how visitors leave the page                                       |
  | `layers`           | Starting layer switches by name, merged over the defaults                                                         |
  | `renderer`         | `"2d"` forces the relief map that browsers without WebGL 2 get                                                    |
  | `signal`           | Aborting it has the same effect as `destroy()`                                                                    |
  | `fetch`            | Replaces `fetch` for pack files and weather                                                                       |

- **Preparing a map:** [background.js](background.js) starts two inline workers while the files load. One paints and compresses the ground mask. The other decodes and shapes the terrain, then plants the forest with the density that the first one sends it. Both hand their arrays over without a copy. Meanwhile the page starts the GPU and builds the controls under the loading cover. `outlinePack` in [pack.js](pack.js) gives it a pack without elevation, and `fill` adds that later. If a page's policy blocks workers, or one fails for any reason, the page runs the same steps itself through `prepare`. `createPack` returns a complete pack for tools and tests.
- **Grid storage:** each `.bin` file is one zlib stream of square planes, row by row from the north-west corner. [pack.js](pack.js) predicts every cell from its west, north and north-west neighbors and stores the zigzag-coded difference. A plane starts with a byte that names its predictor, chosen by compressed size. In a `uint16` plane, all low bytes come before all high bytes. The coding is lossless. `mountain.json` gives each grid's size, type, spacing and scale, and a grid of another length is refused.
- **Trust boundary:** `createPack` drops links that are not HTTP(S), refuses `dem` or `far` grids without a positive spacing and scale, refuses grids of the wrong length, and discards incomplete weather. Pack text is still untrusted after this, so it reaches the page through `textContent` or the `escape` helper in [hud.js](hud.js).
- **Feature types:** `createPack` adds a runtime `type` to every feature: `trail`, `lift`, `offmap`, `lodge` or `place`. Pack files do not store it. [notes.js](notes.js) adds `pin` for dropped notes. Cards, search, status and notes all branch on `type`, while `kind` is the subtype from the pack.
- **State:** `draw` in [index.js](index.js) owns one mutable `state` object (time, weather, layers, current view). Controls change it and call `update` or `conditions`, and the active renderer reads it. Both renderers offer almost the same methods, so the controls rarely need to know which one is running.
- **Page isolation:** [ui.js](ui.js) creates a shadow root whose frame is a size container. [style.css](style.css) uses container queries, and `ui.local`, `ui.box`, `ui.width` and `ui.height` give positions relative to the map. Window sizes and raw `clientX` values are wrong for an embedded map.
- **Ground cover:** [cover.js](cover.js) paints forest, roads, lift lines, runs, buildings and water into one mask at load. [terrain.js](terrain.js) colors the ground from it, and [prepare.js](prepare.js) plants trees from it. Editing a trail, lift or road in a pack therefore changes the forest. Glades thin existing trees and never add any. A glade line thins a strip 68 m wide, unless the trail's `width_m` sets another width for a narrow glade. Mountains with runs lit for night skiing get a second texture, which glows in Night mode. It holds only the runs open on the chosen day, and is painted again when the day changes. The 2D relief draws the same runs as a glow beneath the trail colors.
- **Mask textures:** [surface.js](surface.js) compresses the full-size mask to one byte per texel, as BC7 for computers ([bc7.js](bc7.js)) or two-channel EAC for phones ([eac.js](eac.js)). It keeps a half-size copy at two bytes per texel, because averages do not fit blocks well. `readMask` in [terrain.js](terrain.js) mixes the two the way a GPU mixes sizes. A block with both a road and water keeps only the water, and the shader reads the road there from the half size. A device with neither format gets the whole mask at two bytes. Both encoders weigh errors by how much they show, and [their test](../test/surface.test.mjs) checks them with a decoder written from the specifications.
- **EAC in three.js 0.180:** this release does not know the format, but it looks up unknown ones on the graphics context. `maskFormat` puts the constant there, and `restore` does it again after a lost context. Release 0.182 has a name for it.
- **Night lights from far away:** three things keep them visible. The glow is mixed in after haze and fog. `paintLit` draws every mip level itself, with runs at least two pixels wide, because averaging a large image dims a narrow run until bloom ignores it. And [routes.js](routes.js) adds a halo beneath the lines of lit runs as the view moves away, because a line keeps its width on the screen and would cover the glow.
- **Sky:** a shader in [sky.js](sky.js) draws the gradient, the glow and the sun or moon, so they need no pixels and show no bands. Only clouds and stars are painted. The cloud texture holds how much of each cloud color covers a texel, not the color, so golden hour and alpenglow share one painting. It is painted as tall as the view needs. Clear skies drop it, and daylight drops the stars.
- **Colors of light:** [palette.js](palette.js) holds the ground, forest and haze colors for each time and weather. `update` in [terrain.js](terrain.js) sends the current ones to the shaders.
- **Ground and forest:** [tiles.js](tiles.js) splits the terrain into tiles so the renderer can skip what is out of view, with the positions and normals of a single mesh. [forest.js](forest.js) draws clusters of 16 trees per instance and reads each tree's place from a texture. Trees sit there in random order, so drawing the first part of a block thins it evenly with distance. That distance combines the way from the focus to the block with the way from the eye to the focus, so turning the map never changes the number of trees. Zooming does, and the shadows follow once the view holds still. The script drops whole clusters and the shader hides the rest, so their distance formulas must match.
- **Lifts:** [lifts.js](lifts.js) lays out cables and towers, then draws each model with instancing. Distant lifts share one pool per model and color. Close up, terminals with the same roof share one body, and only the lettering belongs to one station. [ropes.js](ropes.js) merges all cables into one mesh and recolors only the lines that change. On a surface lift, `surface` picks the carrier, such as a T-bar or J-bar. On a gondola, `openAir` draws the standing baskets of a cabriolet, and the card says Open-air gondola.
- **Find:** the search in [inspect.js](inspect.js) matches names and a lift's `aliases`, which hold other names that skiers use. Results show only the main name.
- **Opening:** `start` in [world.js](world.js) compiles every shader and draws the first frame behind the loading cover, and `ready` resolves after that. It draws that frame directly and does not wait for an animation frame, which browsers hold back in a background tab and in another site's iframe below the fold. Close-up lift models are then built one at a time in idle moments and sent to the GPU, so flying to a lift never waits.
- **Frame loop:** [world.js](world.js) keeps the last terrain color and depth. When only lifts move, it redraws just the lifts over that image, and only once the nearest one could have moved a quarter of a pixel. Lifts run on their own clock, which stands still while the visitor's system asks for reduced motion. Every frame gets its bloom, also during a drag, because leaving it out made night lights flicker.
- **Trail lines:** [occlusion.js](occlusion.js) tells whether terrain hides a point. It skips cleared ground with a pyramid of local maximum heights and must agree with the plain march in [its test](../test/occlusion.test.mjs). An answer depends only on where the eye is. `blocked` in [world.js](world.js) keeps it for up to three frames while the map moves slowly, and tests every point again as soon as the view holds still.

### Things to Know

- **An area is not a descent.** Some runs are mapped only as an outline. With `area`, a trail's `path` is a closed outline, shaded in its grade color. It has no length, drop or pitch, and its card offers only the Full view. A glade area thins the forest inside it, and any other area clears it. On a backcountry feature, `area` marks a perimeter: it is drawn as a dashed line without shading, and the card says that it shows no descent.
- **Route warnings come from the pack.** On backcountry features, `accessLabel` replaces the generic label for the route's kind on the card, and also shows under its marker. `maxSlope_deg` adds the steepest pitch, and `nearCliff` adds a possible cliff to that line.
- **Retired lifts are history.** A `retired` lift is always closed and has no wait, whatever the operations file says. It still moves, while a lift that is closed for the day stops.
- **Performance work has a benchmark.** [bench/](../bench/README.md) compares two checkouts of the engine, frame by frame and pixel by pixel. Read its rejected ideas before trying a new one.
- **Fog is never removed.** Clear air sets the fog density to zero. Removing the fog, like adding an instance color late, would compile every shader again during use.
- **Only the steepness layer uses `discard`.** It turns off early depth tests on most GPUs, so trees switch to a second shader while hazard patches show.
- **Masks are small and short-lived.** The page drops its copy of the mask, the lit runs, the clouds and the stars once the GPU has them. The lit runs come in every size that the GPU may read. After a lost context, `restore` makes them all again on the page.
- **Tree places are exact.** The random series that plants the forest depends on every texel it reads. One changed texel moves every tree after it. Compress or resize the mask only after `density` has been read from the canvas.
- **Shadows are read from a 16-bit depth texture**, not from the packed colors that three.js expects. [terrain.js](terrain.js) patches the ground and tree shaders for this. A new material that receives shadows needs the same patch. `depthOnly` in [world.js](world.js) also takes away the color target that three.js insists on, and leaves one texel in its place.
- **Refused WebGL calls are only warnings.** Chrome does not report them as errors, and the thing being drawn just goes missing. Tests and the benchmark treat them as failures through `isError` in [probe.js](../bench/probe.js).
- **Developer tools do not slow workers.** They throttle only the page, so a simulated phone makes the worker look faster than it is. The benchmark holds its answers back to make up for that (`slowWorkers`).
- **Private browsing modes that scramble canvas pixels** also scramble the ground mask, because it is read back from a canvas.
- **Shader patches fail loudly.** Use `swap` in [shader.js](shader.js). A plain `replace` does nothing when three.js renames a chunk. Production builds skip shader error checks, so use a development server to read compile errors.
- **Projected points are reused.** [inspect.js](inspect.js) writes each frame into the same arrays, so copy any that must outlive it.
- **Phone controls are 44px.** The last rules in [style.css](style.css) set this for narrow portrait containers, and [a browser test](../test/browser/engine.test.mjs) presses around every control. The day switch and the map labels are smaller.
- **Label sizes are cached.** Measuring the page forces a layout. A `ResizeObserver` and `update` clear the cache in [index.js](index.js). Code that moves a panel without resizing it must call `remeasure`.
- **Heights are relative.** Shader haze and cloud bands use a level where 0 is the resort base and 1 is its summit, so they sit correctly on tall and small mountains. The vertical has a lower limit to keep very flat resorts stable. Display height is exaggerated around a datum partway up the mountain.
- **The first camera sets the hero side.** The place of the sun in the sky, the default lodge view and the area buttons all take their direction from `cameras[0].eye`. Changing that camera moves all of them. A lodge's own `view` overrides its framing.
- **Shared lift endpoints are separated automatically.** When two lifts end at nearly the same point, each terminal slides along its own line to leave room for both bullwheels. Carpets and rope tows stay in place. Packs need no manual offset.
- **Cleanup is a stack.** `draw` registers a cleanup for each resource once it exists. `release` aborts the shared signal, which removes page listeners, then runs the stack in reverse. The first entry loses the WebGL context if the renderer has not already done so, which covers a failure before the renderer exists. The context starts before the files arrive, so a browser may drop it while they load. `idle` in [index.js](index.js) then waits until it is back. It also waits for a busy GPU without holding up the page, because the first question three.js asks would. A failed load releases everything but keeps the host element to show the reason.
- **The model cache is shared.** [astra/models.js](astra/models.js) caches lift geometry for the whole module, and disposing one map clears it for every map on the page.
- **Keyboard ownership:** page-level shortcuts act only when `ui.listening()` is true. That means the map has focus, or nothing has focus and the pointer is over the map or the map fills the window. `ui.typing` reads the composed path because events from a shadow root report the host as their target.
- **Missing status is not closed status.** Without an operations file, [operations.js](operations.js) reports `known: false`. Everything except retired lifts draws as open, cards say that status is not available, and the closed-trails switch is hidden. A feature that an existing file omits counts as open.
- **Views borrow layers.** A camera can list layers to switch on. The next view switches off only those that were off before. If the visitor uses a layer's switch, that layer stops being borrowed.
- **Live weather has its own link check.** [conditions.js](conditions.js) follows NWS links only to the official NWS API, so a pack cannot send a visitor's browser to another server.

Created and maintained by Nori.
