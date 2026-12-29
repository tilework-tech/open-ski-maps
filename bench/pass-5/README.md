# Pass 5 · Killington and Vail

Baseline `08f306b` and the Pass 5 engine opened the same packs. [Runs](runs.json) lists individual visits in order. [Pixel counts](pixels.json) and [explorer runs](explorer.json) come from separate sessions.

The consistent savings were in geometry and heap. Buffers fell 7.5–9.7%, heap plus backing stores fell 2.9–3.5 MB and each turn drew 6–10% fewer triangles. Texture allocation stayed flat and compressed transfer rose by 270 bytes. Load and orbit timings moved in both directions. The biggest script increase was 1.32 ms per frame in mobile Killington Standard. This pass does not establish a general frame rate improvement.

## Mountain maps

Each cell shows the baseline → Pass 5. Times are in milliseconds. Each side averages two visits, with the order reversed for the second pair. Frame time is the median interval within each visit. Script is mean time inside animation callbacks. Triangles are millions per frame.

| Device  | Resort     | Mode        | First frame |     Frame |        Script |     Triangles |
| ------- | ---------- | ----------- | ----------: | --------: | ------------: | ------------: |
| Desktop | Killington | Standard    | 3760 → 3746 | 575 → 542 |   4.32 → 4.24 | 1.804 → 1.703 |
| Desktop | Killington | Backcountry | 4084 → 4024 | 692 → 700 |   5.84 → 5.81 | 1.804 → 1.703 |
| Desktop | Vail       | Standard    | 4023 → 3937 | 625 → 633 |   5.91 → 5.67 | 1.452 → 1.354 |
| Desktop | Vail       | Backcountry | 4280 → 4328 | 700 → 692 |   7.38 → 7.12 | 1.452 → 1.354 |
| Mobile  | Killington | Standard    | 7676 → 7724 | 375 → 367 | 13.49 → 14.81 | 1.377 → 1.262 |
| Mobile  | Killington | Backcountry | 8004 → 7900 | 458 → 450 | 18.37 → 18.82 | 1.377 → 1.262 |
| Mobile  | Vail       | Standard    | 8488 → 8408 | 483 → 450 | 20.69 → 19.78 | 1.161 → 1.049 |
| Mobile  | Vail       | Backcountry | 8757 → 8651 | 508 → 508 | 23.47 → 23.59 | 1.161 → 1.049 |

Memory is in decimal MB. Buffers and textures are allocations observed at WebGL calls, including renderbuffers with textures. They exclude driver overhead and the browser's own framebuffer. Heap includes backing stores after three collections. Transfer counts encoded response bodies, including the host document, excluding headers.

| Device  | Resort     | Mode        |       Buffers |      Textures |          Heap |      Transfer (B) |
| ------- | ---------- | ----------- | ------------: | ------------: | ------------: | ----------------: |
| Desktop | Killington | Standard    | 13.54 → 12.27 | 53.05 → 53.05 | 52.64 → 49.13 | 2434248 → 2434518 |
| Desktop | Killington | Backcountry | 13.54 → 12.27 | 56.90 → 56.90 | 53.77 → 50.26 | 2434248 → 2434518 |
| Desktop | Vail       | Standard    | 15.23 → 14.09 | 47.30 → 47.30 | 49.79 → 46.89 | 2790317 → 2790587 |
| Desktop | Vail       | Backcountry | 15.23 → 14.09 | 50.53 → 50.53 | 50.85 → 47.93 | 2790317 → 2790587 |
| Mobile  | Killington | Standard    | 13.52 → 12.21 | 49.67 → 49.67 | 52.71 → 49.21 | 2434248 → 2434518 |
| Mobile  | Killington | Backcountry | 13.52 → 12.21 | 53.51 → 53.51 | 53.80 → 50.35 | 2434248 → 2434518 |
| Mobile  | Vail       | Standard    | 15.01 → 13.83 | 43.91 → 43.91 | 49.90 → 47.00 | 2790317 → 2790587 |
| Mobile  | Vail       | Backcountry | 15.01 → 13.83 | 47.14 → 47.14 | 50.92 → 48.02 | 2790317 → 2790587 |

### What took time

A separate unminified Chrome profile on the phone viewport used a 12-step turn without throttling. Median intervals over the last nine animation records were 333 ms on Killington and 467 ms on Vail in Standard. Turning off both trails and lifts gave 200 and 217 ms. This includes lift models, projection and painting, so the difference cannot all be attributed to Canvas. Backcountry gave 400 and 533 ms. Terrain visibility tests dominated the named JavaScript samples during motion. Lift updates were a smaller share and carving skiers only need close views. The trace already rests after its final visibility check. It uses CSS pixels, while WebGL caps its backing scale at 1.5 and its area at 2.15 million pixels. Both limits, stroke order, antialiasing and tree density are unchanged.

- **Visibility.** For steeply rising sight lines, each terrain tile now has a conservative height above which the rest of the ray is clear. The bound discounts other peaks by the minimum climb to reach them. Shallower rays keep the existing tile skips. The tests compare visibility with a full terrain march. A separate Node replay of trail, off-map and navigation vertices from 24 headings at four camera heights matched all 1,554,528 decisions. With the phone eye raised another 2,400 m, median time per heading over five turns fell from 2.39 to 1.07 ms at Killington and 2.33 to 1.12 ms at Vail. Low views (half the opening eye offset, then 400 m lower) cost 3.10 → 3.40 and 3.08 → 3.40 ms respectively. Most such rays cannot use the new shortcut.
- **Geometry.** Square distant tiles share smaller index buffers and let the renderer skip more of the valley. They add some draw calls and can upload newly visible tiles during the first turn. All clusters in a forest block share its center and tree count.
- **Textures.** Backcountry already waits to upload its zone map. Rock color samples the hazard texture even with steepness off. We free its CPU pixels after upload and rebuild them from the existing flags on context recovery.
- **Startup.** In the profile the last pack responses arrived at 122 ms on Killington and 148 ms on Vail over loopback. Worker replies took up to 554 and 520 ms from dispatch. Each compressed grid now travels to just its consumer, saving 1,873,338 and 2,153,570 bytes of copies per open. This does not reduce network traffic. Keeping the original grids available preserves fallback when a worker fails.

## Explorer

The explorer used two production builds with the same 308 mountains and tiles, differing only in the clustering function. Before computing the distance to a neighbor, it now rejects any pair already farther apart on one axis than the best known distance. Strict comparisons keep ties in the same order.

Medians across three visits per side, in A/B, B/A, A/B order. Each visit zoomed in for 24 wheel events and out for 24 more. Pin positions and labels agreed at every step. First pins measures the first animation callback with pins in the DOM. Zoom script measures synchronous wheel handling including drawing commands. The frame intervals include software rasterization and the comparison harness. The phone used 4× CPU throttling. Both used loopback without network throttling.

| Device  | First pins (ms) | Mean zoom script (ms) | Median interval (ms) |
| ------- | --------------: | --------------------: | -------------------: |
| Desktop |   139.3 → 104.8 |           4.51 → 2.61 |            850 → 850 |
| Mobile  |   292.9 → 250.2 |         19.20 → 10.99 |        916.7 → 916.6 |

## Visual comparison

**0 of 45,917,280 pixels changed** across 20 pairs. The native texture runs covered clear midday Standard, clear midday Backcountry, steepness and a lift close-up on each resort and screen. Four additional mobile pairs covered midday in both modes with EAC textures. Each pair compares RGB channels at device resolution with the clock frozen and motion reduced. As in earlier passes, the day switch and legend were hidden to avoid font timing differences. The desktop images measured 1440 × 900 and mobile images 1170 × 2532.

## Method

Chrome 159 on Linux with ANGLE SwiftShader. These timings compare local builds on a software renderer. They cannot predict hardware frame rates. Desktop used 1440 × 900 at DPR 1. The phone used touch, 390 × 844 at DPR 3, 4× CPU throttling, simulated worker delay and a 9 Mbps downlink with 85 ms latency. A readback waited for the first completed WebGL frame. Memory was sampled after 4 s desktop or 8 s mobile. Each orbit used clear midday conditions, four warm-up moves and 24 measured moves of 15° each. The probe includes the animation callback at the start of the drag. Backcountry was enabled at mount for its entire visit. The benchmark host loads packs without live feeds.

The engine measurements preceded the separate group sharing change. Use two checkouts with dependencies installed. Repeat the speed command with the engine and label orders reversed, for each device and resort, with and without `--backcountry`. Run the explorer comparison against production builds with identical catalogs. Run visual checks without throttling.

```sh
node bench/perf-bench.mjs --engines ../base,. --labels before,after --runs 1 --devices mobile --mountain vail --stages orbit --backcountry
DPR=3 MOUNTAINS=killington,vail ONLY=midday,backcountry,steepness,liftBase node bench/visual-diff.mjs ../base .
DPR=3 TEXTURES=phone DEVICE=mobile MOUNTAINS=killington,vail ONLY=midday,backcountry node bench/visual-diff.mjs ../base .
node bench/explorer.mjs ../base/dist dist
```
