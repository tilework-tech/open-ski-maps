# Deer Valley Resort · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, Overpass extract of 2026-12-29. Terrain flags and ski corridors have no field verification.

- The [Deer Valley boundary](https://www.openstreetmap.org/way/682241434) separates this map from [Park City](https://www.openstreetmap.org/way/918681867). The map omits the Jupiter Ridge and Jupiter Peak routes on the Park City side, the private Nelles Loop and the platter lift beyond the boundary near American Flag.
- The [mountain report](https://www.deervalley.com/explore-the-mountain/mountain-report) lists the East Village Gondola in stages. The mid-station entry matches the lower section. A partial trail opening leaves the status of the whole trail unknown.
- Some USGS catalog links were missing. The remaining [3DEP](https://www.usgs.gov/3d-elevation-program) 1 m lidar covers the full terrain. The depression near 40.6173, -111.4370 appears in both the 2018 survey and the USGS 10 m model.
- [NWS observations](https://api.weather.gov/stations/KHCR) come from Heber Valley Airport (KHCR).

## Ski lines and land

Checked on 2026-12-31 against the complete lines and their ways up.

- [ski-line-exclusions.json](ski-line-exclusions.json) limits the 18 computed ski lines. Private land inside the ski area is not marked as closed.
- The resort allows [no uphill travel](https://www.deervalley.com/explore-the-mountain/safety-and-conduct) and no entry through its roped boundary. The exclusions keep the lines inside the [ski area](https://www.openstreetmap.org/way/682241434), and `liftAccessOnly` leaves out every line that needs a climb.
- The exclusions also hold 80 m around the mine features of [USGS USMIN](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer); quarries, industrial land and areas without public access in OpenStreetMap; 55 m on each side of major roads.
- Hike zones and cut-back lines still cross excluded land. They describe terrain only.
