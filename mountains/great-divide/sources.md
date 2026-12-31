# Great Divide Ski Area · source notes

Reviewed 30 December 2026. Map features and building outlines © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0.

[USGS 3DEP](https://www.usgs.gov/3d-elevation-program) 1 m lidar (public domain) from `MT_Statewide_Phase4_B22`. Weather uses the summit and base NWS forecasts and [station KHLN](https://api.weather.gov/stations/KHLN) observations. The nearest station returned incomplete weather data. The station can be far from the slopes.

The [base lodge](https://www.skigd.com/food-and-beverage) is the large building at the foot of Meadow Mountain. OSM names Huggins Lodge. None of the [six park names](https://www.skigd.com/terrain-parks) matches a mapped park. The downhill run called Pit Parks stays a regular run. [Friday night skiing](https://www.skigd.com/hours-of-operations) establishes availability only. There are no mapped lit segments.

## Ski lines and land

Checked on 2026-12-31 against the complete lines and their ways up.

- None of the 18 computed ski lines leaves the [ski area](https://www.openstreetmap.org/way/147037315), except onto land that the [Surface Management Agency layer](https://gis.blm.gov/arcgis/rest/services/lands/BLM_Natl_SMA_LimitedScale/MapServer/1) of the Bureau of Land Management lists as open federal land. National forest counts only where the [ownership layer](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_BasicOwnership_01/MapServer/0) of the Forest Service and [Montana public lands](https://msl.mt.gov/geoinfo/msdi/cadastral/) agree. [ski-line-exclusions.json](ski-line-exclusions.json) holds everything else, including private, state and town land. Public ownership alone does not prove access.
- The lines avoid the old mines around Marysville in [USGS USMIN](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer) by 80 m, and those in [Montana DEQ](https://gis.mtdeq.us/hosting/rest/services/Hosted) mine areas, problem sites and permits by 70 m. An earlier review also left out some land of uncertain ownership to the north-east. The federal layers and the state parcels all list that land as federal, so lines cross it again.
- Uphill travel is allowed only on the [designated route](https://www.skigd.com/uphill-travel). The dotted ways up are estimates and do not follow it.
- The exclusions also hold industrial land in OpenStreetMap.
- Areas from state and local layers, and areas without an official outline, are stored as cells of a 50 m review grid, so their edges reach up to 50 m too far. No outline from those layers is copied.
- Hike zones and cut-back lines still cross excluded land. They describe terrain only. Current forest orders could not be read in full.
- The [source-water assessment](https://deq.mt.gov/files/Water/WPB/NRISReports/MT0003384.pdf) shows no closed watershed here.
