# Cherry Peak Ski Area · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Map and access review on 2026-12-30.

- USGS 3DEP 1 m lidar covers the map. The surveys are UT_FEMA_FS_FlamingGorge_2020_B20 46%, UT_Northern_QL1_2018 48%, UT_BearLake_Cache_2016 6%. Weather uses NWS SLC and Logan-Cache Airport.
- The [mountain description](https://www.skicpr.com/mountain-stats) identifies three triple chairs and one carpet. The [report](https://www.skicpr.com/ski-report) names all three chairs and calls the remaining lift Little Bit. Doubtful is Doubtfull on OSM. The report date comes from the update time of the displayed record, excluding older entries on the page.
- The [uphill policy](https://www.skicpr.com/mountain-policies) limits travel to the signed Long Mosey route on permitted mornings. The resort also offers night skiing. Ten OSM freeride lines leave or lie outside the ski area. Access could not be established, so they are omitted.

## Ski lines and land

Checked on 2026-12-31 against the complete lines and their ways up.

- The map has no ski lines. Uphill travel is allowed [only on Long Mosey](https://www.skicpr.com/mountain-policies) on some mornings, and every line that the search found needs a climb elsewhere. `liftAccessOnly` leaves them out.
- `ski-line-exclusions.json` also holds the [Richmond Wildlife Management Area](https://wildlife.utah.gov/wmas), closed from January 1 to the second Saturday in April, from [Utah wildlife properties](https://services.arcgis.com/ZzrwjTRez6FJiOq4/arcgis/rest/services/ULTRA_Properties_2_view/FeatureServer/0), and the private land outside the ski area.
- The exclusions also hold 80 m around the mine features of [USGS USMIN](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer); cliffs in OpenStreetMap.
- Areas from state and local layers, and areas without an official outline, are stored as cells of a 50 m review grid, so their edges reach up to 50 m too far. No outline from those layers is copied.
- Hike zones and cut-back lines still cross excluded land. They describe terrain only.
