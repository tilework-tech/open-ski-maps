# Panorama Mountain Resort · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Overpass extract of 2026-12-29.

- The village marker uses Ski Tip Lodge. The gate by Valley Trail is on a walking and Nordic route. A separate search for gate nodes within 8.5 km found no confirmed ski area exit. The computed corridors have no field verification and imply no right of access.
- NRCan HRDEM and [LidarBC](https://lidar.gov.bc.ca/) supplied 1 m lidar for 41.1% of the map. The East Kootenay 2015 survey covers part of the map. The coarse model supplies most of the remaining ground. The map shows no cliff flags. NRCan MRDEM-30 provides gap fill and the horizon. See [data licences](../DATA.md).
- [Environment and Climate Change Canada](https://api.weather.gc.ca/collections/swob-realtime) supplied temperature and sky observations at Golden and Cranbrook during review. The map selects stations dynamically and estimates conditions at summit and base.
- [Lift and trail report](https://www.panoramaresort.com/panorama-today/daily-snow-report). The daily snow report lists lifts and runs separately. Snowcat service is excluded.

## Ski lines

Refreshed on 2026-12-31. [ski-line-exclusions.json](ski-line-exclusions.json) keeps the 18 computed ski lines off the ground described here. No line crosses it. Hike zones and cut-back lines still show it.

- **Private land:** land outside the ski area that [ParcelMap BC](https://catalogue.data.gov.bc.ca/dataset/parcelmap-bc-parcel-fabric) does not list as provincial or local government land is excluded, as rectangles of 20 m cells with a 10 m margin. The ski area mapped in OpenStreetMap and 40 m around the runs and lifts stay open to the lines. Contains information licensed under the [Open Government Licence – British Columbia](https://www2.gov.bc.ca/gov/content?id=A519A56BC2BF44E4A008B33FCF527F61).
- **Closures:** Panorama’s trail map says not to cross the boundary, so a review limit closes everything outside the ski area. Four more cover the areas that the map marks as closed, on both sides of Messerli’s Mile, below Deck’s Cross and between Millennium and Schober’s Dream. They were read from [older copies](https://www.snow-forecast.com/resorts/Panorama/pistemap), because the 2026–27 map did not load. Check that map.
- **Uphill travel:** The [safety page](https://www.panoramaresort.com/while-you-are-here/mountain-safety) allows one designated uphill route, for part of the season. The config therefore sets `liftAccessOnly`, so no line needs a climb.
- **Not verified:** Review limits are drawn by hand from artistic trail maps or resort rules, so their edges are approximate. Lidar covers 41% of the map and it has no cliff flags. A line avoids a cliff only if OpenStreetMap maps it or the coarse model is too steep there. ParcelMap BC is not a legal survey, and land without a parcel counts as Crown land. Most lines are in the Taynton Creek community watershed. No ban on skiers was found there. Temporary closures and leases are not included. Nobody has checked the lines on the ground, and they give no right of access.
