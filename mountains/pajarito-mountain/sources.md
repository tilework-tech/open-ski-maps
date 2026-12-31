# Pajarito Mountain

The [lift and trail report](https://www.pajarito.ski/weather-conditions-webcams/lifts-and-trails/) lists sections separately. Conflicting statuses for the same run stay unreported. OSM supplies [Pajarito Lodge](https://www.openstreetmap.org/way/198474096) and [Crazy Mother Terrain Park](https://www.openstreetmap.org/way/331240141).

[Los Alamos County ownership](https://gis.losalamosnm.us/securegis/rest/services/basemaps/land_ownership/FeatureServer/0) was a separate cross-check for Los Alamos National Laboratory, Santa Clara Pueblo, park land and private parcels. Every initial line crossed private land, including the ski area itself. Two reached National Park Service land. The map retains tree density, hike zones and cut-back lines. Follow the [designated uphill routes](https://www.pajarito.ski/uphill-policy/).

[USGS 3DEP](https://www.usgs.gov/3d-elevation-program) lidar at 1 m covers the full terrain grid. The builder used `NM_North_Central_FEMA_R6_Lidar_2016_D17`. The pack credits NWS weather, canopy, land cover and horizon sources.

## Access review · 31 December 2026

The [exclusions](ski-line-exclusions.json) keep computed descents inside Forest Service land according to both [USFS surface ownership](https://apps.fs.usda.gov/ArcX/rest/services/EDW/EDW_SurfaceOwnership_01/MapServer/0) and [BLM](https://gis.blm.gov/nmarcgis/rest/services/Lands/BLM_NM_Lands_Surface_Management_Agency/FeatureServer/0). The screen includes [tribal lands](https://apps.fs.usda.gov/ArcX/rest/services/EDW/EDW_TribalIndianLands_01/MapServer/0), [wilderness](https://apps.fs.usda.gov/ArcX/rest/services/EDW/EDW_Wilderness_01/MapServer/0) and 80 m around [USGS mine points](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer/17) and [footprints](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer/18). These federal layers are public domain. [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) supply the ODbL 1.0 map features and separate access, industrial, military, quarry, landfill, cliff, water and road checks.

There are no computed descents on this map. No closed watershed was identified in the available sources. Some forest alerts were unavailable. The map omits computed climbs. Terrain shading and cut-back lines can extend onto restricted land. Check posted closures before travel.
