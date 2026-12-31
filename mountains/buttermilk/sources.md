# Buttermilk · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Extract and checks dated 2026-12-30.

- The [lift status page](https://www.aspensnowmass.com/four-mountains/buttermilk/lift-status) gives two seats for Panda Peak.
- Four runs have a second name in OSM under `piste:name`, which agrees with the report: Red's Rover, Big Face Hollow, Uncle Chuck's Glades and Savio.
- OSM names no lodge building, and no open source shows which roof is which, so the map has none.
- One 2024 [USGS 3DEP](https://www.usgs.gov/3d-elevation-program) survey at 1 m covers the whole terrain.
- None of the 10 computed ski lines, or their ways up, enters a quarry, landfill, industrial, military or closed area in OSM, or comes within 40 m of a mapped mine. Private land has no public access by itself. `ski-line-exclusions.json` therefore also holds the land that the Bureau of Land Management's [Surface Management Agency layer](https://gis.blm.gov/arcgis/rest/services/lands/BLM_Natl_SMA_LimitedScale/MapServer/1) (public domain) does not list as public, as rectangles of 20 m cells. The ski areas mapped in OSM and 40 m around the runs and lifts stay open to the lines. The first published lines crossed up to 1.9 km of such land. Hike zones and cut-back lines still show it, and public ownership alone does not prove access.
- Observations come from [Aspen-Pitkin County Airport](https://api.weather.gov/stations/KASE), the nearest station that reports clouds.
- Lift, run and snow files that the [report pages](https://www.aspensnowmass.com/four-mountains/buttermilk/snow-and-grooming-report) load. Only the snow file has a date, so an old one stops all three. Runs count as open by the status of the day, not of the season. Uphill routes are left out.
