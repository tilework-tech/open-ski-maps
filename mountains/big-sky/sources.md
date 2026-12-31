# Big Sky Resort · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, Overpass extract of 2026-12-29. Terrain flags and ski corridors have no field verification.

- The [Big Sky boundary](https://www.openstreetmap.org/way/1254863688) meets the [Yellowstone Club](https://www.openstreetmap.org/way/1461424414). The short link between them, way 1461424417, is excluded from the resort runs.
- The [Lone Peak Tram](https://www.openstreetmap.org/way/1208615972) starts near the upper Explorer Gondola terminal. [Big Sky’s lift details](https://www.bigskyresort.com/mountain-info) give 75 passengers and a four-minute ride. Both mapped sections of Explorer share one name in the [conditions report](https://www.bigskyresort.com/current-conditions).
- [USGS 3DEP](https://www.usgs.gov/3d-elevation-program) 1 m lidar covers the terrain. The steep step northeast of the ski area near 45.3298, -111.3689 also appears in the USGS 10 m model. The map keeps the original lidar.
- [NWS observations](https://api.weather.gov/stations/KEKS) come from Ennis–Big Sky Airport (KEKS).

## Ski lines and land

Checked on 2026-12-31 against the complete lines and their ways up.

- None of the 18 computed ski lines leaves the [ski area](https://www.openstreetmap.org/way/1254863688), except onto land that the [Surface Management Agency layer](https://gis.blm.gov/arcgis/rest/services/lands/BLM_Natl_SMA_LimitedScale/MapServer/1) of the Bureau of Land Management lists as open federal land. National forest counts only where the [ownership layer](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_BasicOwnership_01/MapServer/0) of the Forest Service and [Montana public lands](https://msl.mt.gov/geoinfo/msdi/cadastral/) agree. [ski-line-exclusions.json](ski-line-exclusions.json) holds everything else, including private, state and town land. Public ownership alone does not prove access.
- The resort has [two backcountry gates](https://bigskyresort.com/policies/safety) at the top of Lone Peak, which OpenStreetMap does not map. The lines avoid the private land of the [Yellowstone Club](https://www.openstreetmap.org/way/1461424414), Moonlight Basin and Spanish Peaks wherever it lies outside the mapped ski area.
- They also avoid [Montana DEQ](https://gis.mtdeq.us/hosting/rest/services/Hosted) mine areas, problem sites and permits.
- The exclusions also hold industrial land, areas without public access and cliffs in OpenStreetMap.
- Areas from state and local layers, and areas without an official outline, are stored as cells of a 50 m review grid, so their edges reach up to 50 m too far. No outline from those layers is copied.
- Hike zones and cut-back lines still cross excluded land. They describe terrain only. Current forest orders could not be read in full.
