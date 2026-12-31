# Winter Park Resort · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Extract and checks dated 2026-12-29.

- A separate gate search around the [ski area](https://www.openstreetmap.org/way/460246666) found no mapped exit on a downhill line. The [tubing conveyor](https://www.openstreetmap.org/way/1214436867) serves sled lanes.
- [Pony Express](https://www.skiresort.com/en/ski-resort/winter-park-resort/ski-lifts/) is a fixed double. Wild Spur Express serves the former Pioneer alignment. The Village Cabriolet is an open transfer. The spelling of Endeavour follows the [resort](https://www.winterparkresort.com/the-mountain/mountain-information/statistics).
- The Sunspot point identifies OSM building 86143571. The other lodges have named outlines.
- The Arapaho Roosevelt Pike and DRCOG [USGS 3DEP](https://www.usgs.gov/3d-elevation-program) surveys provide 1 m coverage. Overlapping elevation samples agree within 3 m. Observations come from [Granby–Grand County Airport](https://api.weather.gov/stations/KGNB).

## Ski lines and land

Checked on 2026-12-31 against the complete lines and their ways up.

- None of the 18 computed ski lines leaves the [ski area](https://www.openstreetmap.org/way/460246666), except onto land that the [Surface Management Agency layer](https://gis.blm.gov/arcgis/rest/services/lands/BLM_Natl_SMA_LimitedScale/MapServer/1) of the Bureau of Land Management lists as open federal land. National forest counts only where the [ownership layer](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_BasicOwnership_01/MapServer/0) of the Forest Service agrees. [ski-line-exclusions.json](ski-line-exclusions.json) holds everything else, including private, state and town land. Public ownership alone does not prove access.
- Forest order ARP-SRD-2020-12 closed a strip along the southern boundary each winter. The [seasonal closure layer](https://services5.arcgis.com/ttNGmDvKQA7oeDQ3/arcgis/rest/services/SCs_All_COTREX_Sept2025_Final/FeatureServer/0) of the Colorado trails program lists it until November 30, 2025, and no renewal was found. The lines still stay off that strip.
- They also avoid the Clear Creek Superfund study area, from [EPA](https://www.epa.gov/superfund/superfund-data-and-reports).
- The exclusions also hold 80 m around the mine features of [USGS USMIN](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer); 55 m on each side of major roads.
- Areas from state and local layers, and areas without an official outline, are stored as cells of a 50 m review grid, so their edges reach up to 50 m too far. No outline from those layers is copied.
- Hike zones and cut-back lines still cross excluded land. They describe terrain only. Current forest orders could not be read in full.
