# Kicking Horse Resort · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Overpass extract of 2026-12-29.

- The lift list keeps Pioneer and uses the reported spelling of Jelly Bean. It excludes lifts under construction. A separate search for gate nodes within 8.5 km found no confirmed ski area exit. The computed corridors have no field verification and imply no right of access.
- NRCan HRDEM supplied 1 m lidar for 60.7% of the map. The Golden 2021 survey covers part of the map. The coarse model supplies the rest and has no cliff flags. NRCan MRDEM-30 provides gap fill and the horizon. See [data licences](../DATA.md).
- [Environment and Climate Change Canada](https://api.weather.gc.ca/collections/swob-realtime) supplied temperature and sky observations at Golden and Revelstoke during review. The map selects stations dynamically and estimates conditions at summit and base.
- [Lift and trail report](https://kickinghorseresort.com/conditions/snow-report/). Bowl reports cover named faces. T2 North matches T2 North Ridge. A status for one face cannot describe an entire ridge. The grooming list is independent.

## Ski lines

Refreshed on 2026-12-31. [ski-line-exclusions.json](ski-line-exclusions.json) keeps the 18 computed ski lines off the ground described here. No line crosses it. Hike zones and cut-back lines still show it.

- **Private land:** land outside the ski area that [ParcelMap BC](https://catalogue.data.gov.bc.ca/dataset/parcelmap-bc-parcel-fabric) does not list as provincial or local government land is excluded, as rectangles of 20 m cells with a 10 m margin. The ski area mapped in OpenStreetMap and 40 m around the runs and lifts stay open to the lines. Contains information licensed under the [Open Government Licence – British Columbia](https://www2.gov.bc.ca/gov/content?id=A519A56BC2BF44E4A008B33FCF527F61).
- **Closures:** The outline of the [T1 North avalanche area](https://www.openstreetmap.org/way/1482431927) comes from OpenStreetMap. Review limits cover the other permanently closed areas of the [trail map](https://kickinghorseresort.com/wp-content/uploads/2026/12/KHmap26-FOLDED-MAPWEB.pdf). OpenStreetMap maps the closed [bear refuge](https://www.openstreetmap.org/way/316623706).
- **Uphill travel:** The resort [posted](https://www.facebook.com/kickinghorsemountainresort/posts/friendly-reminder-that-uphill-traffic-is-not-allowed-within-the-boundary-of-kick/800443435456553/) that uphill traffic is not allowed inside the boundary, apart from its own bootpacks. Only a search summary of the post was read. The config therefore sets `liftAccessOnly`, so no line needs a climb.
- **Not verified:** Review limits are drawn by hand from artistic trail maps or resort rules, so their edges are approximate. ParcelMap BC is not a legal survey, and land without a parcel counts as Crown land. Temporary closures and leases are not included. Nobody has checked the lines on the ground, and they give no right of access.
