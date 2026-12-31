# Cannon Mountain · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, extract of 2026-12-26. Terrain flags have no field verification.

## References

- Worldcover: ESA WorldCover 2021 v200 · CC BY 4.0
- Stations: <https://api.weather.gov/points/44.1567,-71.6986>
- Stations: <https://api.weather.gov/points/44.1773,-71.7019>
- Tram: <https://www.nhstateparks.org/find-parks-trails/cannon-mountain-aerial-tramway/>

## Terrain

USGS 3DEP 1 m lidar, 15 tiles: NH_CT_RiverNorthL6_P2_2015, NH_Umbagog_LiDAR_2016_D16, NH_Umbagog_QL1_2016, NY_NH_Gaps_D24.

## Ski lines

- [ski-line-exclusions.json](ski-line-exclusions.json) keeps computed ski lines inside the ski area mapped in [OpenStreetMap](https://www.openstreetmap.org/way/334259037), or within 40 m of its runs and lifts. `liftAccessOnly` keeps them on ground that needs no climb. [Cannon's uphill policy](https://www.cannonmt.com/policies) allows one route during lift hours.
- [RSA 225-A:24, V(g)](https://gc.nh.gov/rsa/html/XIX/225-A/225-A-mrg.htm) says that nobody shall “[s]ki or otherwise access terrain outside open and designated ski trails and slopes or beyond ski area boundaries without written permission”. No such permission was found. Inside the ski area, a computed line does not show that its woods are open.
- The ski area lies in Franconia Notch State Park. Without these limits, six of the 18 new lines climbed to forest or park land outside it, and four crossed up to 200 m of private land. Mittersill has marked areas where Bicknell's thrush is monitored, without a published ban on entry.
- Land checked on 2026-12-31 against [USGS PAD-US 4.1](https://edits.nationalmap.gov/arcgis/rest/services/PAD-US/PAD_US_4_1/MapServer/0), [NH GRANIT conservation land](https://nhgeodata.unh.edu/nhgeodata/rest/services/EC/Conservation/MapServer/0) and [National Forest ownership](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_BasicOwnership_01/MapServer/0). Here, private land means land outside the ski area that PAD-US does not list as public. No ski line leaves the ski area.
- Also checked: [EPA Superfund boundaries](https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services/FAC_Superfund_Site_Boundaries_EPA_Public/FeatureServer/0), [USGS USMIN](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer) mines, [military sites](https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/MIRTA_Polygons_A_view/FeatureServer/0), [tribal land](https://biamaps.geoplatform.gov/server/rest/services/DivLTR/BIA_AIAN_National_LAR/MapServer/0), and closed or private areas, industrial land, quarries, landfills, military land and cliffs in OpenStreetMap. No ski line enters any of them.
- Not checked: the outline in OpenStreetMap is not a survey, and no official boundary file or parcel owner was compared. Orders for temporary, wildlife and forest closures can be missing. Hike zones and cut-back lines still cover the land around, and do not show access.
