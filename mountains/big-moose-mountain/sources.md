# Big Moose Mountain Ski Area · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, extract of 2026-12-27. Terrain flags have no field verification.

## References

- Lifts: <https://skibigmoose.com/>
- History: <https://skibigmoose.com/history-of-the-ski-area>
- Policy: <https://skibigmoose.com/uphill-%2F-backcountry>
- Cat: <https://skibigmoose.com/cat-skiing-in-maine>
- Map: <https://img1.wsimg.com/blobby/go/d9686d90-24b3-48b8-a200-b81ae5e14909/BigMooseMap_web%20%281%29.pdf>
- Osm: <https://overpass-api.de/api/interpreter>
- Worldcover: ESA WorldCover 2021 v200 · CC BY 4.0

## Terrain

USGS 3DEP 1 m lidar, 6 tiles: ME_WesternMtns_B24.

## Ski lines

- [ski-line-exclusions.json](ski-line-exclusions.json) keeps computed ski lines inside the ski area mapped in [OpenStreetMap](https://www.openstreetmap.org/way/379478843), or within 40 m of its runs and lifts. `liftAccessOnly` keeps them on ground that needs no climb. The [uphill policy](https://skibigmoose.com/uphill-%2F-backcountry), dated 2024–25, restricts climbs to the designated track.
- Without these limits, six of the eight new lines crossed private land. Only the Donaher Triple runs, so the one ski line stays on the lower mountain. The land is private with a deed restriction. PAD-US marks it as closed, while the state's [conserved lands layer](https://services1.arcgis.com/RbMX0mRVOFNTdLzd/arcgis/rest/services/Maine_Conserved_Lands_All/FeatureServer) says to contact the landowner. The line stays inside the mapped ski area, and this conflict is not settled.
- Land checked on 2026-12-31 against [USGS PAD-US 4.1](https://edits.nationalmap.gov/arcgis/rest/services/PAD-US/PAD_US_4_1/MapServer/0), [Maine conserved lands](https://services1.arcgis.com/RbMX0mRVOFNTdLzd/arcgis/rest/services/Maine_Conserved_Lands_All/FeatureServer) and Maine [source water areas](https://gis.maine.gov/mapservices/rest/services/dep/Water_Supply_Buffers_and_Source_Protection_Areas/MapServer). Here, private land means land outside the ski area that PAD-US does not list as public. The ski line does not leave the ski area.
- Also checked: [EPA Superfund boundaries](https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services/FAC_Superfund_Site_Boundaries_EPA_Public/FeatureServer/0), [USGS USMIN](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer) mines, [military sites](https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/MIRTA_Polygons_A_view/FeatureServer/0), [tribal land](https://biamaps.geoplatform.gov/server/rest/services/DivLTR/BIA_AIAN_National_LAR/MapServer/0), and closed or private areas, industrial land, quarries, landfills, military land and cliffs in OpenStreetMap. No ski line enters any of them.
- Not checked: the outline in OpenStreetMap is not a survey, and no official boundary file or parcel owner was compared. Orders for temporary, wildlife and forest closures can be missing. No rule on leaving the ski area was found. Hike zones and cut-back lines still cover the land around, and do not show access.
