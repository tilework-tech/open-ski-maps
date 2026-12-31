# Mount Rose Ski Tahoe

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, 30 December 2026.

- The [industrial parcel](https://www.openstreetmap.org/way/534160529) south of the map center intersected a ski line from the first search. Its outline in [ski-line-exclusions.json](ski-line-exclusions.json) keeps ski lines off that ground on rebuilds.
- The [park guide](https://skirose.com/parks/) confirms the Badlands name for the [mapped snow park](https://www.openstreetmap.org/way/662529031). The [daily report](https://skirose.com/snow-report/) calls it Badlands Park. Grooming icons alone do not establish that a run is open.
- The map keeps [Six Gun](https://www.openstreetmap.org/way/534348139) at Mount Rose. The identically named [Sky Tavern run](https://www.openstreetmap.org/way/1211522972) is outside this resort.

## Ski lines

- The search found 18 lines. `ski-line-exclusions.json` (ODbL) holds the land that no public layer lists as open, as rectangles of 20 m cells. Open land comes from [Forest Service ownership](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_BasicOwnership_01/MapServer/0), the Bureau of Land Management's [Surface Management Agency layer](https://gis.blm.gov/arcgis/rest/services/lands/BLM_Natl_SMA_LimitedScale/MapServer/1) and [PAD-US](https://services.arcgis.com/v01gqwM5QqNysAAi/arcgis/rest/services/PADUS_Public_Access/FeatureServer/0). The ski area mapped in OSM and 40 m around the runs and lifts stay open to the lines.
- The resort allows [no uphill traffic](https://skirose.com/mountain-safety/) at any time, so `liftAccessOnly` keeps every line on ground reached by lift, without a way up. It lets skiers leave the ski area at their own risk and names two exits off the South Rim. OSM does not show them.
- No line crosses the Mount Rose Highway.
- Every line and way up was tested against industrial, quarry, landfill, military and cliff features in OSM, private and closed ground there outside the ski area, major roads and railways, [Superfund sites](https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services/FAC_Superfund_Site_Boundaries_EPA_Public/FeatureServer/0), [mine features](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer), [military land](https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/MIRTA_Polygons_A_view/FeatureServer/0) and [tribal land](https://biamaps.geoplatform.gov/server/rest/services/DivLTR/BIA_AIAN_National_LAR/FeatureServer/0). None touches any of them.
- Checked on 31 December 2026. No water agency's closure map was found for this area, and forest closure orders in California have no public map layer, so check posted closures. Hike zones and cut-back lines still cover closed and private land. Public ownership alone does not prove access.
