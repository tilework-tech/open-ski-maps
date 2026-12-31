# Angel Fire Resort · source notes

Reviewed 30 December 2026. Map features and building outlines © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0.

[USGS 3DEP](https://www.usgs.gov/3d-elevation-program) 1 m lidar (public domain) from `NM_North_Central_FEMA_R6_Lidar_2016_D17`.

Weather uses the summit and base NWS forecasts and [station KAXX](https://api.weather.gov/stations/KAXX) observations. The station can be far from the slopes.

Lift names were checked against the [resort map and lift list](https://www.angelfireresort.com/activities/winter-activities/skiing-and-snowboarding/mountain-stats/) for 2026-27. [Lift 2 was removed in March 2026](https://snowbrains.com/new-mexicos-first-high-speed-six-pack-complete-angel-fire-resort/) and is marked as retired. Its replacement, the six-seat Angel Express, follows a longer line that OSM does not have. It stays off the map until OSM has it. Six runs that OSM calls closed or abandoned are left out.

[Night skiing is paused for 2026-27](https://unofficialnetworks.com/2026/09/17/angel-fire-night-skiing-paused-2026-27/), so the lit tag of one run is not used.

## Ski line review

Checked each complete line against OSM private, industrial, quarry, military and watershed features, [Forest Service surface ownership](https://apps.fs.usda.gov/ArcX/rest/services/EDW/EDW_SurfaceOwnership_01/MapServer/0), [Forest Service wilderness areas](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_Wilderness_01/MapServer/0), [Southwestern Region forest orders](https://services1.arcgis.com/gGHDlz6USftL5Pau/arcgis/rest/services/r03_ForestOrder/FeatureServer/1), tribal land from the [Bureau of Indian Affairs](https://biamaps.geoplatform.gov/server/rest/services/DivLTR/BIA_AIAN_National_LAR/MapServer/0) and the [Census Bureau](https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/AIANNHA/MapServer/2), and [USGS USMIN](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer) mine features. All 16 lines passed. The resort and the land around it are [private](https://www.angelfireresort.com/policies-safety/), and uphill travel needs written permission. The lines stay inside the [OSM ski area](https://www.openstreetmap.org/way/1263733614). Ground that needs a hike in is left out as well.

The exclusion file groups 50 m review cells into rectangles. A cell counts as excluded unless all of it is allowed. The rectangles are cautious search limits, not property or closure boundaries. The review used 75 m around mines and industrial sites. Hike zones and cut-back lines still describe terrain only. The forest order layer says that it does not show every order.
