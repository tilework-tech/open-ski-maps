# Mountain High · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Overpass extract of 2026-12-30.

- The map covers the West and East resorts, which are separate hills. The `bbox` in the config joins them. The North Resort is left out. OpenStreetMap tags its only chairlift as [abandoned](https://www.openstreetmap.org/way/258016666), and [Wikipedia](https://en.wikipedia.org/wiki/Mountain_High) describes a ski school, tubing and snow play area.
- The [Competition](https://www.openstreetmap.org/way/236761766) and [Easy Rider](https://www.openstreetmap.org/way/258013842) chairs carry the same tag and are left out.
- The café at the East Resort is spelled Angles Crest Cafe in [OpenStreetMap](https://www.openstreetmap.org/node/10733476733). The map uses the spelling of the Angeles Crest Highway beside it.
- USGS 3DEP 1 m lidar (CA_LosAngeles_B23) covers the map except for a sliver at the edge.
- `ski-line-exclusions.json` keeps ski lines off a small [fenced parcel](https://www.openstreetmap.org/way/178914116). The ski lines have no field verification and imply no right of access.
- The website's robots.txt disallows all programs, so the map uses nothing from it and shows no live status.

## Ski lines

- The search found 18 lines. `ski-line-exclusions.json` (ODbL) holds the land that no public layer lists as open, as rectangles of 20 m cells. Open land comes from [Forest Service ownership](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_BasicOwnership_01/MapServer/0), the Bureau of Land Management's [Surface Management Agency layer](https://gis.blm.gov/arcgis/rest/services/lands/BLM_Natl_SMA_LimitedScale/MapServer/1) and [PAD-US](https://services.arcgis.com/v01gqwM5QqNysAAi/arcgis/rest/services/PADUS_Public_Access/FeatureServer/0). OSM has no outline of the ski area. No line crosses the Angeles Crest Highway.
- The website bars programs, so no resort rule on uphill travel or on leaving the ski area is cited here. As a precaution, `liftAccessOnly` keeps every line on ground reached by lift, without a way up.
- The 2024 Bridge Fire perimeter covers about 95% of this map. Its closure [ended on 20 June 2025](https://fs.usda.gov/r05/angeles/alerts/bridge-fire-area-closure-terminated). The canopy images are from September 2018, so trees, and the ski lines that avoid them, may be out of date.
- Every line and way up was tested against industrial, quarry, landfill, military and cliff features in OSM, private and closed ground there outside the ski area, major roads and railways, [Superfund sites](https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services/FAC_Superfund_Site_Boundaries_EPA_Public/FeatureServer/0), [mine features](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer), [military land](https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/MIRTA_Polygons_A_view/FeatureServer/0) and [tribal land](https://biamaps.geoplatform.gov/server/rest/services/DivLTR/BIA_AIAN_National_LAR/FeatureServer/0). None touches any of them.
- Checked on 31 December 2026. No water agency's closure map was found for this area, and forest closure orders in California have no public map layer, so check posted closures. Hike zones and cut-back lines still cover closed and private land. Public ownership alone does not prove access.
