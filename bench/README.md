# Performance passes

These tools compare two checkouts of `engine/` through one [host page](host/main.js). Results from a machine without a graphics card compare engines. They do not predict frame rates.

```sh
git worktree add ../old <commit> && ln -s "$PWD/node_modules" ../old/node_modules
node bench/perf-bench.mjs --engines ../old,. --labels old,new   # speed and memory, runs alternate
node bench/visual-diff.mjs ../old .                             # pixels, with the clock frozen
node bench/perf-bench.mjs --compare bench/pass-2/v1.json bench/pass-2/pass2.json
```

Run nothing else during a speed test, and check for leftover Chrome processes first. Set `GPU=1` on a computer with a graphics card.

- [probe.js](probe.js) counts work where the engine meets WebGL. It must never hold a map, context or texture. An early version did, and every closed map looked like a 73 MB leak.
- A full circle in 24 frames turns 15° per frame. The slow orbit turns 1.5° and shows what the engine saves between similar frames.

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

Queued for pass 3:

1. **Measure on real devices.** Use an iPhone, a mid-range Android phone and a laptop with a graphics card. Check the `RGB5_A1` mask, the `R8` lit runs and the depth texture on each.
2. **Slope readout precision.** Hazard and slope grids are the largest file in most packs. Coarser values change a displayed number, so this needs a product decision.
3. **GPU textures.** The surface mask takes 25 MB and the sky 17 MB. Try compressed masks and a smaller sky on phones.
4. **Decode grids in a worker.** Loading blocks the page while they decode.
5. **Trail overlay.** Projecting and stroking lines is now most of the script time in a drag.
