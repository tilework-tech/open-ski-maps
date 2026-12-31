# Discovery Ski Area · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Extract and checks dated 2026-12-30.

- [Boundary](https://www.openstreetmap.org/way/1263735248). OpenStreetMap gives no seats for the Granite chair. The [trail report](https://www.skidiscovery.com/trail-report/) calls it a triple.
- The large [building](https://www.openstreetmap.org/way/967695210) beside the Totemoff carpet is the only large one mapped at the base, so it is shown as the base lodge.
- [USGS 3DEP](https://www.usgs.gov/3d-elevation-program) 1 m lidar (MT_RavalliGraniteCusterPowder_2019_B19) covers the map.
- 27% of the map is not national forest. A first build without exclusions drew ski lines across it. Its outline in [ski-line-exclusions.json](ski-line-exclusions.json) is what remains of the map outside the [Surface Ownership](https://data.fs.usda.gov/geodata/edw/datasets.php) layer of the U.S. Forest Service (public domain), and keeps every line out. Hike zones and cut-back lines still show the ground there, and a note says so. None of the 18 ski lines crosses mapped quarry, landfill, industrial or military land. None comes within 70 m of an abandoned mine or a mining permit in the records of [Montana DEQ](https://gis.mtdeq.us/hosting/rest/services/Hosted).
- [Uphill travel](https://www.skidiscovery.com/snow-safety/) is not allowed during the season. OpenStreetMap maps no gate.
- Observations come from [Anaconda](https://api.weather.gov/stations/K3U3), the nearest airport that reports clouds.
- The trail report has a date and lists lifts and runs. Upper and Lower Claim Jumper, and Upper and Lower Southern Cross, are one run each on the map, so a run is partly open when only one part is. The snow depths in the page header have no date and are left out.
