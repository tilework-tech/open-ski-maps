# Aspen Snowmass · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Extract and checks dated 2026-12-30.

- This map covers Snowmass alone. Aspen Mountain, Aspen Highlands and Buttermilk have their own ski areas in OSM, reports and maps.
- The ride times in OSM and on the [lift status page](https://www.aspensnowmass.com/four-mountains/snowmass/lift-status) mean at least 4 m/s, which only a detachable chair reaches. This applies to Alpine Springs, Sheer Bliss, Two Creeks, Sam's Knob and High Alpine.
- OSM maps two Pines platter lifts. The resort report lists neither, and only the lower one touches a run, so the map leaves both out.
- Restaurant points in OSM name the building outlines of High Alpine, Sam's, Up 4 Pizza, Two Creeks Café and Ullrhof. Elk Camp has no outline there and uses [USA Structures](https://www.arcgis.com/home/item.html?id=0ec8512ad21e4bb987d7e848d14e7e24) (ORNL and FEMA, CC BY 4.0).
- OSM has “Shear Bliss” beside a second way named Sheer Bliss, and “Adams' Avenue” and “Bearclaw” where the report has Adam's Avenue and Bear Claw. Its plain Wildcat ends where Wildcat (Lower) starts, so the map calls it Upper Wildcat.
- The way named Headwall starts where the Hanging Valley Hike ends, so the report’s “Hanging Vly Headwall” belongs to it.
- Two [USGS 3DEP](https://www.usgs.gov/3d-elevation-program) surveys at 1 m cover the terrain: 74% from 2024 and 26% from 2020.
- None of the 18 computed ski lines, or their ways up, enters a quarry, landfill, industrial, military or closed area in OSM. OSM has no seasonal wildlife closures here. Private land has no public access by itself. `ski-line-exclusions.json` therefore also holds the land that the Bureau of Land Management's [Surface Management Agency layer](https://gis.blm.gov/arcgis/rest/services/lands/BLM_Natl_SMA_LimitedScale/MapServer/1) (public domain) does not list as public, as rectangles of 20 m cells. The ski areas mapped in OSM and 40 m around the runs and lifts stay open to the lines. The first published lines crossed up to 1.6 km of such land. Hike zones and cut-back lines still show it, and public ownership alone does not prove access.
- Observations come from [Aspen-Pitkin County Airport](https://api.weather.gov/stations/KASE), the nearest station that reports clouds.
- Lift, run and snow files that the [report pages](https://www.aspensnowmass.com/four-mountains/snowmass/snow-and-grooming-report) load. Only the snow file has a date, so an old one stops all three. Runs count as open by the status of the day, not of the season. Uphill routes are left out.
