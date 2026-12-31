# Ski Santa Fe · source notes

Reviewed 30 December 2026. Map features and building outlines © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0.

[USGS 3DEP](https://www.usgs.gov/3d-elevation-program) 1 m lidar (public domain) from `Santa_Fe_County_QL2_Lidar`, `NM_North_Central_FEMA_R6_Lidar_2016_D17` and `NM_HermitsPeak_D23`.

Weather uses the summit and base NWS forecasts and [station KSAF](https://api.weather.gov/stations/KSAF) observations. The station can be far from the slopes.

The base lodge is [La Casa Lodge](https://skisantafe.com/opening-day-update/). The [report](https://www.skisantafe.com/conditions/lift-trail-report) spells Millennium with two n. Its grooming marks say “Groomed Today” for weeks, so they are not used. No terrain park in the report has a proven match on the map.

## Ski line review

Checked each complete line and way up against OSM private, industrial, quarry, military and watershed features, [Forest Service surface ownership](https://apps.fs.usda.gov/ArcX/rest/services/EDW/EDW_SurfaceOwnership_01/MapServer/0), [Forest Service wilderness areas](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_Wilderness_01/MapServer/0), [Southwestern Region forest orders](https://services1.arcgis.com/gGHDlz6USftL5Pau/arcgis/rest/services/r03_ForestOrder/FeatureServer/1), tribal land from the [Bureau of Indian Affairs](https://biamaps.geoplatform.gov/server/rest/services/DivLTR/BIA_AIAN_National_LAR/MapServer/0) and the [Census Bureau](https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/AIANNHA/MapServer/2), and [USGS USMIN](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer) mine features. All 18 lines passed. The Santa Fe Municipal Watershed is closed under Forest Service order 10-198, in force since 1996. The lines stay at least 100 m from the order’s area, the city’s [watershed layer](https://services7.arcgis.com/p0Gk2nDbPs7KEqSZ/arcgis/rest/services/SantaFeMunicipalWatershed_1/FeatureServer/0) and the [OSM watershed](https://www.openstreetmap.org/way/1213430163). Order 03-10-06-24-12 closes the Tesuque Peak power line area until 31 December 2026, and the lines stay 50 m from it. Two lines enter the Pecos Wilderness, where no winter closure was found. The resort [allows exits](https://skisantafe.com/uphill-policy/) at your own risk, except into the watershed.

The exclusion file groups 50 m review cells into rectangles. A cell counts as excluded unless all of it is allowed. The rectangles are cautious search limits, not property or closure boundaries. The review used 75 m around mines and industrial sites. Hike zones and cut-back lines still describe terrain only. The forest order layer says that it does not show every order.
