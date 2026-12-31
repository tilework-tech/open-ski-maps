# Eagle Point · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Map and access review on 2026-12-30.

- USGS 3DEP 1 m lidar covers the map. The surveys are UT_StatewideCenSouth_2020_A20 100%. Weather uses NWS SLC and BEAVER MUNICIPAL AIRPORT.
- The [resort](https://www.eaglepointresort.com/backcountry/) describes the Big Horn uphill route and the designated gate above Monarch. The Aspen Crest private access trail is omitted.
- The [conditions page](https://www.eaglepointresort.com/mountain-conditions/) spells Black Daimaonds Pass as Black Diamonds Pass. The two named parks cannot be confidently assigned to the single OSM park. Only explicit opening status counts, even when a closed run is groomed.

## Ski lines and land

Checked on 2026-12-31 against the complete lines and their ways up.

- The resort allows uphill travel [only on Big Horn](https://www.eaglepointresort.com/backcountry/), so `liftAccessOnly` leaves out every line that needs a climb. All 15 lines stay inside the [ski area](https://www.openstreetmap.org/way/1117705886), part of which is private. The state trust and private land around it is excluded.
- The [resort](https://www.eaglepointresort.com/) is closed for the 2026/27 season after the Cottonwood Fire. The [forest order layer](https://apps.fs.usda.gov/fsgisx02/rest/services/r04/R04_Alerts_And_Closures_01/MapServer/0) has no order here that closes ground to skiers. Fire damage to the terrain is not checked.
- Ownership comes from the [Surface Management Agency layer](https://gis.blm.gov/arcgis/rest/services/lands/BLM_Natl_SMA_LimitedScale/MapServer/1) of the Bureau of Land Management, the [ownership layer](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_BasicOwnership_01/MapServer/0) of the Forest Service and the [state ownership layer](https://gis.trustlands.utah.gov/mapping/rest/services/Land_Ownership/FeatureServer/0).
- Hike zones and cut-back lines still cross excluded land. They describe terrain only.
