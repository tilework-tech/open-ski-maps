# Apex Mountain Resort · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, Overpass extract of 2026-12-29. Terrain flags have no field verification.

## References

Read on 2026-12-29, for facts only:

- Boundary: <https://www.openstreetmap.org/way/1138569632>
- Lifts: <https://www.skiresort.com/en/ski-resort/apex-mountain-resort/ski-lifts/>
- Run names: <https://en.wikipedia.org/wiki/Apex_Mountain_Resort>
- Avalanche forecast: <https://avalanche.ca/>

## Reviewed

- The spelling of Stock’s Chair, Dude-Ney Trail and the Gunbarrel Saloon is corrected. OpenStreetMap has typing errors in all three.
- The lanes of the tube park are left out. No lift is mapped there.
- OpenStreetMap maps no backcountry gate, so the map shows none.

## Terrain

[NRCan HRDEM](https://open.canada.ca/data/en/dataset/957782bf-847c-4644-a757-e383c0057995) and [LidarBC](https://lidar.gov.bc.ca/) 1 m lidar cover all but a few cells of the map, most of it from 2025. [NRCan MRDEM-30](https://open.canada.ca/data/en/dataset/18752265-bda3-498c-a4ba-9dfe68cb98da), a 30 m ground model, fills those.

## Live status

The website refuses an identified program, even for robots.txt, so the resort is not read and the map shows no status.

## Ski lines

Refreshed on 2026-12-31. [ski-line-exclusions.json](ski-line-exclusions.json) keeps the 18 computed ski lines off the ground described here. No line crosses it. Hike zones and cut-back lines still show it.

- **Private land:** land outside the ski area that [ParcelMap BC](https://catalogue.data.gov.bc.ca/dataset/parcelmap-bc-parcel-fabric) does not list as provincial or local government land is excluded, as rectangles of 20 m cells with a 10 m margin. The ski area mapped in OpenStreetMap and 40 m around the runs and lifts stay open to the lines. Contains information licensed under the [Open Government Licence – British Columbia](https://www2.gov.bc.ca/gov/content?id=A519A56BC2BF44E4A008B33FCF527F61).
- **Closures:** The [trail map](https://apexresort.com/) could not be read, so permanent closures there are unchecked.
- **Other mapped ground:** from OpenStreetMap, 1 cliff and 1 quarry.
- **Uphill travel:** The [backcountry page](https://apexresort.com/the-mountain-backcountry/) reportedly bans uphill travel in the resort’s recreation area. The site refuses programs, so only a search summary was read. The config therefore sets `liftAccessOnly`, so no line needs a climb.
- **Not verified:** ParcelMap BC is not a legal survey, and land without a parcel counts as Crown land. Five lines are in the Keremeos Creek community watershed. No ban on skiers was found there. Temporary closures and leases are not included. Nobody has checked the lines on the ground, and they give no right of access.
