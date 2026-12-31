# Sugar Bowl Resort · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Reviewed on 2026-12-29.

- Checked OSM map extracts and gate nodes separately. No downhill way shared a gate node.
- [Resort report](https://www.sugarbowl.com/conditions_report). The report lists East Face twice. Use the lift group to match each status to East Face under Disney or Lincoln East Face under Lincoln. The lift list excludes Sugar Rush Tubing and nearby Donner Ski Ranch. Four freeride lines without a verified trail rating stay in Backcountry. The gate intersections on Little Drop and Mules Ear Drive are touring and Nordic ways.
- [USGS elevation](https://www.usgs.gov/3d-elevation-program), public domain. The USGS CA_SierraNevada_B22 1 m lidar survey covers the whole frame. Terrain and navigation estimates have no field verification.
- [National Weather Service](https://www.weather.gov/disclaimer), public domain. The summit forecast uses STO. Airport station KTRK supplies cloud observations.

## Ski lines

- The search found 18 lines. `ski-line-exclusions.json` (ODbL) holds everything outside the ski area mapped in OSM and 40 m around the runs and lifts, as rectangles of 20 m cells, so no line leaves it.
- Guests may leave [only through approved gates](https://www.sugarbowl.com/backcountry). OSM does not show the four gates and no open source for their positions was found, so the lines stay inside.
- [Uphill travel](https://www.sugarbowl.com/conditions) is allowed only on set routes, from 7 am to 7 pm with a pass, so `liftAccessOnly` keeps every line on ground reached by lift, without a way up.
- The railway and 30 m beside it are excluded.
- Every line and way up was tested against industrial, quarry, landfill, military and cliff features in OSM, private and closed ground there outside the ski area, major roads and railways, [Superfund sites](https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services/FAC_Superfund_Site_Boundaries_EPA_Public/FeatureServer/0), [mine features](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer), [military land](https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/MIRTA_Polygons_A_view/FeatureServer/0) and [tribal land](https://biamaps.geoplatform.gov/server/rest/services/DivLTR/BIA_AIAN_National_LAR/FeatureServer/0). None touches any of them.
- Checked on 31 December 2026. No water agency's closure map was found for this area, and forest closure orders in California have no public map layer, so check posted closures. Hike zones and cut-back lines still cover closed and private land. Public ownership alone does not prove access.
