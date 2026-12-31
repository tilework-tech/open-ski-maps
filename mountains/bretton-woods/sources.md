# Bretton Woods · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, extract of 2026-12-26. Terrain flags have no field verification.

## References

- Boundary: <https://www.openstreetmap.org/way/334259249>
- Osm: <https://download.geofabrik.de/north-america/us/new-hampshire/new-hampshire-261226.osm.pbf>
- NightWays: <https://www.openstreetmap.org/way/258216794>
- NightWays: <https://www.openstreetmap.org/way/259583621>
- Worldcover: ESA WorldCover 2021 v200 · CC BY 4.0
- Uphill: <https://snocountry.com/snow-report/new-hampshire/bretton-woods/>
- Lift · types: <https://www.skiresort.com/en/ski-resort/bretton-woods/ski-lifts/>
- Lift · 207260257: <https://www.skinh.com/news/grand-opening-of-beqii-chairlift>
- Lift · 766575397: <https://www.visitwhitemountains.com/listing/bretton-woods-skyway-gondola/733/>

## Terrain

USGS 3DEP 1 m lidar, 6 tiles: NH_CT_RiverNorthL6_P2_2015, NH_Umbagog_LiDAR_2016_D16.

## Ski lines

- [ski-line-exclusions.json](ski-line-exclusions.json) keeps computed ski lines inside the ski area mapped in [OpenStreetMap](https://www.openstreetmap.org/way/334259249), or within 40 m of its runs and lifts. `liftAccessOnly` keeps them on ground that needs no climb. The [uphill policy](https://www.brettonwoods.com/experiences/alpine-ski/uphill-travel/) allows one route, on Range View and Outer Bounds.
- [RSA 225-A:24, V(g)](https://gc.nh.gov/rsa/html/XIX/225-A/225-A-mrg.htm) says that nobody shall “[s]ki or otherwise access terrain outside open and designated ski trails and slopes or beyond ski area boundaries without written permission”. No such permission was found. Inside the ski area, a computed line does not show that its woods are open.
- An [industrial site](https://www.openstreetmap.org/way/1295049906) beside the ski area has its own ring. Without these limits, two of the five new lines crossed up to 1.2 km of private land, on the way up or down.
- Land checked on 2026-12-31 against [USGS PAD-US 4.1](https://edits.nationalmap.gov/arcgis/rest/services/PAD-US/PAD_US_4_1/MapServer/0), [NH GRANIT conservation land](https://nhgeodata.unh.edu/nhgeodata/rest/services/EC/Conservation/MapServer/0) and [National Forest ownership](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_BasicOwnership_01/MapServer/0). Here, private land means land outside the ski area that PAD-US does not list as public. No ski line leaves the ski area.
- Also checked: [EPA Superfund boundaries](https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services/FAC_Superfund_Site_Boundaries_EPA_Public/FeatureServer/0), [USGS USMIN](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer) mines, [military sites](https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/MIRTA_Polygons_A_view/FeatureServer/0), [tribal land](https://biamaps.geoplatform.gov/server/rest/services/DivLTR/BIA_AIAN_National_LAR/MapServer/0), and closed or private areas, industrial land, quarries, landfills, military land and cliffs in OpenStreetMap. No ski line enters any of them.
- Not checked: the outline in OpenStreetMap is not a survey, and no official boundary file or parcel owner was compared. Orders for temporary, wildlife and forest closures can be missing. Hike zones and cut-back lines still cover the land around, and do not show access.
