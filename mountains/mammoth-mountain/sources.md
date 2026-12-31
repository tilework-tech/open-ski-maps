# Mammoth Mountain · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, extract dated 2026-12-28.

- [Ski area boundary](https://www.openstreetmap.org/way/682231907). The four glades have explicit `gladed=yes` tags. No mapped piste has a positive lighting tag. Way 799071156 crosses the boundary and is omitted.
- Three point warnings use vertices of OSM cliff ways 1422222925, 1422223293 and 1422388230. They are outside the boundary and do not trace the extent of a cliff or indicate a descent.
- The seven lodge and station footprints are OSM buildings attributed to Mono County GIS. Canyon Lodge is tagged as a hotel, so its way is listed explicitly.
- [USGS 3DEP](https://www.usgs.gov/3d-elevation-program), public domain. The CA_SierraNevada_B22 survey covers the whole frame at 1 m. The largest elevation steps south of the resort agree with the cliff locations and the relief in the USGS 1/3 arc-second DEM. Terrain flags have no field verification.
- [NWS](https://www.weather.gov/disclaimer), public domain. Summit and base use Reno forecast grids. Mammoth Yosemite Airport (KMMH) provided history when the nearer summit stations lacked complete observations.

## Terrain parks

[Unbound](https://www.mammothmountain.com/on-the-mountain/unbound-terrain-parks) identifies Main Park, Forest Trail Park, South Park and Jibs & More as park runs. [Main Park Half Pipe](https://www.openstreetmap.org/way/87096650) has its own centerline alongside [Main Park](https://www.openstreetmap.org/way/87096654). All five lines match the 2026-12-29 OSM extract.

## Ski lines

- The search found 18 lines. `ski-line-exclusions.json` (ODbL) holds the land that no public layer lists as open, as rectangles of 20 m cells. Open land comes from [Forest Service ownership](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_BasicOwnership_01/MapServer/0), the Bureau of Land Management's [Surface Management Agency layer](https://gis.blm.gov/arcgis/rest/services/lands/BLM_Natl_SMA_LimitedScale/MapServer/1) and [PAD-US](https://services.arcgis.com/v01gqwM5QqNysAAi/arcgis/rest/services/PADUS_Public_Access/FeatureServer/0). The ski area mapped in OSM and 40 m around the runs and lifts stay open to the lines.
- The resort allows uphill travel [only on designated routes](https://www.mammothmountain.com/mountain/uphill-access), so `liftAccessOnly` keeps every line on ground reached by lift, without a way up.
- No official rule on leaving the ski area was found.
- A [Forest Service order](https://www.fs.usda.gov/r05/inyo/alerts/reds-meadow-road-reconstruction-project) closed Reds Meadow Road until 31 December 2026. Its map could not be read.
- Every line and way up was tested against industrial, quarry, landfill, military and cliff features in OSM, private and closed ground there outside the ski area, major roads and railways, [Superfund sites](https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services/FAC_Superfund_Site_Boundaries_EPA_Public/FeatureServer/0), [mine features](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer), [military land](https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/MIRTA_Polygons_A_view/FeatureServer/0) and [tribal land](https://biamaps.geoplatform.gov/server/rest/services/DivLTR/BIA_AIAN_National_LAR/FeatureServer/0). None touches any of them.
- Checked on 31 December 2026. No water agency's closure map was found for this area, and forest closure orders in California have no public map layer, so check posted closures. Hike zones and cut-back lines still cover closed and private land. Public ownership alone does not prove access.
