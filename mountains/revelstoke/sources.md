# Revelstoke Mountain Resort · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Overpass extract of 2026-12-29.

- The map distinguishes the two gondola sections and keeps freeride routes separate from marked runs. A separate search for gate nodes within 8.5 km found no confirmed ski area exit. The computed corridors have no field verification and imply no right of access.
- NRCan HRDEM and [LidarBC](https://lidar.gov.bc.ca/) supplied 1 m lidar for 99.5% of the map. The Golden 2021 and Riverine Floodplain 2019 surveys cover most of the map. Provincial 2019 sheets fill gaps. NRCan MRDEM-30 provides gap fill and the horizon. See [data licences](../DATA.md).
- [Environment and Climate Change Canada](https://api.weather.gc.ca/collections/swob-realtime) supplied temperature and sky observations at Revelstoke and Golden during review. The map selects stations dynamically and estimates conditions at summit and base.
- [Lift and trail report](https://www.revelstokemountainresort.com/mountain/conditions/lifts-grooming/). The report divides trails by elevation. A run is partly open when one section is open and another is known not to be.

## Ski lines

Refreshed on 2026-12-31. [ski-line-exclusions.json](ski-line-exclusions.json) keeps the 18 computed ski lines off the ground described here. No line crosses it. Hike zones and cut-back lines still show it.

- **Private land:** land outside the ski area that [ParcelMap BC](https://catalogue.data.gov.bc.ca/dataset/parcelmap-bc-parcel-fabric) does not list as provincial or local government land is excluded, as rectangles of 20 m cells with a 10 m margin. The ski area mapped in OpenStreetMap and 40 m around the runs and lifts stay open to the lines. Contains information licensed under the [Open Government Licence – British Columbia](https://www2.gov.bc.ca/gov/content?id=A519A56BC2BF44E4A008B33FCF527F61).
- **Closures:** The [trail map](https://www.revelstokemountainresort.com/site/assets/files/2840/27-map.pdf) warns against skiing low outside the boundary and marks a permanent closure in North Bowl. Review limits cover that closure and everything outside the ski area. They also keep lines out of the [Greeley Creek](https://revelstoke.civicweb.net/document/17871/CoR%20Greeley%20Creek%20Watershed%20Source/) drinking watershed, whose intake is closed.
- **Other mapped ground:** from OpenStreetMap, 6 cliffs, 1 industrial area, major roads with 55 m on each side and railways with 30 m on each side.
- **Uphill travel:** The [resort policies](https://www.revelstokemountainresort.com/safety-risk-awareness/winter/resort-policies/) prohibit hiking and touring inside the boundary. The config therefore sets `liftAccessOnly`, so no line needs a climb.
- **Not verified:** Review limits are drawn by hand from artistic trail maps or resort rules, so their edges are approximate. ParcelMap BC is not a legal survey, and land without a parcel counts as Crown land. Temporary closures and leases are not included. Nobody has checked the lines on the ground, and they give no right of access.
