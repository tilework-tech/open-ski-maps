# Northstar California · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Reviewed on 2026-12-29.

- Checked OSM map extracts and gate nodes separately. No downhill way shared a gate node.
- [Resort report](https://www.northstarcalifornia.com/the-mountain/mountain-conditions/terrain-and-lift-status.aspx). The Big Easy is a quad. The unnamed, parallel village conveyors do not match the [mid-mountain beginner area](https://northstarcalifornia.zendesk.com/hc/en-us/articles/39594886858139-Do-you-have-a-magic-carpet-available-for-beginners-and-where-is-it-located) and are excluded. The older carpet names in OSM have no verified individual matches to the report. Great Bear and Timber Creek are accommodations.
- [USGS elevation](https://www.usgs.gov/3d-elevation-program), public domain. The USGS CA_SierraNevada_B22 1 m lidar survey covers the whole frame. Terrain and navigation estimates have no field verification.
- [National Weather Service](https://www.weather.gov/disclaimer), public domain. The summit forecast uses REV. Airport station KTRK supplies cloud observations.

## Ski lines

- The search found 18 lines. `ski-line-exclusions.json` (ODbL) holds everything outside the ski area mapped in OSM and 40 m around the runs and lifts, as rectangles of 20 m cells, so no line leaves it.
- Northstar says that it has a [closed boundary](https://www.northstarcalifornia.com/the-mountain/about-the-mountain/safety/safety-in-the-snow.aspx) without backcountry gates, and that leaving through a rope line is trespassing. No current rule on uphill travel was found. With a closed boundary there is nothing to climb to, so `liftAccessOnly` keeps every line on ground reached by lift, without a way up.
- Every line and way up was tested against industrial, quarry, landfill, military and cliff features in OSM, private and closed ground there outside the ski area, major roads and railways, [Superfund sites](https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services/FAC_Superfund_Site_Boundaries_EPA_Public/FeatureServer/0), [mine features](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer), [military land](https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/MIRTA_Polygons_A_view/FeatureServer/0) and [tribal land](https://biamaps.geoplatform.gov/server/rest/services/DivLTR/BIA_AIAN_National_LAR/FeatureServer/0). None touches any of them.
- Checked on 31 December 2026. No water agency's closure map was found for this area, and forest closure orders in California have no public map layer, so check posted closures. Hike zones and cut-back lines still cover closed and private land. Public ownership alone does not prove access.
