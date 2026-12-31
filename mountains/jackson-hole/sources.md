# Jackson Hole · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, Overpass extract of 2026-12-28. Terrain flags have no field verification.

## References

Read on 2026-12-29, for facts only:

- Boundary: <https://www.openstreetmap.org/way/1074335726>
- Thunder: <https://liftblog.com/2022/03/23/jackson-holes-thunder-quad-to-go-high-speed/>
- Sublette: <https://jacksonhole.com/blog/new-sublette-info>
- Teton Lift and other detachable lifts: <https://www.skiresort.com/en/ski-resort/jackson-hole/ski-lifts/>
- Backcountry gates: <https://jacksonhole.com/blog/backcountry-gates-temp-closed>
- Granite Canyon: <https://www.nps.gov/grte/learn/news/three-lost-skiers-rescued-from-granite-canyon.htm>
- Winter closures in the park: <https://www.nps.gov/grte/winter-backcountry-safety.htm>
- Avalanche forecast: <https://bridgertetonavalanchecenter.org/>

## Reviewed

- OpenStreetMap grades 17 lines as freeride: most around Rock Springs and Cody Bowl, and two north of Apres Vous on the Granite Canyon side. All of them leave the ski area boundary, so they show as ski tours beyond the gates and not as runs.
- OpenStreetMap maps no gate, so the map shows none.
- The mapped boundary, not the resort's own map, decides what is inside.
- Teton Village restaurants stay, because the village is the ski base.

## Terrain

USGS 3DEP 1 m lidar: WY_North_Converse_2020_D20 and WY_GrandTetonElkRefuge_2014. Where they overlap, they agree within 1 m on 89% of the ground. The larger differences are on cliffs and snowfields. No false step was found along the seam.

## Ski lines and land

Checked on 2026-12-31 against the complete lines and their ways up.

- None of the 18 computed ski lines leaves the [ski area](https://www.openstreetmap.org/way/1074335726), except onto land that the [Surface Management Agency layer](https://gis.blm.gov/arcgis/rest/services/lands/BLM_Natl_SMA_LimitedScale/MapServer/1) of the Bureau of Land Management lists as open federal land. National forest counts only where the [ownership layer](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_BasicOwnership_01/MapServer/0) of the Forest Service agrees. [ski-line-exclusions.json](ski-line-exclusions.json) holds everything else, including private, state and town land. Public ownership alone does not prove access.
- The resort allows [no uphill traffic](https://www.jacksonhole.com/safety), so `liftAccessOnly` leaves out every line that needs a climb. Seven of the 18 lines published before crossed up to 2.5 km of private valley floor.
- The lines stay out of the [winter closure](https://www.nps.gov/grte/learn/management/wildlife-closures.htm) on Mount Hunt and Prospectors Mountain, from December 1 to April 30. They also avoid the [bighorn sheep zones](https://services8.arcgis.com/eCLS4f0h0nFFIPhM/arcgis/rest/services/BighornSheepWinterZones/FeatureServer/2) where skiers are asked to stay away.
- The [forest order layer](https://apps.fs.usda.gov/fsgisx02/rest/services/r04/R04_Alerts_And_Closures_01/MapServer/0) has no order here that closes ground to skiers.
- The exclusions also hold 80 m around the mine features of [USGS USMIN](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer); industrial land and cliffs in OpenStreetMap.
- Areas from state and local layers, and areas without an official outline, are stored as cells of a 50 m review grid, so their edges reach up to 50 m too far. No outline from those layers is copied.
- Hike zones and cut-back lines still cross excluded land. They describe terrain only.
