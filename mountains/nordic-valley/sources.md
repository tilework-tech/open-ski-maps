# Nordic Valley Resort · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Map and access review on 2026-12-30.

- USGS 3DEP 1 m lidar covers the map. The surveys are UT_StatewideNCentral_2020_A20 73%, UT_Northern_QL1_2018 27%. Weather uses NWS SLC and Ogden-Hinckley Airport.
- The [FAQ](https://www.nordicvalley.ski/faqs/) identifies Cub as the magic carpet and says the lodge is temporary. The OSM carpet is Little Cub. No identified footprint for the temporary lodge was found. The [report](https://www.nordicvalley.ski/nordic-valley-weather-conditions-webcams/) spells Ephraim’s Revenge as Ephriam’s Revenge. The [night program](https://www.nordicvalley.ski/nordic-valley-lights-up-the-mountain-for-night-skiing/) establishes night skiing, without a mapped lighting boundary.

## Ski lines and land

Checked on 2026-12-31 against the complete lines and their ways up.

- None of the 13 computed ski lines leaves the [ski area](https://www.openstreetmap.org/relation/14773786), except onto land that the [Surface Management Agency layer](https://gis.blm.gov/arcgis/rest/services/lands/BLM_Natl_SMA_LimitedScale/MapServer/1) of the Bureau of Land Management lists as open federal land. National forest counts only where the [ownership layer](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_BasicOwnership_01/MapServer/0) of the Forest Service and the [state ownership layer](https://gis.trustlands.utah.gov/mapping/rest/services/Land_Ownership/FeatureServer/0) agree. [ski-line-exclusions.json](ski-line-exclusions.json) holds everything else, including private, state and town land. Public ownership alone does not prove access.
- [Uphill travel](https://www.nordicvalley.ski/nordic-valley-uphill-access-policy/) is closed until further notice, so `liftAccessOnly` leaves out every line that needs a climb. The lines start at the lifts. They stay in the [ski area](https://www.openstreetmap.org/relation/14773786) or on the national forest beside it.
- The [forest order layer](https://apps.fs.usda.gov/fsgisx02/rest/services/r04/R04_Alerts_And_Closures_01/MapServer/0) has no order here that closes ground to skiers. No resort rule about its boundary was found.
- The exclusions also hold 80 m around the mine features of [USGS USMIN](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer); areas without public access and reservoirs in OpenStreetMap.
- Hike zones and cut-back lines still cross excluded land. They describe terrain only.
