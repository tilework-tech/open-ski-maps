# Fernie Alpine Resort · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Overpass extract of 2026-12-29.

- The day lodge and Lost Boys Cafe are on the map. Cornerstone Lodge is lodging. A separate search for gate nodes within 8.5 km found no confirmed ski area exit. The computed corridors have no field verification and imply no right of access.
- NRCan HRDEM and [LidarBC](https://lidar.gov.bc.ca/) supplied 1 m lidar for 99.4% of the map. Southeast BC 2023 and East Kootenay 2016 surveys overlap. Provincial 2022 and 2016 sheets fill gaps. NRCan MRDEM-30 provides gap fill and the horizon. See [data licences](../DATA.md).
- [Environment and Climate Change Canada](https://api.weather.gc.ca/collections/swob-realtime) supplied temperature and sky observations at Cranbrook and Sparwood during review. The map selects stations dynamically and estimates conditions at summit and base.
- [Lift and trail report](https://skifernie.com/conditions/snow-report/). The resort reports lifts and selected bowl runs separately. A tick on the grooming report only records grooming.

## Ski lines

Refreshed on 2026-12-31. [ski-line-exclusions.json](ski-line-exclusions.json) keeps the 18 computed ski lines off the ground described here. No line crosses it. Hike zones and cut-back lines still show it.

- **Private land:** land outside the ski area that [ParcelMap BC](https://catalogue.data.gov.bc.ca/dataset/parcelmap-bc-parcel-fabric) does not list as provincial or local government land is excluded, as rectangles of 20 m cells with a 10 m margin. The ski area mapped in OpenStreetMap and 40 m around the runs and lifts stay open to the lines. Contains information licensed under the [Open Government Licence – British Columbia](https://www2.gov.bc.ca/gov/content?id=A519A56BC2BF44E4A008B33FCF527F61).
- **Closures:** Fernie lets tourers leave only at [four points](https://tourismfernie.com/things-to-do/ski-touring), so a review limit closes everything outside the ski area and its mapped runs, except narrow gaps between those runs. Three more cover the permanent closures on the [trail map](https://skifernie.com/wp-content/uploads/2026/12/2026-FAR-Trail-map-scaled.jpg) inside it: the headwall under the ridge north of Polar Peak, the ground between Siberia and Timber Bowls, and the ground near the top of White Pass.
- **Other mapped ground:** from OpenStreetMap, 1 industrial area, 2 reservoirs, major roads with 55 m on each side and railways with 30 m on each side.
- **Uphill travel:** [Tourism Fernie](https://tourismfernie.com/things-to-do/ski-touring) says that uphill traffic is never permitted inside the resort. The config therefore sets `liftAccessOnly`, so no line needs a climb.
- **Not verified:** Review limits are drawn by hand from artistic trail maps or resort rules, so their edges are approximate. ParcelMap BC is not a legal survey, and land without a parcel counts as Crown land. Three lines are in the Boardman Creek community watershed. No ban on skiers was found there. Temporary closures and leases are not included. Nobody has checked the lines on the ground, and they give no right of access.
