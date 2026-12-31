# Diamond Peak · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Overpass extract of 2026-12-30.

- OpenStreetMap calls one chair Ridge(Inactive). The [mountain report](https://www.diamondpeak.com/the-mountain/mountain-report/) still lists it with the lifts, so the map calls it Ridge. The same page gives the Schoolhouse Lift two seats.
- The parks and most of the off-piste zones on the report are not in OpenStreetMap. A park's status never applies to the run that it stands on.
- [Dining page](https://www.diamondpeak.com/visit/dining/). It places Snowflake Lodge at the top of the Lakeview chairlift. The lodge outline there comes from [FEMA USA Structures](https://www.arcgis.com/home/item.html?id=0ec8512ad21e4bb987d7e848d14e7e24), CC BY 4.0. The Base Lodge is the largest building beside the Lakeview and Lodgepole chairs in OpenStreetMap.
- USGS 3DEP 1 m lidar covers the whole map. One of its surveys, NV_USFSR4_D23, has false ground near Snowbird, so it was compared with the others here. They agree within 7 m everywhere and within 3 m on 98% of the map.
- The ski lines have no field verification and imply no right of access.

## Ski lines

- The search found 16 lines. `ski-line-exclusions.json` (ODbL) holds everything outside the ski area mapped in OSM and 40 m around the runs and lifts, as rectangles of 20 m cells, so no line leaves it.
- Skiers may leave and return only through [one designated gate](https://www.diamondpeak.com/the-mountain/backcountry-gate/). OSM does not show it, so the lines stay inside. The resort asks skiers to respect the private land around it.
- [Uphill travel](https://www.diamondpeak.com/the-mountain/uphilling/) needs a pass and is limited to hours when the lifts are closed, so `liftAccessOnly` keeps every line on ground reached by lift, without a way up.
- Every line and way up was tested against industrial, quarry, landfill, military and cliff features in OSM, private and closed ground there outside the ski area, major roads and railways, [Superfund sites](https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services/FAC_Superfund_Site_Boundaries_EPA_Public/FeatureServer/0), [mine features](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer), [military land](https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/MIRTA_Polygons_A_view/FeatureServer/0) and [tribal land](https://biamaps.geoplatform.gov/server/rest/services/DivLTR/BIA_AIAN_National_LAR/FeatureServer/0). None touches any of them.
- Checked on 31 December 2026. No water agency's closure map was found for this area, and the Forest Service's [order layer](https://apps.fs.usda.gov/fsgisx02/rest/services/r04/R04_Alerts_And_Closures_01/MapServer/0) shows no area closure on this map. That layer does not hold every order and leaves out the Lake Tahoe Basin, so check posted closures. Hike zones and cut-back lines still cover closed and private land. Public ownership alone does not prove access.
