# Powder Mountain Ski Resort · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, Overpass extract of 2026-12-29. Terrain flags and ski corridors have no field verification.

- The [mapped boundary](https://www.openstreetmap.org/way/1124250244) includes private terrain. The map excludes lifts marked private and runs listed only in the [Powder Haven report](https://powdermountain.com/powderhaven-conditions). A computed ski line does not establish access.
- The [public report](https://powdermountain.com/conditions) uses similar headings for lifts and terrain. Only lift rows supply lift status. The [resort guide](https://powdermountain.com/first-day-at-powder-mountain-guide) identifies Timberline, Sundown and Hidden Lake lodges.
- [USGS 3DEP](https://www.usgs.gov/3d-elevation-program) 1 m lidar covers the terrain. [NWS observations](https://api.weather.gov/stations/KOGD) come from Ogden–Hinckley Airport (KOGD).
- [Night skiing](https://powdermountain.com/night-skiing) is offered at Sundown. The report lists Sun Tunnel, but there is no verified alignment for the new carpet. The map omits the former Tiger tow.

## Ski lines and land

Checked on 2026-12-31 against the complete lines and their ways up.

- [ski-line-exclusions.json](ski-line-exclusions.json) limits the 18 computed ski lines. Private land inside the ski area is not marked as closed.
- The resort [forbids leaving its boundary](https://powdermountain.cdn.prismic.io/powdermountain/aQI6xrpReVYa3zaK_PowderMountainBoundaryAndAvalancheClosurePolicy.pdf), so the exclusions keep the lines inside the [ski area](https://www.openstreetmap.org/way/1124250244). They also keep them away from the private Powder Haven lifts and runs. No official outline of that terrain was found, so the limit is drawn about 100 m around those lifts and runs.
- Middle Fork Wildlife Management Area, closed from January 1 to the second Saturday in April, comes from [Utah wildlife properties](https://services.arcgis.com/ZzrwjTRez6FJiOq4/arcgis/rest/services/ULTRA_Properties_2_view/FeatureServer/0).
- The exclusions also hold 80 m around the mine features of [USGS USMIN](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer); areas without public access and cliffs in OpenStreetMap.
- Areas from state and local layers, and areas without an official outline, are stored as cells of a 50 m review grid, so their edges reach up to 50 m too far. No outline from those layers is copied.
- Hike zones and cut-back lines still cross excluded land. They describe terrain only.
