# Blacktail Mountain Ski Area · source notes

Reviewed 30 December 2026. Map features and building outlines © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0.

[USGS 3DEP](https://www.usgs.gov/3d-elevation-program) 1 m lidar (public domain) from `MT_Statewide_Phase3_2021_B21`. Weather uses the summit and base NWS forecasts and [station KGPI](https://api.weather.gov/stations/KGPI) observations. The nearest station returned incomplete weather data. The station can be far from the slopes.

The [summit lodge](https://adventure.blacktailmountain.com/lodge/) is beside the beginner lift. The [mountain report](https://adventure.blacktailmountain.com/mountain-report/) names a Magic Carpet. OSM maps a handle tow, so the carpet status does not transfer. The report gives grooming, but no trail openings. Independence Park is a groomed downhill run in OSM.

See the [uphill policy](https://adventure.blacktailmountain.com/mountain-policies/).

## Ski lines and land

Checked on 2026-12-31 against the complete lines and their ways up.

- None of the 18 computed ski lines leaves the [ski area](https://www.openstreetmap.org/way/1335354188), except onto land that the [Surface Management Agency layer](https://gis.blm.gov/arcgis/rest/services/lands/BLM_Natl_SMA_LimitedScale/MapServer/1) of the Bureau of Land Management lists as open federal land. National forest counts only where the [ownership layer](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_BasicOwnership_01/MapServer/0) of the Forest Service and [Montana public lands](https://msl.mt.gov/geoinfo/msdi/cadastral/) agree. [ski-line-exclusions.json](ski-line-exclusions.json) holds everything else, including private, state and town land. Public ownership alone does not prove access.
- The state parcels have no owner names here, but the three ownership layers agree. No state mine or permit lies on the map, according to [Montana DEQ](https://gis.mtdeq.us/hosting/rest/services/Hosted) mine areas, problem sites and permits.
- The exclusions also hold 80 m around the mine features of [USGS USMIN](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer).
- Hike zones and cut-back lines still cross excluded land. They describe terrain only. Current forest orders could not be read in full.
- The [source-water assessment](https://deq.mt.gov/files/Water/WPB/NRISReports/MT0004103.pdf) shows no closed watershed here.
