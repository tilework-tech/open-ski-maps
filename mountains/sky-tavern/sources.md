# Sky Tavern · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Extract and checks dated 2026-12-31.

- **Status:** a nonprofit runs the ski area for its youth programs and members. [Everyone must be a member](https://skytavern.org/afternoon-mountain-sessions), and visitors need a pass from the front desk.
- **Neighbor:** Mt. Rose is close by. The [ski area outline](https://www.openstreetmap.org/way/1581988145) decides what belongs here. No run or lift is on both maps.
- **Lifts:** [two triples](https://liftblog.com/sky-tavern-nv) and two carpets. The [trail map](https://skytavern.org/s/Sky-Tavern-Winter-Map-2025-V6.pdf) names the carpets Rocco and Webster, so the [unnamed one](https://www.openstreetmap.org/way/1211522974) is taken to be Webster.
- **Lodge:** OpenStreetMap lacks it. The outline is BUILD_ID 64470 of [USA Structures](https://www.arcgis.com/home/item.html?id=0ec8512ad21e4bb987d7e848d14e7e24), CC BY 4.0, a recreation building beside the two chairs.
- **Uphill:** the operator [bans all uphill travel](https://skytavern.org/uphill-policy) and unauthorized skiing. `liftAccessOnly` keeps every ski line on ground reached by lift, without a way up. Before this, 17 of 18 lines needed a hike.
- **Ski lines:** three remain. `ski-line-exclusions.json` (ODbL) holds everything outside the ski area outline and a strip of 20 m inside it, because the outline overlaps the edges of private lots. The lines were tested as exact shapes: none touches an excluded area, and all lie on the [City of Reno parcel](https://wcgisweb.washoecounty.us/arcgis/rest/services/OpenData/OpenData/MapServer/0), at least 70 m from a private lot.
- **Other checks:** no mapped cliff, quarry or military land near the lines in OpenStreetMap, no [Superfund site](https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services/FAC_Superfund_Site_Boundaries_EPA_Public/FeatureServer/0), and no [mine feature](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer) on the map. Nobody has checked the lines on the ground, and they imply no right of access. Hike zones and cut-back lines still cover closed and private land.
- **Trees:** the canopy images date from June 2018. The [Davis Fire](https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services/WFIGS_Interagency_Perimeters/FeatureServer/0) of September 2024 burned about a sixth of this map, more than 500 m from the lifts and runs.
- **Weather:** the nearest station reports no clouds or weather type, so the map uses [Carson City](https://api.weather.gov/stations/KCXP). It is far lower.
- [USGS 3DEP](https://www.usgs.gov/3d-elevation-program) 1 m lidar: NV_USFSR4_D23.
