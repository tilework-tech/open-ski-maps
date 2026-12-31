# Ski Apache · source notes

Reviewed 30 December 2026. Map features and building outlines © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0.

[USGS 3DEP](https://www.usgs.gov/3d-elevation-program) 1 m lidar (public domain) from `NM_RioHondo_2014` and `NM_SouthEast_2018_D19`.

Weather uses the summit and base NWS forecasts and [station KSRR](https://api.weather.gov/stations/KSRR) observations. The station can be far from the slopes.

Lift and run names were checked against the [resort map](https://www.skiapache.com/mountain-info/trail-maps/) and the [status page](https://www.skiapache.com/mountain-info/lift-trail-status/). Both call Chair 2 a triple, while OSM still says double. OSM shortens Screaming Eagle and Top Notch, and writes Peebles as Pebbles. The largest building beside Chair 3 is the Main Lodge.

## Ski line review

Checked each complete line against OSM private, industrial, quarry, military and watershed features, [Forest Service surface ownership](https://apps.fs.usda.gov/ArcX/rest/services/EDW/EDW_SurfaceOwnership_01/MapServer/0), [Forest Service wilderness areas](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_Wilderness_01/MapServer/0), [Southwestern Region forest orders](https://services1.arcgis.com/gGHDlz6USftL5Pau/arcgis/rest/services/r03_ForestOrder/FeatureServer/1), tribal land from the [Bureau of Indian Affairs](https://biamaps.geoplatform.gov/server/rest/services/DivLTR/BIA_AIAN_National_LAR/MapServer/0) and the [Census Bureau](https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/AIANNHA/MapServer/2), and [USGS USMIN](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer) mine features. All 11 lines passed. The Mescalero Apache Reservation covers 46% of the map, including Sierra Blanca Peak. The resort [prohibits](https://www.skiapache.com/mountain-info/mountain-safety/) skiing beyond its boundary, which OSM does not have. The lines therefore stay on national forest land within 150 m of a mapped run or lift, at least 100 m from the reservation and 50 m from the snow play closure of order 03-08-01-24-007. The map of the [Cedar Creek closure](https://www.ruidoso-nm.gov/news-info/reenwj84l73n8zyagtrsh7y9ahyafd) was not available. No uphill policy was found, so ground that needs a hike in is left out.

The exclusion file groups 50 m review cells into rectangles. A cell counts as excluded unless all of it is allowed. The rectangles are cautious search limits, not property or closure boundaries. The review used 75 m around mines and industrial sites. Hike zones and cut-back lines still describe terrain only. The forest order layer says that it does not show every order.
