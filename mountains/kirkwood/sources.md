# Kirkwood Mountain Resort · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Reviewed on 2026-12-29.

- Checked OSM map extracts and gate nodes separately. No downhill way shared a gate node.
- [Resort report](https://www.kirkwood.com/the-mountain/mountain-conditions/terrain-and-lift-status.aspx). The numbers in the lift report distinguish the public and school carpets. Vista T-bar has no row in the report and stays unreported. Timber Creek and Red Cliffs are skier facilities. The map excludes residential lodges. The steep cliff west of the lifts also appears in the 2019 Eldorado survey and the USGS 10 m DEM.
- [USGS elevation](https://www.usgs.gov/3d-elevation-program), public domain. The USGS CA_SierraNevada_B22 1 m lidar survey covers the whole frame. Terrain and navigation estimates have no field verification.
- [National Weather Service](https://www.weather.gov/disclaimer), public domain. The summit forecast uses STO. Airport station KTVL supplies cloud observations.

## Ski lines

- The search found 18 lines. `ski-line-exclusions.json` (ODbL) holds everything outside the ski area mapped in OSM and 40 m around the runs and lifts, as rectangles of 20 m cells, so no line leaves it.
- Kirkwood allows exits [only through designated gates](https://www.kirkwood.com/the-mountain/about-the-mountain/safety/our-multi-use-mountain). OSM does not show them, so the lines stay inside.
- [Uphill travel](https://www.kirkwood.com/the-mountain/about-the-mountain/safety/our-multi-use-mountain/uphill-access-policy.aspx) is banned while the lifts run, so `liftAccessOnly` keeps every line on ground reached by lift, without a way up.
- Every line and way up was tested against industrial, quarry, landfill, military and cliff features in OSM, private and closed ground there outside the ski area, major roads and railways, [Superfund sites](https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services/FAC_Superfund_Site_Boundaries_EPA_Public/FeatureServer/0), [mine features](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer), [military land](https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/MIRTA_Polygons_A_view/FeatureServer/0) and [tribal land](https://biamaps.geoplatform.gov/server/rest/services/DivLTR/BIA_AIAN_National_LAR/FeatureServer/0). None touches any of them.
- Checked on 31 December 2026. No water agency's closure map was found for this area, and forest closure orders in California have no public map layer, so check posted closures. Hike zones and cut-back lines still cover closed and private land. Public ownership alone does not prove access.
