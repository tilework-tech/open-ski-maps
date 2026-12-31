# Vail · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Reviewed on 2026-12-29.

- [Resort boundary](https://www.openstreetmap.org/way/531009607). A separate gate-node search found no ski exit connected to a downhill way. The short extension of Cascade Way reaches the Cascade Village lift and appears in the resort report. No exit is inferred from a road gate.
- [Vail lift and terrain status](https://www.vail.com/the-mountain/mountain-conditions/terrain-and-lift-status.aspx) reported Gopher Hill #12 open despite the abandoned tag on [way 191547029](https://www.openstreetmap.org/way/191547029). The [lift replacement announcement](https://news.vailresorts.com/2013-06-04-Vail-Mountain-Receives-Final-Approvals-on-Mountaintop-Express-Lift-Replacement) identifies the triple. The pack excludes the Adventure Ridge tubing conveyor. The Eagle’s Nest carpets on ways 191557300 and 191557303 carry references 35 and 18, matching Thunder Cat and Lightning Coyote respectively.
- [Wapiti #24](https://www.coloradotopia.com/ski-resorts/vail/back-bowls/china-bowl/) is a one-way platter across the top of China Bowl toward Two Elk. Its endpoints differ by about 2 m on the display grid.
- USGS 3DEP 1 m lidar, CO_Central_Western_2016, covers the 11 km square. The wider automatic frame had gaps at its edge. On the display grid, 99.98% of cells agree with USGS 10 m terrain within 4 m. The largest differences lie along steep rock faces southwest of the lifts. Terrain estimates have no field verification.
- The summit forecast uses NWS Grand Junction. Leadville (KLXV) supplies cloud observations. The closer pass sensor (KCCU) returned no cloud layers.

- The 2026-12-29 OSM extract names [Golden Peak Terrain Park](https://www.openstreetmap.org/way/191547027). The [resort guide](https://www.vail.com/the-mountain/about-the-mountain/terrain-parks.aspx) confirms the park at Golden Peak.

## Ski lines and land

Checked on 2026-12-31 against the complete lines and their ways up.

- None of the 18 computed ski lines leaves the [ski area](https://www.openstreetmap.org/way/531009607), except onto land that the [Surface Management Agency layer](https://gis.blm.gov/arcgis/rest/services/lands/BLM_Natl_SMA_LimitedScale/MapServer/1) of the Bureau of Land Management lists as open federal land. National forest counts only where the [ownership layer](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_BasicOwnership_01/MapServer/0) of the Forest Service agrees. [ski-line-exclusions.json](ski-line-exclusions.json) holds everything else, including private, state and town land. Public ownership alone does not prove access.
- The resort lets skiers leave [only through its gates](https://www.vail.com/the-mountain/about-the-mountain/safety/our-multi-use-mountain). OpenStreetMap maps none here, so a line that crosses the boundary does not show a gate.
- The town asks skiers to [avoid the bighorn sheep](https://www.vail.gov/Home/Components/News/News/740/15) in East Vail. The lines stay out of the winter range in the [state habitat layer](https://services5.arcgis.com/ttNGmDvKQA7oeDQ3/arcgis/rest/services/CPWHPHTerrestrialData/FeatureServer/18). This is a request, not a closure.
- They also avoid the Eagle Mine Superfund site, from [EPA](https://www.epa.gov/superfund/superfund-data-and-reports).
- The exclusions also hold 80 m around the mine features of [USGS USMIN](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer); quarries, industrial land and areas without public access in OpenStreetMap; 55 m on each side of major roads.
- Areas from state and local layers, and areas without an official outline, are stored as cells of a 50 m review grid, so their edges reach up to 50 m too far. No outline from those layers is copied.
- Hike zones and cut-back lines still cross excluded land. They describe terrain only. Current forest orders could not be read in full.
