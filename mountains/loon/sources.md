# Loon Mountain · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, extract of 2026-12-26. Terrain flags have no field verification.

## References

- Worldcover: ESA WorldCover 2021 v200 · CC BY 4.0
- Stations: <https://api.weather.gov/points/44.0349,-71.6207>
- Stations: <https://api.weather.gov/points/44.0553,-71.6351>
- Retired: <https://unofficialnetworks.com/2026/08/16/loon-little-sister-retirement/>
- Transfer: <https://liftblog.com/tag/loon-mountain/page/4/>
- Bubble: <https://www.engelberth.com/loon-mountain-resorts-kancamagus-8-grand-opening/>

## Terrain

USGS 3DEP 1 m lidar, 9 tiles: NH_Umbagog_LiDAR_2016_D16, NH_Umbagog_QL1_2016, NY_NH_Gaps_D24.

## Terrain parks

The [Loon guide](https://www.loonmtn.com/parks) identifies the parks on Springboard, Loon Mountain Park, Little Sister and Lil' Stash. Progression shares Little Sister trail and lacks a distinct mapped line. The four lines match the 2026-12-29 OSM extract.

## Ski lines

- [ski-line-exclusions.json](ski-line-exclusions.json) keeps computed ski lines inside the ski area mapped in [OpenStreetMap](https://www.openstreetmap.org/way/334246239), or within 40 m of its runs and lifts. `liftAccessOnly` keeps them on ground that needs no climb. [Loon's uphill policy](https://www.loonmtn.com/policies/uphill-access) allows two designated routes. Its [safety page](https://www.loonmtn.com/policies/safety) asks guests to stay inside the boundary.
- [RSA 225-A:24, V(g)](https://gc.nh.gov/rsa/html/XIX/225-A/225-A-mrg.htm) says that nobody shall “[s]ki or otherwise access terrain outside open and designated ski trails and slopes or beyond ski area boundaries without written permission”. No such permission was found. Inside the ski area, a computed line does not show that its woods are open.
- Most of the ski area is National Forest land. [Loon Pond](https://www.openstreetmap.org/way/51249154), just south of the ski area, was a water source of the town of Lincoln when a [federal court ruled on it in 1995](https://www.nhd.uscourts.gov/sites/default/files/Opinions/95/95PB044.pdf). The ground that drains to it inside the ski area is excluded too, as computed from this map's elevation. The nearest ski line stays about 160 m away from that ground.
- Land checked on 2026-12-31 against [USGS PAD-US 4.1](https://edits.nationalmap.gov/arcgis/rest/services/PAD-US/PAD_US_4_1/MapServer/0), [NH GRANIT conservation land](https://nhgeodata.unh.edu/nhgeodata/rest/services/EC/Conservation/MapServer/0) and [National Forest ownership](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_BasicOwnership_01/MapServer/0). Here, private land means land outside the ski area that PAD-US does not list as public. No ski line leaves the ski area.
- Also checked: [EPA Superfund boundaries](https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services/FAC_Superfund_Site_Boundaries_EPA_Public/FeatureServer/0), [USGS USMIN](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer) mines, [military sites](https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/MIRTA_Polygons_A_view/FeatureServer/0), [tribal land](https://biamaps.geoplatform.gov/server/rest/services/DivLTR/BIA_AIAN_National_LAR/MapServer/0), and closed or private areas, industrial land, quarries, landfills, military land and cliffs in OpenStreetMap. No ski line enters any of them.
- Not checked: the outline in OpenStreetMap is not a survey, and no official boundary file or parcel owner was compared. Orders for temporary, wildlife and forest closures can be missing. Current use of Loon Pond and any town rule on entry were not found. Hike zones and cut-back lines still cover the land around, and do not show access.
