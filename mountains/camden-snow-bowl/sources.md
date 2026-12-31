# Camden Snow Bowl · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, extract of 2026-12-27. Terrain flags have no field verification.

## Review

The municipal site plan distinguishes the lodge south of rentals from maintenance and the tubing hill beside Double. OSM maps two conveyor alignments. Ski operations and tubing access are separate.

## References

- Boundary: <https://www.openstreetmap.org/way/1366642639>
- Worldcover: © ESA WorldCover project 2021 · Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium · CC BY 4.0
- Stations: <https://api.weather.gov/points/44.2126,-69.1506>
- Stations: <https://api.weather.gov/points/44.216,-69.134>
- Observations: <https://api.weather.gov/gridpoints/GYX/104,90/stations>
- Town: <https://camdensnowbowl.com/about/>
- Map: <https://camdensnowbowl.com/wp-content/uploads/2025/11/CamdenSnowBowlMSRP_2025_web.pdf#page=14>
- Trails: <https://camdensnowbowl.com/wp-content/uploads/2025/06/Camden-Trail-Map-8x10-2025_3.pdf>
- Report: <https://camdensnowbowl.com/current-conditions/>
- Uphill: <https://camdensnowbowl.com/winter-policies/>
- Sled: <https://camdensnowbowl.com/toboggan-chute/>

## Terrain

USGS 3DEP 1 m lidar, 6 tiles: ME_MidCoast_2021_B21.

## Ski lines

- [ski-line-exclusions.json](ski-line-exclusions.json) keeps computed ski lines inside the ski area mapped in [OpenStreetMap](https://www.openstreetmap.org/way/1366642639), or within 40 m of its runs and lifts. `liftAccessOnly` keeps them on ground that needs no climb. The [winter policies](https://camdensnowbowl.com/winter-policies/) allow climbs on the Kuller and Hosmer Brook trails.
- The Ragged Mountain Preserve of the Coastal Mountains Land Trust overlaps the mapped outline, and those parts are excluded. Without these limits, four of the seven new lines crossed private land. The Mirror Lake and Grassy Pond land around the drinking water supply lies outside. The state asks nobody to promote some of the water company's parcels without permission.
- Land checked on 2026-12-31 against [USGS PAD-US 4.1](https://edits.nationalmap.gov/arcgis/rest/services/PAD-US/PAD_US_4_1/MapServer/0), [Maine conserved lands](https://services1.arcgis.com/RbMX0mRVOFNTdLzd/arcgis/rest/services/Maine_Conserved_Lands_All/FeatureServer) and Maine [source water areas](https://gis.maine.gov/mapservices/rest/services/dep/Water_Supply_Buffers_and_Source_Protection_Areas/MapServer). Here, private land means land outside the ski area that PAD-US does not list as public. The ski line does not leave the ski area.
- Also checked: [EPA Superfund boundaries](https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services/FAC_Superfund_Site_Boundaries_EPA_Public/FeatureServer/0), [USGS USMIN](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer) mines, [military sites](https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/MIRTA_Polygons_A_view/FeatureServer/0), [tribal land](https://biamaps.geoplatform.gov/server/rest/services/DivLTR/BIA_AIAN_National_LAR/MapServer/0), and closed or private areas, industrial land, quarries, landfills, military land and cliffs in OpenStreetMap. No ski line enters any of them.
- Not checked: the outline in OpenStreetMap is not a survey, and no official boundary file or parcel owner was compared. Orders for temporary, wildlife and forest closures can be missing. No rule on leaving the ski area and no rule of the water company on entry were found. Hike zones and cut-back lines still cover the land around, and do not show access.
