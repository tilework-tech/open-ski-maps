# Sunday River · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, extract of 2026-12-26. Terrain flags have no field verification.

## References

- Boundary: <https://www.openstreetmap.org/relation/14637842>
- Osm: <https://download.geofabrik.de/north-america/us/maine/maine-261226.osm.pbf>
- NightWays: <https://www.openstreetmap.org/way/199387847>
- NightWays: <https://www.openstreetmap.org/way/199387853>
- NightWays: <https://www.openstreetmap.org/way/199387859>
- NightWays: <https://www.openstreetmap.org/way/199387861>
- NightWays: <https://www.openstreetmap.org/way/199387863>
- NightWays: <https://www.openstreetmap.org/way/199387864>
- NightWays: <https://www.openstreetmap.org/way/199387867>
- NightWays: <https://www.openstreetmap.org/way/1497470018>
- NightWays: <https://www.openstreetmap.org/way/1497470023>
- Worldcover: ESA WorldCover 2021 v200 · CC BY 4.0
- Parks: <https://mainelyskiing.com/sunday-river-guide/>
- Connectors: OSM ways 1147458549 and 1147458550 continue way 1071079552 north of the Merrill Hill boundary.
- Uphill: <https://snocountry.com/snow-report/maine/sunday-river/>
- Uphill: <https://mainelyskiing.com/sunday-river-guide/>
- Lift · types: <https://www.skiresort.com/en/ski-resort/sunday-river/ski-lifts/>
- Lift · 181218173: <https://liftblog.com/2015/06/03/lift-profile-sunday-rivers-chondola/>
- Lift · 198546884: <https://liftblog.com/jordan-8-sunday-river-me/>
- Lift · 1146791995: <https://liftblog.com/2023/02/16/bubble-six-pack-coming-to-sunday-rivers-barker-mountain/>
- Lift · 198546886: <https://www.newenglandskihistory.com/skiareaexpansions/Maine/sundayriver/jordanbowl.php>
- Lift · 715995010: <https://liftblog.com/t-bar-sunday-river-maine/>

## Terrain

USGS 3DEP 1 m lidar, 4 tiles: ME_WesternMtns_B24.

## Ski lines

- [ski-line-exclusions.json](ski-line-exclusions.json) keeps computed ski lines inside the ski area mapped in [OpenStreetMap](https://www.openstreetmap.org/relation/14637842), or within 40 m of its runs and lifts. `liftAccessOnly` keeps them on ground that needs no climb. The [resort policies](https://www.sundayriver.com/policies-and-safety/resort-policies) allow skiing anywhere inside the boundary except closed terrain, and climbs on the routes in the daily report.
- The Bingham Community Forest, around the former water supply of Bethel at Chapman Brook, lies behind Barker Mountain. Its [management plan](https://bethelmaine.org/uploads/bingham-management-plan-11-14-12.pdf) of 2012 calls the ski trails down the back side of Sunday River unauthorized use. All of it is excluded, including the few hectares at the top of Barker Mountain that overlap the ski area, where the resort leases 9.4 acres. Without these limits, two of the 14 new lines crossed private land.
- Land checked on 2026-12-31 against [USGS PAD-US 4.1](https://edits.nationalmap.gov/arcgis/rest/services/PAD-US/PAD_US_4_1/MapServer/0), [Maine conserved lands](https://services1.arcgis.com/RbMX0mRVOFNTdLzd/arcgis/rest/services/Maine_Conserved_Lands_All/FeatureServer) and Maine [source water areas](https://gis.maine.gov/mapservices/rest/services/dep/Water_Supply_Buffers_and_Source_Protection_Areas/MapServer). Here, private land means land outside the ski area that PAD-US does not list as public. No ski line leaves the ski area.
- Also checked: [EPA Superfund boundaries](https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services/FAC_Superfund_Site_Boundaries_EPA_Public/FeatureServer/0), [USGS USMIN](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer) mines, [military sites](https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/MIRTA_Polygons_A_view/FeatureServer/0), [tribal land](https://biamaps.geoplatform.gov/server/rest/services/DivLTR/BIA_AIAN_National_LAR/MapServer/0), and closed or private areas, industrial land, quarries, landfills, military land and cliffs in OpenStreetMap. No ski line enters any of them.
- Not checked: the outline in OpenStreetMap is not a survey, and no official boundary file or parcel owner was compared. Orders for temporary, wildlife and forest closures can be missing. Rules for the other land of the Bethel Water District were not found. Hike zones and cut-back lines still cover the land around, and do not show access.
