# Big White Ski Resort · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Overpass extract of 2026-12-29.

- The lift list excludes the tube park. Snowy Creek Lodge is accommodation. A separate search for gate nodes within 8.5 km found no confirmed ski area exit. The computed corridors have no field verification and imply no right of access.
- [LidarBC](https://lidar.gov.bc.ca/) supplied 1 m lidar for 50.6% of the map. The 2025 provincial sheets cover about half of the map. The rest uses a coarse model and has no cliff flags. NRCan MRDEM-30 provides gap fill and the horizon. See [data licences](../DATA.md).
- [Environment and Climate Change Canada](https://api.weather.gc.ca/collections/swob-realtime) supplied temperature and sky observations at Kelowna and Penticton during review. The map selects stations dynamically and estimates conditions at summit and base.
- [Lift and trail report](https://www.bigwhite.com/mountain-conditions/lift-status-hours). The report pairs lift icons with dated trail labels from the grooming page. Beginner area totals cannot establish the status of an individual carpet.

## Ski lines

Refreshed on 2026-12-31. [ski-line-exclusions.json](ski-line-exclusions.json) keeps the 18 computed ski lines off the ground described here. No line crosses it. Hike zones and cut-back lines still show it.

- **Private land:** land outside the ski area that [ParcelMap BC](https://catalogue.data.gov.bc.ca/dataset/parcelmap-bc-parcel-fabric) does not list as provincial or local government land is excluded, as rectangles of 20 m cells with a 10 m margin. The ski area mapped in OpenStreetMap and 40 m around the runs and lifts stay open to the lines. Contains information licensed under the [Open Government Licence – British Columbia](https://www2.gov.bc.ca/gov/content?id=A519A56BC2BF44E4A008B33FCF527F61).
- **Closures:** The [Big White Mountain Ecological Reserve](https://catalogue.data.gov.bc.ca/dataset/bc-parks-ecological-reserves-and-protected-areas) borders the resort. It is set aside for research, not for recreation, and 14 of the earlier 40 lines entered it. BC’s outline (OGL-BC) and the slightly different one in [OpenStreetMap](https://www.openstreetmap.org/way/167152392) now keep them out. The [trail map](https://www.bigwhite.com/sites/default/files/inline-files/BWSR-Alpine-Trail-Map-2026-27-WEB.pdf) marks no permanent closure.
- **Other mapped ground:** from OpenStreetMap, 2 quarries, 4 reservoirs and 1 construction site.
- **Uphill travel:** The [safety page](https://www.bigwhite.com/explore-big-white/mountain-info/mountain-safety) allows no uphill access inside the ski area. The config therefore sets `liftAccessOnly`, so no line needs a climb.
- **Not verified:** ParcelMap BC is not a legal survey, and land without a parcel counts as Crown land. Three lines are in the Skiing Brook or Trapping Creek community watershed. No ban on skiers was found there. Temporary closures and leases are not included. Nobody has checked the lines on the ground, and they give no right of access.
