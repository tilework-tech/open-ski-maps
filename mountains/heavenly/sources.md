# Heavenly · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, Overpass extract of 2026-12-29. Terrain flags have no field verification.

## References

Read on 2026-12-29, for facts only:

- Boundary: <https://www.openstreetmap.org/relation/12152028>
- Backcountry only through designated gates: <https://www.skiheavenly.com/the-mountain/about-the-mountain/safety/our-multi-use-mountain.aspx>
- Fire Break, Stateline and Raleys gates: <https://thelocalbeta.blogspot.com/2011/10/how-to-ski-fire-break-and-not-look-like.html>
- Seats of the Boulder and World Cup chairs: <https://www.skiheavenly.com/the-mountain/mountain-conditions/terrain-and-lift-status.aspx>
- Avalanche forecast: <https://www.sierraavalanchecenter.org/>

## Reviewed

- Six gates come from OpenStreetMap, by node ID. OpenStreetMap tags each as a ski gate to ungroomed backcountry. Five are at or within 110 m of the mapped boundary. Raleys Gate is 250 m outside it, in ground that the mapped boundary leaves out.
- The Tubing Hill carpet is left out.
- Restaurants on the streets of South Lake Tahoe are left out. Those on the mountain stay.
- The resort lies in California and Nevada. The explorer lists it under California, the first state named.

## Terrain

USGS 3DEP 1 m lidar covers the whole map: CA_SierraNevada_B22, NV_WestCentral_EarthMRI_2020_D20 and NV_USFSR4_D23. A scan of the grid found no spikes, false steps or lake pits.

## Live status

The report page holds the data for its own scripts, as on the other sites of Vail Resorts.

## Ski lines

- The search found 18 lines. `ski-line-exclusions.json` (ODbL) holds the land that no public layer lists as open, as rectangles of 20 m cells. Open land comes from [Forest Service ownership](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_BasicOwnership_01/MapServer/0), the Bureau of Land Management's [Surface Management Agency layer](https://gis.blm.gov/arcgis/rest/services/lands/BLM_Natl_SMA_LimitedScale/MapServer/1) and [PAD-US](https://services.arcgis.com/v01gqwM5QqNysAAi/arcgis/rest/services/PADUS_Public_Access/FeatureServer/0). The ski area mapped in OSM and 40 m around the runs and lifts stay open to the lines.
- Heavenly allows exits [only through designated gates](https://www.skiheavenly.com/the-mountain/about-the-mountain/safety/our-multi-use-mountain.aspx). Lines leave the mapped ski area only within 150 m of one of the six gates on the map. Strips along the edge of the ski area close the other places where a line left it.
- [Uphill travel](https://www.skiheavenly.com/the-mountain/about-the-mountain/safety/our-multi-use-mountain.aspx) is limited to the night, so `liftAccessOnly` keeps every line on ground reached by lift, without a way up.
- In Nevada the Bureau of Land Management layer still lists some forest as private. Forest Service ownership and PAD-US agree that it is public, so it stays open to the lines.
- Every line and way up was tested against industrial, quarry, landfill, military and cliff features in OSM, private and closed ground there outside the ski area, major roads and railways, [Superfund sites](https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services/FAC_Superfund_Site_Boundaries_EPA_Public/FeatureServer/0), [mine features](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer), [military land](https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/MIRTA_Polygons_A_view/FeatureServer/0) and [tribal land](https://biamaps.geoplatform.gov/server/rest/services/DivLTR/BIA_AIAN_National_LAR/FeatureServer/0). None touches any of them.
- Checked on 31 December 2026. No water agency's closure map was found for this area, and forest closure orders in California have no public map layer, so check posted closures. Hike zones and cut-back lines still cover closed and private land. Public ownership alone does not prove access.
