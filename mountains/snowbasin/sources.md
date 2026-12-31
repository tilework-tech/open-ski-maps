# Snowbasin Resort · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, Overpass extract of 2026-12-29. Terrain flags and ski corridors have no field verification.

- [Blackbird](https://www.openstreetmap.org/way/1468799455) lies beyond the [mapped boundary](https://www.openstreetmap.org/way/1201185853). The freeride lines Mt. Ogden Chute, Kiko and Monkey Tree appear in Backcountry. The [mountain report](https://www.snowbasin.com/the-mountain/mountain-report) provides status for named resort runs and lifts.
- [Snowbasin’s lift announcement](https://www.snowbasin.com/blog/article/major-upgrades-complete) identifies Becker as a detachable quad. [Allen Peak Tram](https://www.openstreetmap.org/way/136016424) is a 15-passenger tram.
- The [USGS 3DEP](https://www.usgs.gov/3d-elevation-program) survey `UT_StatewideNCentral_2020_A20` covers the terrain at 1 m. [NWS observations](https://api.weather.gov/stations/KOGD) come from Ogden–Hinckley Airport (KOGD).

## Ski lines and land

Checked on 2026-12-31 against the complete lines and their ways up.

- None of the 18 computed ski lines leaves the [ski area](https://www.openstreetmap.org/way/1201185853), except onto land that the [Surface Management Agency layer](https://gis.blm.gov/arcgis/rest/services/lands/BLM_Natl_SMA_LimitedScale/MapServer/1) of the Bureau of Land Management lists as open federal land. National forest counts only where the [ownership layer](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_BasicOwnership_01/MapServer/0) of the Forest Service and the [state ownership layer](https://gis.trustlands.utah.gov/mapping/rest/services/Land_Ownership/FeatureServer/0) agree. [ski-line-exclusions.json](ski-line-exclusions.json) holds everything else, including private, state and town land. Public ownership alone does not prove access.
- A 1997 forest order bans entry to [Snowbasin ground](https://www.fs.usda.gov/r04/uinta-wasatch-cache/alerts/snowbasin-area-restrictions) “when posted or marked as closed”. The lines avoid the part outside the resort, and the closed [Wheeler Creek trails](https://www.fs.usda.gov/r04/uinta-wasatch-cache/alerts/wheeler-creek-trail-closures-ogden-ranger-distict). Both outlines come from the [forest order layer](https://apps.fs.usda.gov/fsgisx02/rest/services/r04/R04_Alerts_And_Closures_01/MapServer/0).
- No resort rule about its exit gates was found.
- The exclusions also hold quarries, industrial land and cliffs in OpenStreetMap; 55 m on each side of major roads.
- Hike zones and cut-back lines still cross excluded land. They describe terrain only.
