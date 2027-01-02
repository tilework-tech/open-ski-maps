# Performance passes

These tools compare two checkouts of `engine/` through one [host page](host/main.js). Results from a machine without a graphics card compare engines. They do not predict frame rates.

```sh
git worktree add ../old <commit> && ln -s "$PWD/node_modules" ../old/node_modules
node bench/perf-bench.mjs --engines ../old,. --labels old,new   # speed and memory, runs alternate
node bench/visual-diff.mjs ../old .                             # pixels, with the clock frozen
node bench/lod-sweep.mjs ../old .                               # changes of detail while zooming
node bench/perf-bench.mjs --compare bench/pass-4/pass2.json bench/pass-4/pass4.json
node bench/duel.mjs ../old,. 8 mobile                           # frame time, engines take turns
node bench/phones.mjs ../old,.                                  # registers and cycles on phones, see below
node bench/close-up.mjs ../old .                                # pictures of the ground from close by
node bench/still.mjs ../old,. 12 mobile                         # time for one such picture, and its shader
node bench/opening.mjs ../old,. 5 killington,snowbird           # what opening costs a phone, without drawing
node bench/views.mjs ../old,. 2 mobile killington,snowbird      # frames in a turn and at rest, in three views
```

Run nothing else during a speed test, and check for leftover Chrome processes first. Set `GPU=1` on a computer with a graphics card.

- [probe.js](probe.js) counts work where the engine meets WebGL. It must never hold a map, context or texture. An early version did, and every closed map looked like a 73 MB leak.
- `cached` in the probe counts the triangles drawn into textures and not on the canvas. It grows when the cached ground is drawn again.
- A full circle in 24 frames turns 15° per frame. The slow orbit turns 1.5° and shows what the engine saves between similar frames.

- Chrome slows the page of a simulated phone, but not its workers. The benchmark holds a worker's answer back as if it were as slow as the page.
- `opening.mjs` leaves out every draw call, or software rendering would hide the script. It slows the page and the workers four times. `WORKERS=1` slows only the page, as the tables before 2 January 2027 did. `--profile` names the slowest functions.
- `views.mjs` waits until no tile of streamed ground is on its way. Its turns are long enough for a slow device to choose how many pixels it draws. At rest, a frame can have nothing new to draw, which makes the median shorter.
- `lod-sweep.mjs` moves the eye 2% closer at a time but keeps drawing through the camera of the step before, so only changes of detail show. It leaves out streamed ground. `SPOT=x,z` sweeps a place in map meters with its streamed ground instead.
- `close-up.mjs` saves pictures to `.bench/close-up` for comparing by eye. `ONLY` picks scenes, `DEVICE` picks `desktop` or `mobile`, and `TIMES` picks times of day. `TIMES=8:30,15:30` takes clock times of the previous day. `TEXTURES=bc7,eac,plain` takes each picture in every format of the ground mask. `SNOW=usual,8,130` takes each with these depths reported in inches, where `usual` means no report. `WEATHER=Clear,Fog,Snow,off` takes each in these kinds of weather, where `off` hides the Weather layer. Falling snow and rain show in the picture. `RUNS=1` shows the trail lines.
- `still.mjs` gives the median time to draw the ground and forest once, in each of a few places. Engines take turns in one browser. It then gives the length of the ground shader and the time to compile it in a fresh browser. `SPOTS` picks places. `SNOW=8` reports that many inches of snow.
- `visual-diff.mjs` uses the texture format of this computer. `TEXTURES=phone` checks the format of phones.
- `visual-diff.mjs` hides two bars of controls. Chrome draws their text in one of two ways, by chance of when the fonts arrive.

## Snow ramps and lift shadows, 2 January 2027

Ramps of graded snow replaced the flat boards between lifts and the ground, and lifts and parks now cast shadows.

| Software rendering, Killington where no other map is named |         Before |      After |
| ---------------------------------------------------------- | -------------: | ---------: |
| Median orbit frame, phone, duel.mjs, 6 rounds              |         237 ms |     241 ms |
| Load to interactive, phone slowed 4×, 5 visits             |        7566 ms |    7589 ms |
| Load to interactive, desktop, 5 visits                     |        3716 ms |    3615 ms |
| Peak geometry at Whistler Blackcomb, 22 s a stop           |       15.14 MB |   15.33 MB |
| Ramps that meet a station, building or lake, all maps      | 1,140 of 4,882 | 0 of 4,666 |

On a phone, the shader of the ramps takes 5.9 cycles (Mali-G57) and has no register fills. The shaders of ground and trees did not change. [phones.mjs](phones.mjs) now lists ramps too. In lod-sweep.mjs, netting and patches of shade fade in over the same distances as the skiers beside them, without a spike. The largest step in the middle of the picture goes from 0.18 to 0.29% on the desktop, and from 0.33 to 0.41% on a phone at Whistler Blackcomb.

The first version looked for ways off the decks while the map loaded, which took 500 ms more on the slowed phone. That now waits for idle time. The shader of the ramps compiles with that of the ground. No real phone was available.

## Light in the shade, beds of rock and fine corduroy, 2 January 2027

Shade now gets light from the sky and from sunlit snow around it. Snow has a sheen toward a low sun, distant rock shows beds, and close corduroy has fine grooves. The table shows the ground shaders, as in [Phone shaders](#phone-shaders-1-january-2027), whose numbers are from before this change.

| Ground shader                     | Before | After |
| --------------------------------- | -----: | ----: |
| Mali-G57 cycles, near             |   22.2 |  22.3 |
| Mali-G57 cycles, streamed         |   23.5 |  23.6 |
| Adreno 630 instructions, near     |   2476 |  2539 |
| Adreno 630 instructions, streamed |   2510 |  2669 |
| Register spills and fills         |      0 |     0 |

Adreno still runs 6 waves at once. The texture unit of the Mali goes from 6.0 to 6.75 cycles, and arithmetic (FMA) stays the limit. What is the same for every pixel moved to uniforms, and the broad patches of the near ground come from a texture.

| Medians, phone layout                |  Before |   After |
| ------------------------------------ | ------: | ------: |
| Until ready, opening.mjs, Killington | 3397 ms | 3328 ms |
| Until ready, opening.mjs, Snowbird   | 2228 ms | 2417 ms |
| Until ready, opening.mjs, Alyeska    | 2828 ms | 2725 ms |
| Orbit frame, duel.mjs                |  317 ms |  317 ms |
| The same, engines in the other order |  451 ms |  381 ms |

- The differences are noise. An earlier run of each had Killington 191 ms slower, Snowbird 41 ms faster and Alyeska 116 ms faster.
- In still.mjs, snow and corduroy take about as long as before. Overviews were noisy: in four of seven runs the version that was opened first took 33 to 56% longer, whichever it was, and the other three differed by at most 5%. A picture full of rock took 9% longer, the median of seven runs from 2% less to 14% more.
- On lod-sweep.mjs, the worst step is 1.46% of the picture on a cliff (1.49% before) and 0.99% on a groomed run (the same before).
- The light in the shade takes the worker 18 to 25 ms here. Its RMS error is 0.023 against a march in 180 directions on test ground. The worker saves time elsewhere and makes the same bytes: it looks at each place around a false spike once, and allocates less.
- GPU textures at Killington under clouds go from 55.5 to 55.7 MB, so the limit in [performance.test.mjs](../test/browser/performance.test.mjs) went from 55.6 to 55.8 MB.
- No real phone was available.

Tried and dropped:

- **Parallax on rock within 120 m.** It took 0.80 Mali cycles and 2 more reads, and still pictures showed no depth.
- **Parallax on corduroy, by calculation.** It took 0.28 cycles and changed nothing visible.
- **A finer grid for the light in the shade.** 401 places a side, 20 m apart, took 71 ms and changed the light by less than 1%.

## Smooth edges, steady glow and half the light buffer, 2 January 2027

The ground now takes 4 bytes of light per pixel instead of 8. The glow has a chain of its own, and one pass puts the picture on the canvas. Once the view rests, the ground is drawn 8 more times from an eye that stands a part of a pixel off, and the average of all nine stays.

`duel.mjs` at Killington, median orbit frame in software rendering. `CARD=1` draws with samples, as a graphics card does.

| Orbit frame                 |  Before |   After |
| --------------------------- | ------: | ------: |
| Phone, midday, 6 rounds     |  287 ms |  292 ms |
| Phone, night, 6 rounds      |  359 ms |  321 ms |
| Phone, night, samples, 4    |  925 ms |  739 ms |
| Phone, midday, samples, 4   |  796 ms |  649 ms |
| Desktop, night, samples, 5  | 1241 ms |  943 ms |
| Desktop, midday, samples, 4 | 1033 ms |  895 ms |
| Opening on a slow phone, 5  | 2815 ms | 2825 ms |

The midday row without samples is no finding, because its rounds overlap. The last three rows with samples come from an earlier commit of the same change.

| GPU memory at night, Killington | Samples before |   After | Textures before |   After |
| ------------------------------- | -------------: | ------: | --------------: | ------: |
| Phone, 390×844 at 3             |        31.6 MB | 21.1 MB |         56.1 MB | 59.7 MB |
| Phone with less than 4 GB       |              0 |       0 |         48.3 MB | 50.2 MB |
| Desktop, 1440×900               |        62.2 MB | 41.5 MB |         56.6 MB | 60.0 MB |

Textures grow by the sum of the nine pictures, which takes 8 bytes per pixel.

What a picture of the ground moves between the GPU and memory. This is arithmetic for a phone that compresses nothing, and not a measurement: the samples of color and depth, their way into one pixel, the glow and the way to the canvas.

| Per picture                      | Before |  After |
| -------------------------------- | -----: | -----: |
| Phone, 1.32 MP, 2 samples, day   |  95 MB |  63 MB |
| The same at night                | 217 MB |  71 MB |
| Desktop, 1.30 MP, 4 samples, day | 156 MB | 104 MB |
| The same at night                | 369 MB | 111 MB |

Most of the night came from one pass. It blended the glow into the target, which loaded every sample again, stored it again and smoothed it a second time. At 60 pictures per second, the phone goes from 13 to 4.3 GB/s.

| Passes over the picture, Mali-G57 | Before | After |
| --------------------------------- | -----: | ----: |
| Cycles per pixel, day             |   0.98 |  1.02 |
| Cycles per pixel, night           |   2.75 |  1.38 |
| Pixels filled for glow            |   1.36 |  0.17 |
| Needles of close trees            |    6.5 |   6.6 |
| Register fills                    |      0 |     0 |

How close a picture comes to one with 48 samples, in decibels:

| Midday       | One frame | At rest |
| ------------ | --------: | ------: |
| Trees, close |      29.1 |    40.6 |
| Woods, close |      29.0 |    42.3 |
| Peak         |      24.7 |    37.0 |
| Ridges       |      33.3 |    44.8 |
| Overview     |      23.1 |    34.7 |

Tried and dropped, in a simulated orbit against 24 samples per frame. Flicker is how much the error changes from frame to frame.

| Trees in a turn            | Decibels | Flicker | Wrong pixels |
| -------------------------- | -------: | ------: | -----------: |
| 4 samples, kept            |     27.7 |      54 |         3.2% |
| No samples                 |     24.3 |      81 |         5.3% |
| FXAA                       |     24.3 |      74 |         7.5% |
| Average over time (TAA)    |     25.1 |      65 |         6.9% |
| The same with the samples  |     25.9 |      58 |         6.3% |
| 60% of the width, as today |     22.5 |      90 |        10.2% |
| The same over time (TAAU)  |     22.6 |      78 |        11.2% |

- **Averages over time in a turn.** They need two more targets of 10 MB and a pass over every pixel with 14 reads, and lose to samples up close. Only the overview gained, 23.3 against 21.8 dB. At 60% of the width they are no sharper than plain scaling. At rest the ground stands still, so an average needs no guess there.
- **FXAA.** It takes detail off rock: ridges went from 30.5 to 28.1 dB.
- **AgX tones.** They wash out the colors of dusk. ACES at exposure 1 leaves no snow white: less light clips nothing less at midday, and shows no more relief in the snow.
- **Sharper edges in the last pass.** Four more reads cost 0.7 cycles per pixel, which is 70% more for that pass, and move the picture away from the one with many samples.
- **`invalidateFramebuffer` after smoothing.** It may save tile memory from being stored. three.js turned it off after broken pictures on some drivers, and nothing here can measure its gain.

Findings:

- The old glow looked at 30% of the pixels. A light of 2 by 2 pixels glowed at one of five places and not at the others. And a single broken pixel (NaN) blanked the whole night picture. One such pixel came from the wooden trim of a building.
- Small floats have steps. Against the old format, 0.8% of the color values at golden hour differ by more than 2 of 255 levels and none by more than 9, all in the shafts of light. The sky shows no bands.
- Per frame of a turn, script leaves 355 kB behind. Almost all of it is from the riders and carriers of lifts, in [passengers.js](../engine/passengers.js) and [lifts.js](../engine/lifts.js).

No real phone or graphics card was available.

## A faster start and fewer pixels in a turn, 2 January 2027

On a simulated phone, the page spent more than half of the opening waiting for its workers. They now make the same bytes in less time. Meanwhile the page builds lifts and buildings, and the GPU compiles the shaders. In a turn, a slow device draws the ground with at least 60% of the width and height, and sharp again 100 ms after it stops. At rest, a copy of the finished picture replaces the trail lines and the tone mapping.

Medians of 5 visits at 390×844 with 3 device pixels. Nothing is drawn, and everything runs four times slower.

| Until ready          | Before #101 |  Before |   After |
| -------------------- | ----------: | ------: | ------: |
| Killington           |     5679 ms | 6081 ms | 3447 ms |
| Snowbird             |     4396 ms | 4322 ms | 2358 ms |
| Whistler Blackcomb   |     6155 ms | 6547 ms | 4237 ms |
| Only the page slowed |             |         |         |
| Killington           |     2342 ms | 2707 ms | 2019 ms |
| Snowbird             |     2155 ms | 2090 ms | 1720 ms |
| Whistler Blackcomb   |     3045 ms | 2916 ms | 2354 ms |

Medians of displayed frames in software rendering, turning / at rest, 2 visits.

| Before → after                   |             Phone |           Desktop |
| -------------------------------- | ----------------: | ----------------: |
| Killington, overview             |  350/100 → 267/50 |  483/117 → 383/83 |
| Killington, lift base            | 467/167 → 317/133 | 517/167 → 383/133 |
| Killington, run close up         |  400/117 → 267/83 | 450/133 → 317/100 |
| Snowbird, overview               |   250/67 → 167/17 |   300/83 → 200/50 |
| Snowbird, lift base              | 350/133 → 233/117 | 400/150 → 283/117 |
| Snowbird, run close up           |  317/100 → 217/83 |  350/100 → 233/83 |
| Whistler Blackcomb, overview     | 483/200 → 417/150 | 633/217 → 500/150 |
| Whistler Blackcomb, lift base    | 450/183 → 383/150 | 467/217 → 383/167 |
| Whistler Blackcomb, run close up |  300/117 → 250/83 | 333/150 → 250/100 |

- The copy of the picture takes 3 bytes per pixel, 4 MB on this phone. It comes with the first moving frames at rest, so maps with reduced motion go without.
- The glow of lit runs was painted by the GPU and read back. That waited for the shaders, for up to three seconds here, so its canvas is in memory now.
- After a turn, a slow device draws the ground once more with all pixels. That picture takes as long as any did before.
- The shaders of the ground and the trees did not change for phones.
- Software rendering spends about 100 ms of a turn on the corners of the ground, whatever the pixels. A phone should gain more from fewer pixels. No real phone was available.

## Skied-out corduroy and crisp snow, 2 January 2027

Corduroy now wears down through the day, close snow has sharper waves and glints, and the forest floor fades softly into the snow.

| Software rendering, phone layout                |  Before |   After |
| ----------------------------------------------- | ------: | ------: |
| still.mjs, overview                             |  245 ms |  245 ms |
| still.mjs, woods                                |  416 ms |  426 ms |
| still.mjs, snow                                 |  347 ms |  348 ms |
| still.mjs, corduroy                             |  322 ms |  324 ms |
| still.mjs, rock at Snowbird                     |  263 ms |  270 ms |
| Orbit frame, duel.mjs, 6 rounds                 |  347 ms |  351 ms |
| Load to interactive, phone slowed 4×, 11 visits | 9480 ms | 9474 ms |
| Page blocked during load                        | 1631 ms | 1540 ms |

The first version of this shader had 180 more SPIR-V steps, and the page was blocked for about 150 ms longer during load. Four kinds of ridges now share one calculation with four numbers at once, and what is the same for a whole picture became uniforms.

All numbers are medians, at Killington where no other mountain is named. [Phone shaders](#phone-shaders-1-january-2027) has the cost of the ground shader. No real phone was available.

## Lift lines on the lifts, 1 January 2027

The status of each lift moved from a 2D canvas over the picture onto its cable in the 3D scene, where the mountain can hide it. Nothing is drawn on that canvas over the 3D map any more.

| Killington in software rendering                |  Before |   After |
| ----------------------------------------------- | ------: | ------: |
| Median orbit frame, phone, duel.mjs, 6 rounds   |  390 ms |  344 ms |
| Median orbit frame, desktop, duel.mjs, 6 rounds |  530 ms |  488 ms |
| At rest with moving lifts, phone, 3 visits      |  100 ms |   84 ms |
| Load to interactive, phone slowed 4×, 3 visits  | 9426 ms | 9393 ms |
| Draw calls at rest, desktop                     |      22 |      24 |

The last three rows come from an earlier commit of the same change. Its lines added 0.07 MB of buffers on the largest map. No real phone was available.

## Marks on the mountain, 1 January 2027

Notes, park pins, exits, hazards, the visitor and the chosen place moved from page elements over the map into the 3D scene. The busy map has 12 notes, the 2 markers of Backcountry and a visitor with a 60 m circle.

| Killington in software rendering                |  Before |   After |
| ----------------------------------------------- | ------: | ------: |
| Median orbit frame, phone, duel.mjs, 5 rounds   |  456 ms |  453 ms |
| The same with the busy map                      |  474 ms |  468 ms |
| Median orbit frame, desktop, busy map, 4 rounds |  625 ms |  646 ms |
| Load to interactive, phone slowed 4×, 5 visits  | 8478 ms | 8410 ms |
| Page blocked during load                        | 1250 ms | 1243 ms |
| GPU textures                                    | 58.2 MB | 58.3 MB |
| GPU buffers                                     | 11.7 MB | 11.7 MB |

Rounds on the desktop spread over 27 to 78 ms, so its difference is no finding. No real phone was available.

Stakes first compiled behind the loading cover, which made a start in Backcountry about 4% slower. They now rise after the first picture.

## Shaders on phones

Run [phones.mjs](phones.mjs) before and after any change to the ground, forest or sky shaders. The report includes the fragment programs of each ground pass and of the sky, and both stages of the tree programs. Mali splits vertex work into position and varying programs. On Adreno the stores and loads columns count private memory instructions. Software rendering does not show when phones run out of registers, and neither does a count of instructions. **Register fills must stay at 0.** When they come back, work out single numbers early and let the wide values go, as `grainGLSL` in [snow.js](../engine/snow.js) does. That changes no pixel. The script exits with 1 when any shader spills or stores, or when a ground shader takes more than 25 Mali cycles.

```sh
# Debian: build-essential meson ninja-build flex bison pkg-config python3-mako libdrm-dev
#         libexpat1-dev zlib1g-dev libelf-dev libgbm-dev libepoxy-dev libarchive-dev liblua5.3-dev libxml2-dev
curl -O https://archive.mesa3d.org/mesa-24.0.9.tar.xz && tar xf mesa-24.0.9.tar.xz && cd mesa-24.0.9
meson setup build -Dgallium-drivers=freedreno,panfrost -Dvulkan-drivers= -Dplatforms= -Dglx=disabled \
  -Degl=enabled -Dgbm=enabled -Dllvm=disabled -Dtools=drm-shim,freedreno -Dbuildtype=release -Dgles1=disabled
ninja -C build && cd .. && git clone --depth 1 https://gitlab.freedesktop.org/mesa/shader-db.git && make -C shader-db run
MESA=$PWD/mesa-24.0.9 SHADER_DB=$PWD/shader-db node bench/phones.mjs
```

## Phone shaders, 1 January 2027

Water has its own pass now, and the noise of the ground is a texture. The table shows the shader of the near ground. The numbers are static statistics from the compilers of Mesa 24.0.9 for Adreno 630 and Mali-G57. No real phone was used.

| Near ground shader | Adreno instructions | Mali cycles | Register fills |
| ------------------ | ------------------: | ----------: | -------------: |
| Before #101        |                1428 |        13.8 |              0 |
| Before #105        |                3518 |         140 |            124 |
| #106               |                4636 |         183 |            165 |
| #111               |                2253 |          34 |             32 |
| #112               |                2231 |         153 |            138 |
| #115               |                2233 |        20.4 |              0 |
| #117               |                2277 |        20.8 |              0 |
| Now                |                2460 |        22.1 |              0 |

The shader of the streamed ground went from 22.0 to 23.3 cycles, and still has no fills and 6 waves at once.

The shader of the sky went from 622 to 576 instructions on Adreno, and from 6.2 to 6.3 cycles on Mali. It still has no fills and 16 waves at once, because the wisps come first, while most registers are free.

Software rendering hid most of this, and it had a cost of its own: tiny instances of water took 130 ms per frame until their pieces were bundled.

Trail lines had the same cost on the snow. The table shows Killington at 390×844 with 3 device pixels, as medians of displayed frames in software rendering. At rest, only lifts and riders move.

| Frame                 | Before #105 |   #106 |   #110 |    Now |
| --------------------- | ----------: | -----: | -----: | -----: |
| Overview, turning     |      717 ms | 833 ms | 567 ms | 467 ms |
| Overview, at rest     |       83 ms |  83 ms | 183 ms | 100 ms |
| Run close up, turning |      433 ms | 483 ms | 467 ms | 400 ms |
| Run close up, at rest |       33 ms |  33 ms | 100 ms |  50 ms |

Still to do: measure on real phones.

## Trail lines on the snow, 1 January 2027

Trails and routes are now painted on the snow in WebGL. Before, they were drawn on a 2D canvas over the picture. Lift lines left that canvas later the same day, in a change of their own.

| Killington in software rendering, medians                   |  Before |   After |
| ----------------------------------------------------------- | ------: | ------: |
| Orbit frame, 390×844 at 3 device pixels, duel.mjs, 5 rounds |  951 ms |  750 ms |
| Orbit frame, 1440×900, duel.mjs, 3 rounds                   | 1155 ms |  941 ms |
| Script per orbit frame, phone slowed 4×, 2 runs             |   22 ms |   14 ms |
| Frame at rest with moving lifts, phone, overview            |  381 ms |  393 ms |
| Frame at rest with moving lifts, phone, 820 m away          |  286 ms |  253 ms |
| First frame drawn, phone slowed 4×, 16 visits               | 2236 ms | 2276 ms |
| Download of the engine, gzipped                             |  375 kB |  385 kB |

The worker needs 20 to 80 ms for the lines of a map, and the page under 8 ms. They arrive about 0.8 s before the page can use them. The shader of the lines is ready in 1 ms, and that of the terrain in about 290 ms. Lines take at most 1.3 MB of buffers and 1.1 MB of textures on the maps measured. No real phone was available.

- Pixel comparisons with older engines now differ on purpose along these lines.
- `watchLines` in [probe.js](probe.js) reads the trail lines alone, because they are now part of the picture of the map. It reads the lift lines alone through `window.liftLines()`, and the models of lifts through `window.liftParts(kind)`.

## Pass 6, 30 December 2026

[Pass 6](pass-6/README.md) compares Killington, Vail and Whistler Blackcomb with the sharper HUD. Mean scripting per frame fell 14.6% on mobile and 10.1% on desktop. First frames arrived about 7% earlier. Frame intervals changed little.

## Sharp phones, 30 December 2026

This change makes the map sharp on phones with 3 device pixels per CSS pixel, and smooths edges. It costs time and memory. All numbers come from software rendering. No real phone or graphics card was available.

| Killington, median orbit frame in duel.mjs         | Before |  After |
| -------------------------------------------------- | -----: | -----: |
| Mobile, 390×844 at 3 device pixels, 4 rounds       | 615 ms | 728 ms |
| Desktop, from the smooth edges of the canvas alone | 848 ms | 914 ms |

| Memory on a large mountain, 412×915 at 3 device pixels | Before |   After |
| ------------------------------------------------------ | -----: | ------: |
| GPU textures, clear day                                |  28 MB |   36 MB |
| GPU textures, snowy night                              |  43 MB |   53 MB |
| GPU samples of the ground                              |      0 |   36 MB |
| Canvas for lines                                       | 1.5 MB | 13.6 MB |
| Canvas for snow                                        | 1.5 MB |    6 MB |

The probe cannot see the canvas's own samples. By calculation they take about 48 MB at 4 samples per pixel. On a 1440×900 desktop the textures did not change, and the ground samples take 62 MB.

Findings:

- With 4 samples on the ground, a software-rendered orbit frame went from 631 to 1091 ms in a duel. Software rendering therefore goes without them. Their cost on a graphics card is not measured.
- Pixel comparisons with older engines now differ on purpose, on dense screens and along edges.
- [probe.js](probe.js) counts samples as `sampleBytes`. `pinMemory` fixes the memory that the browser reports, because the engine draws with less on small devices. `claimCard` hides the software renderer, so that smooth edges can be tested without a graphics card. `SMOOTH=1` does this for all browser tests.

Tried and dropped:

- **A ratio of up to 2.25 for the ground.** It shows no visible gain over 2 and needs 27% more pixels.
- **4 samples on phones.** They need 36 MB more. This computer offers no other number, so how smooth 2 samples look is one more thing to check on a phone.

Next: measure on real phones. The list at the end of pass 4 is still open.

## Pass 5, 29 December 2026

[Pass 5](pass-5/README.md) compares Killington and Vail in Standard and Backcountry on desktop and DPR 3 mobile. GPU buffers fell 7.5–9.7%. Explorer zoom handlers took 42–43% less time. Mountain frame times were mixed. All 20 frozen image pairs matched.

## Pass 4, 28 December 2026

Medians of 3 alternating runs on Killington, in software rendering. [pass-4](pass-4) holds the raw results. The baseline is `main` just before pass 3 landed, so the table shows passes 3 and 4 together. The weather of the day was cloudy, which needs 5 to 9 MB more textures than a clear sky.

|                                 | Desktop before |  After | Mobile before |   After |
| ------------------------------- | -------------: | -----: | ------------: | ------: |
| Load to first frame             |          4.4 s |  4.2 s |         8.1 s |   7.4 s |
| Page blocked during load        |          1.7 s |  1.2 s |         3.5 s |   0.7 s |
| Opening the next map, mean of 4 |          2.8 s |  2.4 s |         4.2 s |   4.0 s |
| Orbit, median frame             |         667 ms | 650 ms |        450 ms |  450 ms |
| Orbit, mean frame               |         575 ms | 573 ms |        399 ms |  401 ms |
| Orbit, script per frame         |         4.0 ms | 3.5 ms |       11.7 ms | 11.5 ms |
| Slow orbit, script per frame    |         2.4 ms | 2.2 ms |        8.0 ms |  7.0 ms |
| GPU buffers                     |          35 MB |  14 MB |         35 MB |   14 MB |
| GPU textures                    |          79 MB |  53 MB |         72 MB |   50 MB |
| JavaScript memory               |          73 MB |  51 MB |         73 MB |   51 MB |

At most 0.0369% of pixels differ by more than 16 of 255 levels in any of 64 captures (mont-tremblant, nightClear, desktop), compared with the same baseline. With the texture format of phones it is at most 0.0440% (saskadena-six, topDown, desktop screen). Pass 4 alone changed next to nothing: pass 3 had 0.0367% and 0.0439%. All 290 mountains opened on four screens without a page error. The sweep found nine hills where people waiting for a tow never moved, which is fixed. Closing maps one after another leaves 8.2 MB, against 7.6 before pass 3, which has less code to keep compiled. Each map adds less than the one before, in both.

What made the difference:

- Lift models had 1.7 to 3.7 corners for each different one. Sharing them through an index, with small normals and colors, took models and buildings from 19 to 6 MB. Ropes went from 2 to 1 MB.
- A ground vertex takes 8 bytes in place of 24. Its height is still exact.
- Projected trail points were arrays of [x, y, hidden]. The browser allocated both numbers of each point again in every frame. In flat typed arrays, the same work costs 12% less script on a simulated phone than in pass 3.

Script per frame on mobile did not grow in pass 3 because of more work. The profile showed the same functions taking longer, most of all the one that writes those arrays. They run beside the software renderer, which uses every processor.

Tried and dropped:

- **Skipping shadow reads on sides that face away from the sun, and 9 reads in place of 17 for the same shadow.** Both give the same pixels. Neither changed the frame time here. Try both again on a real phone.
- **Copying one blurred glow for all lift ends.** Skia already blurs circles fast.
- **A faster visibility test.** Other tile sizes and cached divisions changed nothing. A test takes 0.26 microseconds, mostly waiting for memory.

Findings:

- A machine's speed drifts by 10% or more between two runs. [duel.mjs](duel.mjs) opens all engines in one browser and lets them take turns, which settles differences of 2 to 3%.
- Without trail and lift lines, an orbit frame on the simulated phone takes 365 ms instead of 607 in one duel. Without trees it takes 410 ms. `LAYERS` in duel.mjs repeats this.

Still to do:

1. **Trail and lift lines in WebGL.** Done on 1 January 2027, for trails and routes first and then for lifts. In this pass, all lines together took about 40% of an orbit frame.
2. **Measure on real devices.** Use an iPhone, a mid-range Android phone and a laptop with a graphics card. Check BC7, EAC, the 16-bit shadow depth, the depth-only framebuffer and both shadow ideas above on each.
3. **Slope readout precision.** Still a product decision.

## Pass 3, 27 December 2026

Medians of 3 runs on Killington, in software rendering. [pass-3](pass-3) holds the raw results. The baseline of pass 2 is the engine before lit runs followed the day and the forest stopped thinning in a turn. One more run on top of both changes agreed on loading, memory and the desktop. On mobile the gap in an orbit was wider there: 367 to 417 ms, and 12.4 to 18.1 ms of script. Pass 2 and 3 alternated. v1 alternated with pass 2 in a session before, on the same day.

|                                 | Desktop v1 | Pass 2 | Pass 3 | Mobile v1 |  Pass 2 |  Pass 3 |
| ------------------------------- | ---------: | -----: | -----: | --------: | ------: | ------: |
| Load to first frame             |      6.8 s |  4.8 s |  4.3 s |    11.2 s |   8.6 s |   8.1 s |
| Page blocked during load        |      2.1 s |  2.0 s |  1.3 s |     5.0 s |   4.3 s |   0.8 s |
| Longest block during load       |      1.7 s |  1.7 s |  1.0 s |     3.6 s |   3.2 s |   0.4 s |
| Opening the next map, mean of 5 |      6.5 s |  2.9 s |  2.4 s |     8.1 s |   4.7 s |   4.3 s |
| GPU textures after load         |     123 MB |  79 MB |  48 MB |    116 MB |   72 MB |   41 MB |
| Orbit, median frame             |    1517 ms | 550 ms | 550 ms |   1000 ms |  367 ms |  383 ms |
| Orbit, 95th percentile          |    1600 ms | 583 ms | 600 ms |   1080 ms |  417 ms |  447 ms |
| Orbit, script per frame         |    10.8 ms | 4.0 ms | 4.2 ms |   34.7 ms | 11.2 ms | 14.7 ms |
| Slow orbit, script per frame    |     7.9 ms | 2.7 ms | 2.9 ms |   25.0 ms |  8.2 ms |  9.6 ms |
| Draw calls in an orbit          |         85 |     94 |     92 |        67 |      76 |      74 |
| GPU buffers                     |      43 MB |  35 MB |  35 MB |     43 MB |   35 MB |   35 MB |
| JavaScript memory               |      83 MB |  73 MB |  72 MB |     83 MB |   73 MB |   72 MB |

GPU textures by sky, desktop / mobile. Pass 2 needs 79 to 82 / 72 to 74 MB in all of them.

|  Clear day | Cloudy day | Snowy alpenglow | Clear night | Snowy night |
| ---------: | ---------: | --------------: | ----------: | ----------: |
| 48 / 41 MB | 53 / 50 MB |      56 / 51 MB |  55 / 47 MB |  60 / 56 MB |

At most 0.0367% of pixels differ by more than 16 of 255 levels in any of 64 captures (mont-tremblant, nightClear, desktop). With the texture format of phones it is at most 0.0439% (saskadena-six, topDown, desktop screen). The baseline of both is `main` before pass 3, with 290 mountains. All 209 maps that the site had before opened and closed without an error on both screens, and left 8 MB of compiled code.

Script per frame on mobile went up although both engines do the same work: 92,000 visibility tests in 24 frames, and the same number of steps. With drawing turned off, pass 2 needed 14.5 and 17.0 ms in two runs, and pass 3 needed 13.8 and 15.3 ms. The software renderer shares the processor with the page, and the ground now reads two textures. Measure this again on a real GPU.

What made the difference:

- Two workers do the heavy work. One paints and compresses the ground mask. The other decodes and shapes the terrain and plants the forest. The page starts the GPU and builds the controls in the meantime, which it used to do afterwards. One worker for everything took 1.5 s here, and two take 0.8 s.
- three.js starts with questions that wait for the GPU. The page now waits for a fence first, which does not hold it up.
- Grids without a prediction decode through a table.
- The ground mask is BC7 or EAC at full size and uncompressed from half size down. The first try compressed every size, and the averages in the small ones lost too much: 0.11% of pixels in the worst view.
- Halves must round to even when the script averages the mask, like the GPU does. Rounding them down alone changed 0.02% of the pixels.
- The sky shader draws the gradient, glow and sun. Clouds and stars have small textures of their own.
- The 4 MB color target beside the shadow depth is gone.
- The size observer used to draw the first frame a second time.

Tried and dropped:

- **ETC2 color with alpha for phones.** Its colors have four levels per half block, which is too coarse for streams: 0.1153% of pixels in the worst view. Two EAC channels have eight levels each at the same size.
- **Roads and water in one block.** Both formats lost one of them where a road crosses a stream, up to 0.12% of pixels at night on a small mountain.
- **Batching trail strokes.** Runs of one grade in a single stroke did not change the frame time. The overlay takes about 200 of 550 ms in a software-rendered orbit, and that cost follows the painted area.
- **`willReadFrequently` on the trail canvas.** Frames got 35% faster without a graphics card, but the page needs 12 ms more per frame. It would slow down computers that have one.
- **Leaving out points on straight lines.** Only 17% of them can go without a visible change.
- **Skipping forest blocks behind ridges.** 12 of 65 blocks in the opening view of Killington and 31 of 105 at Stowe are hidden. Close-ups got 3 to 15% faster, but testing the blocks took 0.6 to 1.2 ms of script per frame, and the opening view gained nothing.
- **Tree positions as 16-bit integers.** Moving trees by 1.5 cm changed 0.2% of the pixels.
- **Fewer ground tiles.** Three draw calls less made no difference. The distant ground went from four tiles to two, which costs nothing.
- **Trees before ground, ground triangles in narrow bands, and branches around fog that is off.** No measurable change here. Bands may still help a real GPU.

## Pass 2, 27 December 2026

Baseline: Engine v1 with 41 mountains. Medians of 3 runs on Killington, in software rendering. [pass-2](pass-2) holds the raw results.

|                                      | Desktop v1 | Desktop pass 2 | Mobile v1 | Mobile pass 2 |
| ------------------------------------ | ---------: | -------------: | --------: | ------------: |
| Load to first frame                  |      8.7 s |          4.6 s |    11.9 s |         8.3 s |
| Orbit, median frame                  |    1933 ms |         683 ms |   1467 ms |        517 ms |
| Orbit, 95th percentile               |    2187 ms |         760 ms |   1700 ms |        617 ms |
| Orbit, script per frame              |     8.9 ms |         3.9 ms |   27.7 ms |       11.8 ms |
| Slow orbit, script per frame         |     6.6 ms |         2.6 ms |   20.7 ms |        8.5 ms |
| Shaders compiled by a weather change |         18 |              0 |        18 |             0 |
| GPU textures                         |     123 MB |          79 MB |    116 MB |         72 MB |
| GPU buffers                          |      43 MB |          35 MB |     43 MB |         35 MB |
| 2D canvases in main memory           |      51 MB |         0.0 MB |     51 MB |        0.0 MB |
| JavaScript memory                    |      83 MB |          73 MB |     83 MB |         73 MB |
| Draw calls in an orbit               |         85 |             94 |        67 |            76 |

At most 0.0306% of pixels differ by more than 16 of 255 levels in any of 54 captures (mont-tremblant, topDown, desktop). An engine compared with itself differs by 0%. The numbers are for pass 2 alone. Since then the forest thins by the distance to the focus, so trees far from it differ from v1 on purpose. The first sky of a map opened in daylight is excluded, because v1 painted it for the night.

Findings:

- The shader's `cos` and `sin` are approximate. Turning trees with them moved enough pixels to fail the 0.05% limit, so the script computes the angles.
- A 16-bit shadow depth in place of 24-bit changed a further 0.004% of pixels in the worst scene.
- v1 did not leak. The memory left after closing levels off at 7.0 MB after 14 visits ([raw results](pass-2/visits-v1.json)), and at 7.9 MB in pass 2 ([raw results](pass-2/visits-pass2.json)), which has more code to keep compiled. Both come from one run with `--stages switch` and 14 mountains in `--switch`.
- From Pass 1: drawing four neighboring forest blocks at once cut draw calls by 47%, but orbiting got 6 to 8% slower.

Since pass 2, bloom also runs while the map moves, so that night lights do not flicker. In software rendering a night drag on Bolton Valley went from 417 to 433 ms per frame on desktop, and stayed near 270 ms on the phone profile (2 runs each). Clear and overcast days have no bloom.
