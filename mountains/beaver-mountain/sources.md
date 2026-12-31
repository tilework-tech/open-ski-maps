# Beaver Mountain · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Extract and checks dated 2026-12-30.

- The [resort’s page](https://www.skithebeav.com/mountain/) confirms the four chairs and two conveyors.
- Lines tagged as freeride stay in Backcountry with a label. The [report](https://www.skithebeav.com/mountain/conditions/) lists Canyon View and Sour Grapes as runs, but OpenStreetMap marks them as not patrolled.
- [USGS 3DEP](https://www.usgs.gov/3d-elevation-program) 1 m lidar covers the whole map.
- The report gives each run one mark. It counts the groomed runs as open, so “Groomed” means open and groomed. Rodeo Grounds has the mark of the terrain parks. The map has no run named Tunnel of Love, Black Forest, Whooziwatzit, Eezy-Peezy or Wee Beav. Nothing proves which of its three Bypass runs is Deadhorse Bypass.

## Ski lines and land

Checked on 2026-12-31 against the complete lines and their ways up.

- None of the 18 computed ski lines leaves the [ski area](https://www.openstreetmap.org/way/1070694657), except onto land that the [Surface Management Agency layer](https://gis.blm.gov/arcgis/rest/services/lands/BLM_Natl_SMA_LimitedScale/MapServer/1) of the Bureau of Land Management lists as open federal land. National forest counts only where the [ownership layer](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_BasicOwnership_01/MapServer/0) of the Forest Service and the [state ownership layer](https://gis.trustlands.utah.gov/mapping/rest/services/Land_Ownership/FeatureServer/0) agree. [ski-line-exclusions.json](ski-line-exclusions.json) holds everything else, including private, state and town land. Public ownership alone does not prove access.
- State trust land surrounds the ski area. Utah [permits low-impact recreation](https://www.law.cornell.edu/regulations/utah/Utah-Admin-Code-R850-12-400) there without written permission, but can restrict it by notice, and no list of notices was found. The lines therefore use trust land only inside the ski area, which the resort leases, and never outside it.
- They also keep 55 m from US 89.
- The exclusions also hold 80 m around the mine features of [USGS USMIN](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer).
- Hike zones and cut-back lines still cross excluded land. They describe terrain only.
