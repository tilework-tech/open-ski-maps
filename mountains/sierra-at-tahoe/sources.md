# Sierra-at-Tahoe · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Reviewed on 2026-12-29.

- Checked OSM map extracts and gate nodes separately. No downhill way shared a gate node.
- Exclude the [industrial area](https://www.openstreetmap.org/relation/12462135) from computed ski lines. Its outer boundary spans 16 OSM ways.
- [Resort report](https://sierraattahoe.com/lifts-trails-grooming/). [Huckleberry Canyon](https://sierraattahoe.com/mountain-safety/) is gated backcountry. The map keeps its outline and the unofficial chair line outside the trail list. Gate rows and Blizzard Mountain Tubing cannot supply trail or ski lift status. The report does not establish a match between Fuego and Chili carpets.
- [USGS elevation](https://www.usgs.gov/3d-elevation-program), public domain. The USGS CA_SierraNevada_B22 1 m lidar survey covers the whole frame. Terrain and navigation estimates have no field verification.
- [National Weather Service](https://www.weather.gov/disclaimer), public domain. The summit forecast uses STO. Airport station KTVL supplies cloud observations.

## Ski lines

- The search found 18 lines. `ski-line-exclusions.json` (ODbL) holds everything outside the ski area mapped in OSM and 40 m around the runs and lifts, as rectangles of 20 m cells, so no line leaves it.
- Backcountry access is through the five [Huckleberry Gates](https://sierraattahoe.com/faq/). OSM does not show each gate, so the lines stay inside.
- [Uphill travel](https://sierraattahoe.com/policies/) is limited to early and late hours, so `liftAccessOnly` keeps every line on ground reached by lift, without a way up.
- The canopy images date from October and November 2019, before the 2021 Caldor Fire burned most of this map. Trees, and the ski lines that avoid them, are out of date.
- Every line and way up was tested against industrial, quarry, landfill, military and cliff features in OSM, private and closed ground there outside the ski area, major roads and railways, [Superfund sites](https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services/FAC_Superfund_Site_Boundaries_EPA_Public/FeatureServer/0), [mine features](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer), [military land](https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/MIRTA_Polygons_A_view/FeatureServer/0) and [tribal land](https://biamaps.geoplatform.gov/server/rest/services/DivLTR/BIA_AIAN_National_LAR/FeatureServer/0). None touches any of them.
- Checked on 31 December 2026. No water agency's closure map was found for this area, and forest closure orders in California have no public map layer, so check posted closures. Hike zones and cut-back lines still cover closed and private land. Public ownership alone does not prove access.
