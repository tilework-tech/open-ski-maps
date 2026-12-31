# Silver Star Mountain Resort · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Overpass extract of 2026-12-29.

- The lift list excludes the tubing tow. Mixed Nordic and hiking access including Alder Point is excluded from the downhill runs. A separate search for gate nodes within 8.5 km found no confirmed ski area exit. The computed corridors have no field verification and imply no right of access.
- [LidarBC](https://lidar.gov.bc.ca/) supplied 1 m lidar for 99.9% of the map. The 2025 provincial sheets give continuous coverage across the ski area and take precedence over the older Okanagan 2018 mosaic. NRCan MRDEM-30 provides gap fill and the horizon. See [data licences](../DATA.md).
- [Environment and Climate Change Canada](https://api.weather.gc.ca/collections/swob-realtime) supplied temperature and sky observations at Kelowna and Revelstoke during review. The map selects stations dynamically and estimates conditions at summit and base.
- [Lift and trail report](https://www.skisilverstar.com/the-mountain/weather-conditions/lift-trail-status/). The public report includes summer, tubing and Nordic rows. Only winter lifts and published alpine trails count.

## Ski lines

Refreshed on 2026-12-31. [ski-line-exclusions.json](ski-line-exclusions.json) keeps the 18 computed ski lines off the ground described here. No line crosses it. Hike zones and cut-back lines still show it.

- **Private land:** land outside the ski area that [ParcelMap BC](https://catalogue.data.gov.bc.ca/dataset/parcelmap-bc-parcel-fabric) does not list as provincial or local government land is excluded, as rectangles of 20 m cells with a 10 m margin. The ski area mapped in OpenStreetMap and 40 m around the runs and lifts stay open to the lines. Contains information licensed under the [Open Government Licence – British Columbia](https://www2.gov.bc.ca/gov/content?id=A519A56BC2BF44E4A008B33FCF527F61).
- **Closures:** A review limit covers the limited access area between Eldorado and Alder Point on the [trail map](https://cms.skisilverstar.com/sites/default/files/2025-10/25-26%20Web%20Map%20V2.pdf).
- **Other mapped ground:** from OpenStreetMap, 1 cliff and 4 reservoirs.
- **Uphill travel:** The [safety page](https://www.skisilverstar.com/the-mountain/mountain-safety/) allows one designated uphill route. The config therefore sets `liftAccessOnly`, so no line needs a climb.
- **Not verified:** Review limits are drawn by hand from artistic trail maps or resort rules, so their edges are approximate. ParcelMap BC is not a legal survey, and land without a parcel counts as Crown land. One line is partly in the BX Creek community watershed. No ban on skiers was found there. Temporary closures and leases are not included. Nobody has checked the lines on the ground, and they give no right of access.
