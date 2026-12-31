# Saddleback Mountain · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, extract of 2026-12-26. Terrain flags have no field verification.

## References

- Nest: <https://www.pressherald.com/2026/03/09/at-saddlebacks-the-nest-architecture-opens-up-to-nature/>
- Worldcover: ESA WorldCover 2021 v200 · CC BY 4.0
- Stations: <https://api.weather.gov/points/44.9365,-70.5046>
- Stations: <https://api.weather.gov/points/44.9461,-70.5272>
- Architecture: <https://pcconstruction.com/projects/nest-at-saddleback/>
- Quad: <https://liftblog.com/kennebago-saddleback-me/>

## Terrain

USGS 3DEP 1 m lidar, 8 tiles: ME_WesternMtns_B24, ME_Western_ME_LiDAR_2016_B16, NH_Umbagog_LiDAR_2016_D16.

## Ski lines

- [ski-line-exclusions.json](ski-line-exclusions.json) keeps computed ski lines inside the ski area mapped in [OpenStreetMap](https://www.openstreetmap.org/way/255571392), or within 40 m of its runs and lifts. `liftAccessOnly` keeps them on ground that needs no climb. The resort has [one uphill route](https://www.saddlebackmaine.com/uphill-day-tickets/), beside Hudson Highway and Tri-Color.
- Without these limits, ten of the 14 new lines crossed private land. The Appalachian Trail corridor on the ridge is excluded, also where it overlaps the mapped outline. The Navy survival school at Redington lies about 2 km outside. The [trail map](https://www.saddlebackmaine.com/wp-content/uploads/2026/12/SDLBK_TrailMap_2027_v4_compressed.pdf) lets skiers into the woods only from an open trail.
- Land checked on 2026-12-31 against [USGS PAD-US 4.1](https://edits.nationalmap.gov/arcgis/rest/services/PAD-US/PAD_US_4_1/MapServer/0), [Maine conserved lands](https://services1.arcgis.com/RbMX0mRVOFNTdLzd/arcgis/rest/services/Maine_Conserved_Lands_All/FeatureServer) and Maine [source water areas](https://gis.maine.gov/mapservices/rest/services/dep/Water_Supply_Buffers_and_Source_Protection_Areas/MapServer). Here, private land means land outside the ski area that PAD-US does not list as public. No ski line leaves the ski area.
- Also checked: [EPA Superfund boundaries](https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services/FAC_Superfund_Site_Boundaries_EPA_Public/FeatureServer/0), [USGS USMIN](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer) mines, [military sites](https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/MIRTA_Polygons_A_view/FeatureServer/0), [tribal land](https://biamaps.geoplatform.gov/server/rest/services/DivLTR/BIA_AIAN_National_LAR/MapServer/0), and closed or private areas, industrial land, quarries, landfills, military land and cliffs in OpenStreetMap. No ski line enters any of them.
- Not checked: the outline in OpenStreetMap is not a survey, and no official boundary file or parcel owner was compared. Orders for temporary, wildlife and forest closures can be missing. No published rule on leaving the ski area was found. Hike zones and cut-back lines still cover the land around, and do not show access.
