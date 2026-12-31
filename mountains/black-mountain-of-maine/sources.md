# Black Mountain of Maine · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, extract of 2026-12-26. Terrain flags have no field verification.

## References

- Boundary: <https://www.openstreetmap.org/relation/19733493>
- Osm: <https://download.geofabrik.de/north-america/us/maine/maine-261226.osm.pbf>
- Worldcover: ESA WorldCover 2021 v200 · CC BY 4.0
- Glades: <https://www.newenglandskidata.com/resorts/black-mountain-of-maine-me>
- Tours: <https://www.mahoosuc.org/backcountry-skiing>
- Uphill: <https://www.uphillnewengland.org/partner-mountains/black-mountain-of-maine>
- Nordic: <https://nensa.net/wp-content/uploads/2025/03/2025-EHSC-Team-Leaders-Information-Packet-3-2-update-1-final.pdf#page=8>

## Terrain

USGS 3DEP 1 m lidar, 4 tiles: ME_WesternMtns_B24.

## Ski lines

- [ski-line-exclusions.json](ski-line-exclusions.json) keeps computed ski lines inside the ski area mapped in [OpenStreetMap](https://www.openstreetmap.org/relation/19733493), or within 40 m of its runs and lifts. `liftAccessOnly` keeps them on ground that needs no climb. The [uphill policy](https://skiblackmountain.org/legal-policy-info) keeps climbs on the Osekare trail with five signed exits.
- Without these limits, four of the seven new lines crossed private land. Exits 3 and 4 lead to glades on land of the Mahoosuc Land Trust. The resort describes them, but the land is private, so no computed line goes there.
- Land checked on 2026-12-31 against [USGS PAD-US 4.1](https://edits.nationalmap.gov/arcgis/rest/services/PAD-US/PAD_US_4_1/MapServer/0), [Maine conserved lands](https://services1.arcgis.com/RbMX0mRVOFNTdLzd/arcgis/rest/services/Maine_Conserved_Lands_All/FeatureServer) and Maine [source water areas](https://gis.maine.gov/mapservices/rest/services/dep/Water_Supply_Buffers_and_Source_Protection_Areas/MapServer). Here, private land means land outside the ski area that PAD-US does not list as public. No ski line leaves the ski area.
- Also checked: [EPA Superfund boundaries](https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services/FAC_Superfund_Site_Boundaries_EPA_Public/FeatureServer/0), [USGS USMIN](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer) mines, [military sites](https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/MIRTA_Polygons_A_view/FeatureServer/0), [tribal land](https://biamaps.geoplatform.gov/server/rest/services/DivLTR/BIA_AIAN_National_LAR/MapServer/0), and closed or private areas, industrial land, quarries, landfills, military land and cliffs in OpenStreetMap. No ski line enters any of them.
- Not checked: the outline in OpenStreetMap is not a survey, and no official boundary file or parcel owner was compared. Orders for temporary, wildlife and forest closures can be missing. The text of the ski area boundary policy that the resort mentions was not found. Hike zones and cut-back lines still cover the land around, and do not show access.
