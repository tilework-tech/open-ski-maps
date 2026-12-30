# Noridoc: pipeline

Path: @/pipeline

### Overview

- One command, [build-mountain.mjs](build-mountain.mjs), turns `mountains/<slug>/config.json` and optional `notes.json` into a validated `mountains/<slug>/pack/`.
- It exists so that adding a mountain is a data task. Anything a person must decide goes in the config, and anything the builder could not settle goes in its review list.
- [README.md](../README.md) covers commands, [CONTRIBUTING.md](../CONTRIBUTING.md) has config examples, and [DATA.md](../mountains/DATA.md) covers data sources. [config.schema.json](config.schema.json) describes every config field.

### How it fits into the larger codebase

```
config.json --> locate --> OSM map, streams, catalogs --> terrain.py --> layers, views
                (OSM)      (.cache/<slug>/*.json)         (raster/)          |
                                      engine <-- pack/ <-- validatePack <----+
                                                  |
                              mountains/index.json (explorer)
```

- The pipeline imports the format constants and grid codec from [engine/pack.js](../engine/pack.js) and the weather code from [engine/conditions.js](../engine/conditions.js), so the builder and the [renderer](../engine/docs.md) cannot disagree about either.
- [lib/validate.mjs](lib/validate.mjs) checks packs against [pack.schema.json](../pack.schema.json), then checks cross-references and grids. The builder, [check-packs.mjs](check-packs.mjs), the [importer](../tools/import-pack.mjs) and the tests share it.
- **A build puts its mountain on the site.** After saving, [lib/catalog.mjs](lib/catalog.mjs) marks the mountain live in [mountains/index.json](../mountains/index.json) and refreshes its trail, lift, glade, backcountry and night skiing facts from the pack. `glades` is also true when the map offers backcountry, because the explorer has one filter for both. A mountain that is not listed is added, if its state is in [regions.json](../mountains/regions.json), which holds all of the United States and Canada. A resort on a state line, such as `New York / Massachusetts`, belongs to the first state named. [Add a region](../web/docs.md#add-a-region) covers other countries. The counts leave out areas and retired lifts.
- [tools/packs.mjs](../tools/packs.mjs) delivers the packs to the [website](../web/docs.md).
- **Live status is separate from builds.** `npm run live:ops` runs [live/ops/](live/ops/run.mjs), which reads resort reports, matches their names to pack features and writes status files. It never changes a pack, and the builder writes no status into one. The [live status function](../infra/live-ops-lambda/handler.mjs) uses the same modules to answer `/api/ops/<slug>`, and its bundle holds the names and IDs of the lifts and trails, so it needs a new deploy when those change. Both contact only the providers that are wired in [providers.json](live/ops/providers.json) and have not [opted out](live/ops/opt-out.mjs). [Live lift and trail status](../docs/live-feeds.md) covers the rules, sources and answers.
- **[top-250-na.json](top-250-na.json) is the build list.** [rank-resorts.mjs](../tools/rank-resorts.mjs) writes it from the ski areas of OpenSkiMap. Run it after you add a mountain.

### Core Implementation

- **Two OpenStreetMap passes:** `locate` makes a light query around the config center, finds the resort's lifts and runs, and derives the final center and radius. A second, full query then covers exactly that square. `lockCenter` and `radius_m` override the derived values.
- **Resort membership:** `membership` in [lib/osm.mjs](lib/osm.mjs) applies the first rule that fits:

  | Rule                                                                                     | Then grows to                                                       |
  | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
  | The config `bbox`                                                                        | Nothing                                                             |
  | The winter sports area that matches the name or contains the center, with the most lifts | Runs and lifts that touch it, except those inside a neighbor's area |
  | The lift nearest the center                                                              | Everything connected to it, with a looser touch distance            |

- **Layers:** [lib/layers.mjs](lib/layers.mjs) is pure, with no network or files. The build calls it twice, because the steepness view needs the final runs to choose its spot. [lib/view.mjs](lib/view.mjs) generates cameras, area buttons and headline numbers.
- **Lift climb:** `rise_m` runs from the lower station to the highest mapped point. The valley under a gondola such as Peak 2 Peak does not count.
- **Details from people:** `lifts` and `trails` in the config accept any field of the pack format. The builder reads T-bars, J-bars and rope tows from OpenStreetMap, but `openAir`, `aliases`, `width_m` and `outOfService` come only from the config. `outOfService` gives the reviewed reason why a run or lift is closed until further notice.
- **Lodge crowds.** [The builder](lib/layers.mjs) leaves `busyness` unset unless the lodge configuration supplies it. Older packs can still contain a default hourly profile.
- **Stale lift tags.** For a confirmed active lift, setting `lifts.<id>.retired` to `false` makes [isLift](lib/osm.mjs) ignore `abandoned` on that way in both OpenStreetMap passes. The builder still excludes disused, demolished, proposed and under-construction lifts.
- **Trail grooming.** [lib/layers.mjs](lib/layers.mjs) preserves the optional OpenStreetMap `piste:grooming` value as `grooming` on downhill lines. Only `classic` qualifies for the static fallback. Untagged lines carry `unknown` to prevent stale legacy matches, and the builder keeps adjacent sections separate when their tags differ. [Pack validation](lib/validate.mjs) rejects `classic` on a glade or area.
- **Terrain parks.** [OSM ingestion](lib/osm.mjs) accepts `piste:type=snow_park` ways and dedicated halfpipes in both passes. The [layer builder](lib/layers.mjs) sets `park: true` on park trails and adds `halfpipe: true` when a tag or dedicated piste name identifies a pipe. A combined park-and-pipe run gives no pipe alignment. If OSM only identifies a downhill trail, check the resort guide, record the source in the mountain's `sources.md` and set `trails.<way ID>.park` in its config. Keep geometry in the ODbL layer.
- **Park refresh.** Run `node pipeline/build-parks.mjs <slug>` to add parks to an existing pack using its terrain and projection. A saved Overpass JSON response from `resortQuery` can be passed as a second argument. The command checks existing park names and vertices, validates the pack, and refreshes trail counts. Review changed geometry or lost park designations with a full build. The command preserves navigation and weather files.
- **Mapped areas.** An `area: true` trail keeps its closed outline. A matching named line takes precedence when it carries the same park classification. Unnamed park outlines are retained. Areas crossing the terrain boundary and park multipolygons with holes are skipped.
- **Elevation order.** [lib/elevation.mjs](lib/elevation.mjs) finds the surveys. [build-mountain.mjs](build-mountain.mjs) also downloads any USGS National Elevation Dataset (NED) archives listed in `usgsNed`. [raster/terrain.py](raster/terrain.py) uses each source only to fill gaps left by earlier ones.

  | Country   | Sources in order                                                                                                                                                                                   |
  | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | US        | USGS 1 m lidar by `Best` rank, newest first on ties. Optional 1/9 arc-second NED archives in config order. USGS 10 m tiles. Terrain Tiles                                                          |
  | Canada    | NRCan HRDEM 1 m lidar, newest first. The province's own 1 m sheets in Québec, and in British Columbia (LidarBC, newest first). NRCan MRDEM-30, a 30 m ground model of all of Canada. Terrain Tiles |
  | Elsewhere | Terrain Tiles                                                                                                                                                                                      |

- **Horizon:** the coarse grid around the map comes from Terrain Tiles. For a Canadian map, MRDEM-30 fills it first, so that the horizon meets the edge of the map without a step.
- **Lidar left out:** `skipLidar` in the config names surveys that a person found to hold false ground. The next survey fills the gap. A name that is not a survey here is reported.
- **Lodges that OpenStreetMap lacks:** a `lodges` key such as `lodge-ornl-50871162` takes that outline from USA Structures through [lib/structures.mjs](lib/structures.mjs) and adds its credit.
- **Credits:** [lib/credits.mjs](lib/credits.mjs) holds the wording that each license asks for. A lidar survey is credited only if it measured part of the map. US maps always credit USGS, which also supplies their streams, but mention lidar only if it was used. Canadian maps always credit MRDEM-30, which draws their horizon. The weather credit names the national service of the mountain's country.
- **Buildings:** houses more than 1 km from every run and lift are left out. A town such as Whistler has thousands, and the viewer keeps each one in graphics memory.
- **Two grids:** slope and cliffs are measured on a 2 m grid in UTM, where distances are true meters. Results are then resampled to the 10 m display grid. Slope is averaged, but a cliff flag survives if any fine cell under it is a cliff. Rollovers are measured on the display grid.
- **Who gets backcountry:** `eligibility` in [lib/backcountry.mjs](lib/backcountry.mjs) decides from terrain and mapped ski routes, and stores the answer with its reasons as `backcountry` in `mountain.json`. A logging road or a hiking path near a hill never counts. One of these is enough:

  | Finding                   | What it needs                                                                                                                                                                                                                                                                 |
  | ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | A reviewed exit or hazard | Nothing more                                                                                                                                                                                                                                                                  |
  | A mapped `tour` or `cut`  | 200 m of descent, mostly off the runs. A line must also average 10%, because flat tours are Nordic                                                                                                                                                                            |
  | A slope beside the lifts  | Lifts that span 200 m of height, and one continuous slope of 15 to 40°, 20 ha and 350 m from top to bottom, off the runs and within 1 km of a lift. With five mapped glades, 200 m is enough. Two mapped glades, or 20% outside closed forest, must show that it can be skied |

- **Computed navigation.** Both a full build and a Backcountry refresh use [lib/navigation.mjs](lib/navigation.mjs) to check eligibility before computing navigation. Eligible maps get it by default. Setting `"navigation": true` keeps that rule. Setting `"navigation": false` skips the computation while preserving the eligibility decision and mapped features.
- **Navigation files.** [raster/navigation.py](raster/navigation.py) uses the pack's grids and lines and 1 m canopy heights. `navigation.bin` holds hike zones and tree classes on the elevation grid. `navigation.json` holds cut-back lines, computed ski lines and the model's settings, under ODbL because the search uses OpenStreetMap lines. [Validation](lib/validate.mjs) refuses one file without the other.
- **Glide model:** it keeps account of height. A drop becomes speed, friction takes height back, and speed is worth at most 3 m of height, so it carries across a short flat but not a long one. Groomed runs and roads have the least friction and allow skating up 5%. One search goes forward from the lift tops and one goes backward from the lift bases. Together they give the zones: clear, hike in, hike out, and ground that has no way out and that no glide reaches. The way out must work from a standstill.
- **Computed lines:** cut-back lines run a few cells before hike-out ground, which always lies to their right. Corridors are the easiest ways down through skiable trees. They avoid cliffs and never enter hike-out ground. They are not the `corridors` of the config, which name OpenStreetMap touring and hiking routes.
- **Ski line exclusions.** The full build and Backcountry refresh read an optional [`ski-line-exclusions.json`](../mountains/mount-rose/ski-line-exclusions.json) beside the config. Join OSM multipolygon members into closed outer rings first. Store an array of objects, one per ring, with `coordinates` in `[lat, lon]` order, `landuse`, a `source` crediting OpenStreetMap contributors and linking the way or relation, and `license` set to `ODbL-1.0`. The ski line search skips every cell touched by the polygon plus a one-cell margin. Hike zones and cut-back lines stay unchanged.
- **Land-use check.** The builder does not fetch exclusions. Before publishing, check every generated ski line against current OSM quarry, landfill, industrial and military polygons, joining split ways first. After changing exclusions, rerun `npm run backcountry -- <slug>` and check the resulting lines again.
- **No computed lines.** A map can qualify for Backcountry even when no path meets both the minimum descent and score. Dense tree cover lowers the score. If **Ski lines** shows no corridors, check for missing lifts, runs or canopy data before assuming the computation failed.
- **Refreshing without a build.** Run [`npm run backcountry -- <slug>`](build-backcountry.mjs) after changing a rule, the model or the navigation setting. Omit the slug to refresh every built pack. The command updates `mountain.json`, the navigation files and the explorer facts without querying OpenStreetMap. If a map loses eligibility or opts out, the refresh [removes both navigation files](lib/files.mjs) and clears their references in `mountain.json`. [The tests](../test/backcountry.test.mjs) check stored eligibility but cannot detect navigation from an older model.
- **Weather:** [lib/weather.mjs](lib/weather.mjs) places the summit and base weather points and finds the time zone. In the US, both the time zone and the nearest station come from NWS. In Canada, the time zone comes from the nearest ECCC climate station, unless the config sets `timezone`. The snapshot is then read with the same code as live weather. `--weather` refreshes the snapshot and its credit, and leaves the rest of the pack alone.
- **Ready reports:** [live/weather](live/weather/run.mjs) writes the current weather of every built mountain to a folder that the map can read first. Mountains share forecast cells and stations, so each address is requested only once per run. A mountain that fails keeps its old file. [Live weather](../docs/live-weather.md) explains when this is useful.
- **Saving:** `save` validates the complete pack in memory and throws on any problem before it removes the old `pack/`. A weather-only refresh takes the same path.

#### Legacy grooming

Older packs joined some groomed and untagged sections. [tools/grooming.mjs](../tools/grooming.mjs) matches the way ID and every projected vertex of a tagged downhill way against a contiguous part of the pack line. [The separate index](../assets/grooming.json) records the whole path fingerprint, the matched range for partial lines and IDs to exclude. A change to the path invalidates its match. The index is © OpenStreetMap contributors, [ODbL 1.0](https://www.openstreetmap.org/copyright).

To refresh it, export Overpass JSON for the pack way IDs with `piste:grooming` (`out tags`) and the `classic` ways (`out geom`). From the repository root, write a temporary file before replacing the index.

```sh
node tools/grooming.mjs tags.json geometry.json > assets/grooming.tmp &&
  mv assets/grooming.tmp assets/grooming.json
```

### Things to Know

- **Tags on relations:** some resorts tag a route relation and leave its ways untagged. `inheritPistes` copies the tags to member ways that have no piste type of their own. It runs before membership in both passes, so both see the same runs.
- **Boundary exits.** The [map query](lib/osm.mjs) does not request gate nodes explicitly. Query them separately and check where each nearby downhill way leads. A way that starts at a gate and leaves the resort can still pass the proximity test. Keep those ways out of the resort runs.
- **Corrections are keyed by OSM ID,** and lodges and places can also use their name. A key that matches nothing is reported for review instead of being ignored, because OSM IDs change. An unknown config field stops the build before any download.
- **One way can be a run and a route.** A tour up a run keeps the way's geometry but gets a `route-` ID. When pieces join into one feature, notes and corrections for any piece follow it.
- **Freeride waits for a review.** By default, lines go to backcountry and areas are left out until a person sets a difficulty for that ID. For a line outside the ski area, list it in `routes` with the kind `tour` instead.
- **Reviewed routes.** With `reviewedRoutesOnly` enabled, [lib/layers.mjs](lib/layers.mjs) keeps only backcountry ways listed in `routes`, even for tracks, former runs and touring relations. It still projects `markers` from latitude and longitude to points. Check resort runs separately because the filter applies only to backcountry.
- **NED survey edges can distort pitch.** Some heights next to missing cells blend real elevations with void values. Before resampling, `fill_ned` masks a six-cell buffer around voids so later sources can fill it. Only the original 1 m coverage contributes to `lidarShare` and cliff detection.
- **The 3DEP catalog query must send `spatialRel`.** Without it, the service ignores the envelope and returns everything. A truncated answer stops the build, as it does for LidarBC.
- **Québec's sheets hold false zeros outside their outline.** Each sheet is clipped to the outline from the province's index, so that the zeros are not read as ground.
- **The best-ranked USGS survey can be wrong.** `NV_USFSR4_D23` flattens a lake above Snowbird 88 m too low, and the USGS 10 m model repeats the error, so the two agree. Compare surveys where they overlap, because a check against the 10 m model alone finds nothing.
- **Terrain Tiles are wrong in the Canadian Rockies.** In Banff National Park they come from a coarse model that lies about 60 m off to the side at Lake Louise, with height differences of up to about 200 m and a false step at the provincial border. MRDEM-30 differs from ALOS, NASADEM and Copernicus GLO-30 by 6 to 15 m (standard deviation), and Terrain Tiles by 23 to 28 m, so Canadian maps use it before Terrain Tiles.
- **USA Structures reuses BUILD_IDs from state to state.** The lookup stays inside the map, and stops the build when it finds none or more than one.
- **Dead links are normal.** The catalogs list rasters that no longer exist, so each is checked first. Only a "not found" answer counts as missing. Other failures are retried and then stop the build, so an outage cannot quietly lower the data quality.
- **Cliffs need measured lidar.** Cells filled from coarser sources never get cliff flags, nor do cells at the seam, where a step between sources looks like a cliff. When lidar covers less than half the map, the builder removes all cliff flags and sets `cliffs: false`, which the renderer explains to visitors.
- **Canopy gaps are hidden in a mask.** The Meta tiles mark missing pixels in a mask that survives reprojection only with `add_alpha`. Without it, the builder cannot tell a gap from open ground. Unless the gap is negligible, pixels missing from every tile are filled from ESA WorldCover, whose tree class becomes dense forest.
- **Caches live in `.cache/<slug>/`.** Downloaded answers are stored under a hash of their inputs. Raster output is reused while a stamp of the job and the full text of `terrain.py` matches. Computed navigation has its own stamp, which also covers the pack's grids and lines. A change to the builder's JavaScript does not clear downloaded answers, so give a cache a new name when its format changes. `--fresh` ignores all of them.
- **Dense woods cost 10% on purpose.** A lower value lets the model traverse kilometers of closed forest, and moves the cut-back lines to the unsafe side.
- **When in doubt, the zones say hike out.** Cleaning up small patches may only make ground worse, never better, because a small trap can be a real pit. A longer step must clear the ridge that it crosses. Roads count as a way home only within 1 km of the end of a lift, because a highway is no ski run. Keep it that way: the tests in [raster/test_navigation.py](raster/test_navigation.py) under `Caution` hold each case.
- **Tree classes** come from 1 m canopy height. Where those tiles have gaps, [navigation.py](raster/navigation.py) fills them from the pack’s coarser canopy classes. Height seen from above still hides how open the understory is.
- **Navigation is an estimate that nobody has checked.** No published standard gives the friction and speed values. The model ignores snow, open water, blowdown and closures.
- For the shared Mountain Powder feed, [selectReport](live/ops/sources.mjs) matches the resort name exactly before [refresh.mjs](live/ops/refresh.mjs) checks the date, so another resort’s update cannot make a stale report look current.
- **Weather covers the US and Canada only.** Elsewhere `timezone` in `config.json` must name the time zone, and the map has no weather report.
- **Canadian time zones need a check.** The nearest climate station can carry the wrong zone. The one at Sun Peaks says Mountain time, but the resort keeps Pacific time, so its config sets `timezone`.
- **Build with current time zone data.** British Columbia (UTC-7) and Alberta (UTC-6) stopped changing clocks in 2026. `node -p process.versions.tz` must print 2026c or newer, or their weather snapshots are an hour off in winter.
- **US weather stations.** A nearby road sensor may have temperatures but no cloud observations. If the weather snapshot is incomplete, check recent NWS observations for `cloudLayers`. Use `weather.nws` to select the nearest airport with cloud reports and keep the forecast grid at the summit. [Weather estimates](../engine/weather.js) use separate forecast cells for the summit and base when available.
- **Outages differ by source.** In a full build, a failed weather snapshot keeps the last one, missing USGS streams fall back to OpenStreetMap, and a missing NWS station leaves the choice to the map at run time, each with a review note. A missing time zone falls back to the last build, also with a note, and stops a first build. Outside the US, OpenStreetMap streams are the normal source. A `--weather` refresh that fails changes nothing. OpenStreetMap, elevation and canopy failures stop the build.

Created and maintained by Nori.
