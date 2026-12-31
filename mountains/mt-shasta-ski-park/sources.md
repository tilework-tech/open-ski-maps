# Mt. Shasta Ski Park · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Overpass extract of 2026-12-30.

- [Douglas Get Back](https://www.openstreetmap.org/way/332412616) and [Little Canada](https://www.openstreetmap.org/way/332412618) are tagged freeride. No source gave them a grade, so they show in Backcountry and not as runs.
- A separate search for gate nodes found one [road gate](https://www.openstreetmap.org/node/3921337515) and no ski area exit. The computed ski lines have no field verification and imply no right of access.
- USGS 3DEP 1 m lidar (CA_CarrHirzDeltaFires_2019_B19) covers the whole map.
- OSM has no quarry, landfill, industrial or military land on this map. The USGS marks three cinder pits, which the exclusions cover.
- The resort publishes its report as a Google document on another website, and it never says that a run is open. The map shows no live status.

## Ski lines

- The search found 4 lines. `ski-line-exclusions.json` (ODbL) holds the land that no public layer lists as open, as rectangles of 20 m cells. Open land comes from [Forest Service ownership](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_BasicOwnership_01/MapServer/0), the Bureau of Land Management's [Surface Management Agency layer](https://gis.blm.gov/arcgis/rest/services/lands/BLM_Natl_SMA_LimitedScale/MapServer/1) and [PAD-US](https://services.arcgis.com/v01gqwM5QqNysAAi/arcgis/rest/services/PADUS_Public_Access/FeatureServer/0). OSM has no outline of the ski area, so on private resort land only 40 m around the runs and lifts stays open to the lines.
- The resort allows [no uphill traffic](https://www.skipark.com/winter/operations), so `liftAccessOnly` keeps every line on ground reached by lift, without a way up. No rule on leaving the ski area was found.
- A [Forest Service order](https://www.fs.usda.gov/r05/shasta-trinity/alerts) closes ground near Mud Creek and Ash Creek. Its map could not be read.
- Every line and way up was tested against industrial, quarry, landfill, military and cliff features in OSM, private and closed ground there outside the ski area, major roads and railways, [Superfund sites](https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services/FAC_Superfund_Site_Boundaries_EPA_Public/FeatureServer/0), [mine features](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer), [military land](https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/MIRTA_Polygons_A_view/FeatureServer/0) and [tribal land](https://biamaps.geoplatform.gov/server/rest/services/DivLTR/BIA_AIAN_National_LAR/FeatureServer/0). None touches any of them.
- Checked on 31 December 2026. No water agency's closure map was found for this area, and forest closure orders in California have no public map layer, so check posted closures. Hike zones and cut-back lines still cover closed and private land. Public ownership alone does not prove access.
