# Steamboat Ski Resort · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Extract and checks dated 2026-12-29.

- The [ski area boundary](https://www.openstreetmap.org/way/530998526) excludes the residential [access trail](https://www.openstreetmap.org/way/397898190) and the Wildhorse transfer. A separate search found no mapped backcountry gate on a downhill line. [Fish Creek Canyon](https://www.steamboat.com/the-mountain/mahogany-ridge) is managed terrain. Its exit requires a hiking traverse.
- The turn in [Christie Peak Express](https://liftblog.com/christie-peak-express-steamboat-co/) is the intermediate unload. The two Wild Blue sections correspond to Lower and Upper in the [report](https://www.steamboat.com/the-mountain/mountain-report).
- The Thunderhead restaurant point lies in OSM building 617678446. The Rendezvous Saddle Lodge point identifies the [USA Structures](https://www.arcgis.com/home/item.html?id=0ec8512ad21e4bb987d7e848d14e7e24) footprint 16734734 (ORNL and FEMA, CC BY 4.0).
- The 2024 and 2020 [USGS 3DEP](https://www.usgs.gov/3d-elevation-program) surveys cover the terrain at 1 m. The largest difference from the 10 m elevation model is 11.3 m. Observations come from [Steamboat Springs Airport](https://api.weather.gov/stations/KSBS).

## Ski lines and land

Checked on 2026-12-31 against the complete lines and their ways up.

- None of the 18 computed ski lines leaves the [ski area](https://www.openstreetmap.org/way/530998526), except onto land that the [Surface Management Agency layer](https://gis.blm.gov/arcgis/rest/services/lands/BLM_Natl_SMA_LimitedScale/MapServer/1) of the Bureau of Land Management lists as open federal land. National forest counts only where the [ownership layer](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_BasicOwnership_01/MapServer/0) of the Forest Service agrees. [ski-line-exclusions.json](ski-line-exclusions.json) holds everything else, including private, state and town land. Public ownership alone does not prove access.
- Elk winter range at the south edge of the resort is [closed to all entry](https://trails.colorado.gov/closures/7149t) from December 1 to April 15. Its outline comes from the [seasonal closure layer](https://services5.arcgis.com/ttNGmDvKQA7oeDQ3/arcgis/rest/services/SCs_All_COTREX_Sept2025_Final/FeatureServer/0) of the Colorado trails program. No winter closure of the Fish Creek watershed was found.
- The exclusions also hold 80 m around the mine features of [USGS USMIN](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer); areas without public access in OpenStreetMap; 55 m on each side of major roads.
- Areas from state and local layers, and areas without an official outline, are stored as cells of a 50 m review grid, so their edges reach up to 50 m too far. No outline from those layers is copied.
- Hike zones and cut-back lines still cross excluded land. They describe terrain only. Current forest orders could not be read in full.
