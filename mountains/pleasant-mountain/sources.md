# Pleasant Mountain · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, extract of 2026-12-26. Terrain flags have no field verification.

## References

- Boundary: <https://www.openstreetmap.org/way/1228623824>
- Osm: <https://download.geofabrik.de/north-america/us/maine/maine-261226.osm.pbf>
- Worldcover: ESA WorldCover 2021 v200 · CC BY 4.0
- Lifts: <https://liftblog.com/shawnee-peak-me/>
- Trails: <https://www.lelt.org/pleasant-mountain>
- Glades: <https://www.visit-maine.com/westernlakesmountains/ski-areas/>
- Lift · inventory: <https://www.skiresort.com/en/ski-resort/pleasant-mountain/ski-lifts/>

## Terrain

USGS 3DEP 1 m lidar, 9 tiles: ME_SouthCentral_B22, ME_WesternMtns_B24.

## Ski lines

- [ski-line-exclusions.json](ski-line-exclusions.json) keeps computed ski lines inside the ski area mapped in [OpenStreetMap](https://www.openstreetmap.org/way/1228623824), or within 40 m of its runs and lifts. `liftAccessOnly` keeps them on ground that needs no climb. The [uphill policy](https://www.pleasantmountain.com/winter-activities/uphill-skiing) allows one route and bans hiking and snowshoes.
- Without these limits, four of the five new lines crossed private land, one of them land of the Loon Echo Land Trust. Trust land inside the mapped outline is excluded too.
- Land checked on 2026-12-31 against [USGS PAD-US 4.1](https://edits.nationalmap.gov/arcgis/rest/services/PAD-US/PAD_US_4_1/MapServer/0), [Maine conserved lands](https://services1.arcgis.com/RbMX0mRVOFNTdLzd/arcgis/rest/services/Maine_Conserved_Lands_All/FeatureServer) and Maine [source water areas](https://gis.maine.gov/mapservices/rest/services/dep/Water_Supply_Buffers_and_Source_Protection_Areas/MapServer). Here, private land means land outside the ski area that PAD-US does not list as public. The ski line does not leave the ski area.
- Also checked: [EPA Superfund boundaries](https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services/FAC_Superfund_Site_Boundaries_EPA_Public/FeatureServer/0), [USGS USMIN](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer) mines, [military sites](https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/MIRTA_Polygons_A_view/FeatureServer/0), [tribal land](https://biamaps.geoplatform.gov/server/rest/services/DivLTR/BIA_AIAN_National_LAR/MapServer/0), and closed or private areas, industrial land, quarries, landfills, military land and cliffs in OpenStreetMap. No ski line enters any of them.
- Not checked: the outline in OpenStreetMap is not a survey, and no official boundary file or parcel owner was compared. Orders for temporary, wildlife and forest closures can be missing. Hike zones and cut-back lines still cover the land around, and do not show access.
