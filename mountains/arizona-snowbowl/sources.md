# Arizona Snowbowl · source notes

Reviewed 30 December 2026. Map features and building outlines © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0.

[USGS 3DEP](https://www.usgs.gov/3d-elevation-program) 1 m lidar (public domain) from `AZ_Coconino_2019_B19`.

Weather uses the summit and base NWS forecasts and [station KFLG](https://api.weather.gov/stations/KFLG) observations. The station at Snowbowl returned incomplete weather data. The station can be far from the slopes.

Names were checked against the [resort map](https://www.snowbowl.ski/trail-maps/). OSM lacks the new Sunshine conveyor and some short runs. The Arizona Gondola carries both cabins and chairs.

## Ski line review

Checked each complete line against OSM private, industrial, quarry, military and watershed features, [Forest Service surface ownership](https://apps.fs.usda.gov/ArcX/rest/services/EDW/EDW_SurfaceOwnership_01/MapServer/0), [Forest Service wilderness areas](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_Wilderness_01/MapServer/0), [Southwestern Region forest orders](https://services1.arcgis.com/gGHDlz6USftL5Pau/arcgis/rest/services/r03_ForestOrder/FeatureServer/1), tribal land from the [Bureau of Indian Affairs](https://biamaps.geoplatform.gov/server/rest/services/DivLTR/BIA_AIAN_National_LAR/MapServer/0) and the [Census Bureau](https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/AIANNHA/MapServer/2), and [USGS USMIN](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer) mine features. All 18 lines passed. The resort allows [exits only at marked points](https://www.snowbowl.ski/backcountry-access), so the lines stay inside the [OSM ski area](https://www.openstreetmap.org/way/956148607). This keeps them out of the Kachina Peaks Wilderness, the San Francisco Peaks Research Natural Area and the Inner Basin. Order 03-04-08-24-04 closes the alpine tundra all year, except to people on designated trails and to skiing on snow cover. [Uphill travel](https://www.snowbowl.ski/the-mountain/uphill-access/) is limited to one route and needs a pass, so ground that needs a hike in is left out.

The exclusion file groups 50 m review cells into rectangles. A cell counts as excluded unless all of it is allowed. The rectangles are cautious search limits, not property or closure boundaries. The review used 75 m around mines and industrial sites. Hike zones and cut-back lines still describe terrain only. The forest order layer says that it does not show every order.
