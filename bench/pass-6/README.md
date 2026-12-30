# Pass 6 · First frame and terrain visibility

Against `d5e14eb` (including the high-DPI HUD), mean script time per frame fell **14.6% on mobile** and **10.1% on desktop**. The first completed frame arrived **699 ms sooner on mobile** and **272 ms sooner on desktop** on average. The mean of the median frame intervals barely moved. SwiftShader rasterizes on the CPU, so these results do not establish a hardware frame rate gain.

## Alternating Chrome runs

[48 visits in order](runs.json). The table shows before → after, or one value when equal at the precision shown. Each side averages two visits. First frame, mean animation callback time and median frame interval are in milliseconds. Triangles are millions per frame. GPU buffers and textures are decimal MB at the opening light, before the clear midday orbit.

| Device  | Resort             | Mode        |  First frame |        Script |    Interval |     Triangles |       Buffers |      Textures |
| ------- | ------------------ | ----------- | -----------: | ------------: | ----------: | ------------: | ------------: | ------------: |
| Desktop | Killington         | Standard    |  3199 → 2771 |   5.69 → 4.82 |   783 → 758 | 1.703 → 1.526 | 12.27 → 11.17 |         53.05 |
| Desktop | Killington         | Backcountry |  3340 → 2966 |   8.15 → 7.03 |   958 → 917 | 1.703 → 1.526 | 12.27 → 11.17 |         56.90 |
| Desktop | Vail               | Standard    |  3623 → 3350 |   7.42 → 6.74 |   875 → 908 |         1.354 | 12.84 → 12.73 |         47.30 |
| Desktop | Vail               | Backcountry |  3792 → 3415 |   9.36 → 8.25 | 1000 → 1017 |         1.354 | 12.78 → 12.81 |         50.53 |
| Desktop | Whistler Blackcomb | Standard    |  4025 → 3862 | 17.54 → 15.85 | 1500 → 1508 |         1.433 | 12.58 → 12.61 | 50.41 → 49.59 |
| Desktop | Whistler Blackcomb | Backcountry |  4250 → 4230 | 21.12 → 19.63 | 1667 → 1625 |         1.433 | 12.57 → 12.67 | 53.64 → 52.82 |
| Mobile  | Killington         | Standard    |  8660 → 7751 | 18.68 → 16.83 |   608 → 583 | 1.262 → 1.044 | 12.21 → 11.03 |         56.58 |
| Mobile  | Killington         | Backcountry |  8840 → 7776 | 24.66 → 22.21 |   725 → 692 | 1.262 → 1.044 | 12.21 → 11.03 |         60.42 |
| Mobile  | Vail               | Standard    |  9864 → 9224 | 26.43 → 22.61 |   758 → 742 |         1.049 | 13.83 → 13.69 |         50.82 |
| Mobile  | Vail               | Backcountry |  9998 → 9558 | 30.18 → 26.24 |   800 → 792 |         1.049 | 13.83 → 13.20 |         54.05 |
| Mobile  | Whistler Blackcomb | Standard    |  9954 → 9369 | 70.47 → 58.04 | 1475 → 1525 |         1.418 | 14.03 → 13.35 | 53.98 → 53.15 |
| Mobile  | Whistler Blackcomb | Backcountry | 10024 → 9463 | 83.30 → 70.74 | 1625 → 1658 |         1.418 | 13.35 → 13.90 | 57.21 → 56.38 |

The first round ran Pass 6 first and the second ran it last. A separate 24-visit run before the sharper HUD, against Pass 5 (`f63c674`), gave 16.4% less scripting on mobile and 11.1% less on desktop. First frames improved 7.4% and 3.7% respectively. Those visits are excluded from the table.

- **Visibility.** On a profiled 14-step mobile Whistler Backcountry turn the terrain march and tile skips took 2,154 samples, against 211 in line projection and 84 in tracing. Each of two uphill grades now has a skyline in each quadrant. Skipping peaks behind the starting point lets more rays stop early. A separate 24-heading replay agreed with Pass 5 on all 971,688 trail, off-map and navigation point tests.
- **Startup.** The last pack file arrived at 2.8–3.8 s in mobile profiles. The baseline mask worker then held up planting until it finished compressing the ground. A striped read now transfers density first, so planting overlaps compression. Grouping skips trees already inside the growing sphere. EAC tables wait until a block needs them. The host transferred 244 extra compressed bytes per visit.
- **Geometry.** Smaller near tiles cut Killington triangles by 17% on mobile and 10% on desktop, saving over 1 MB of buffers. Vail and Whistler already used smaller tiles. Across all six cases per device, draw calls rose 3–4% and uploads per turn rose 5–7%. Buffer counts can vary as idle model uploads finish.
- **Textures.** The bright image shares a target with the first vertical blur. This saves memory only after bloom runs, including at Whistler’s opening light. Daylight allocations stayed flat. Terrain sampling, tree placement, line resolution and antialiasing settings are unchanged.

Unthrottled baseline worker samples in ms. Mask and terrain run concurrently, followed by planting and grouping.

| Resort             | Mask | Terrain | Plant | Group |
| ------------------ | ---: | ------: | ----: | ----: |
| Killington         |  507 |     303 |    79 |   215 |
| Vail               |  640 |     286 |    45 |    73 |
| Whistler Blackcomb |  570 |     261 |    50 |    90 |

## Visual and lifetime checks

**[0 of 81,651,240 RGB pixels changed](pixels.json)** across 36 pairs against `87f1b75`, after the glade and stats changes. Frozen, reduced-motion captures cover Standard, Backcountry, clear night, steepness and lift close-ups at 1440 × 900 and 1170 × 2532. Six additional mobile pairs check Standard and Backcountry with EAC. The existing harness hides the day switch and key to avoid differences from font timing.

Each device opened all three resorts in Standard and then in Backcountry in the same tab. All 12 Pass 6 closes lost their WebGL context and left zero renderer textures, geometries and WebGL buffers. No console or page errors. Switching from clear midday to evening added 2.98 → 2.17 MB of bloom textures on desktop and 3.03 → 2.20 MB on mobile.

## Reproduce

Use Chrome with ANGLE SwiftShader and installed repository dependencies. These runs used Chrome 159 on Linux. To reproduce the timing builds after the glade changes, extract the engine from the high-DPI baseline and apply only the Pass 6 JavaScript changes. Run from the Pass 6 checkout.

```sh
mkdir -p .bench/before .bench/after
for dir in before after; do
  git archive d5e14eb engine assets | tar -x -C .bench/$dir
done
git diff 564cc83 4e21a5e -- 'engine/*.js' > .bench/pass-6.patch
git apply --directory=.bench/after .bench/pass-6.patch
for order in after,before before,after; do
  for device in mobile desktop; do
    for slug in killington whistler-blackcomb vail; do
      for mode in standard backcountry; do
        flag=""
        if [ "$mode" = backcountry ]; then flag=--backcountry; fi
        tag=$device-$slug-$mode-${order%,*}first
        node bench/perf-bench.mjs --engines ".bench/${order%,*},.bench/${order#*,}" \
          --labels "$tag-${order%,*},$tag-${order#*,}" --runs 1 --devices "$device" \
          --mountain "$slug" --stages orbit $flag
      done
    done
  done
done
```

The host serves identical packs over loopback without live feeds. Desktop uses 1440 × 900 at DPR 1. Mobile uses touch, 390 × 844 at DPR 3, 4× CPU, simulated worker delay, 9 Mbps down and 85 ms latency. Both pin reported memory to 8 GB. The software renderer skips terrain multisampling. First frame waits for WebGL readback. Memory follows 4 s desktop or 8 s mobile. Four warm-up moves precede 24 moves of 15° each, including a callback at drag start. Add `--profile` for a separate unminified trace.

```sh
for dir in reference glades; do
  mkdir -p .bench/$dir
  git archive 87f1b75 engine assets | tar -x -C .bench/$dir
done
git apply --directory=.bench/glades .bench/pass-6.patch
export DPR=3 MOUNTAINS=killington,vail,whistler-blackcomb LIMIT=0
ONLY=midday,backcountry,nightClear,steepness,liftBase node bench/visual-diff.mjs .bench/reference .bench/glades
DEVICE=mobile TEXTURES=phone ONLY=midday,backcountry node bench/visual-diff.mjs .bench/reference .bench/glades
node bench/pass-6/switch.mjs .bench/reference
node bench/pass-6/switch.mjs .bench/glades
```
