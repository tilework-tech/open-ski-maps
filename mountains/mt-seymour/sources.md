# Mt Seymour · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Extract and checks dated 2026-12-30.

- The lift list leaves out the tube park lift and the [Ridge Chair](https://www.openstreetmap.org/way/1216158023), which OpenStreetMap marks as abandoned and closed in 1998. The two station buildings called Lodge Chair are not lodges. The Lodge and Brockton chairs take the names of their stations and of the [status report](https://mtseymour.ca/the-mountain/todays-conditions-hours).
- The report’s parks The Pit and Dark Park are not in OpenStreetMap under those names, and nothing proves which of the mapped parks they are, so they show no status.
- A separate search found no mapped ski area gate. The computed ski lines have no field verification and imply no right of access. No ski line crosses mapped quarry, landfill, industrial or military land.
- NRCan HRDEM (Lower Mainland 2016) and [LidarBC](https://lidar.gov.bc.ca/) (2025) 1 m lidar cover 36% of the map. NRCan MRDEM-30, a 30 m ground model, fills the rest, so the map shows no cliff flags and the pitch of the upper runs is smoother than the ground. See [data licences](../DATA.md).
- The report has day and night columns, and the map shows the day. It gives hours for most lifts and parks. Hours are a plan, so only “Closed” counts as a status there. Upper and Lower Trapper John are one run on the map, so both must agree.

## Ski lines

Refreshed on 2026-12-31. [ski-line-exclusions.json](ski-line-exclusions.json) keeps the 4 computed ski lines off the ground described here. No line crosses it. Hike zones and cut-back lines still show it.

- **Private land:** land outside the ski area that [ParcelMap BC](https://catalogue.data.gov.bc.ca/dataset/parcelmap-bc-parcel-fabric) does not list as provincial or local government land is excluded, as rectangles of 20 m cells with a 10 m margin. The ski area mapped in OpenStreetMap and 40 m around the runs and lifts stay open to the lines. Contains information licensed under the [Open Government Licence – British Columbia](https://www2.gov.bc.ca/gov/content?id=A519A56BC2BF44E4A008B33FCF527F61).
- **Closures:** The [Seymour water supply area](https://metrovancouver.org/services/water/watersheds-reservoirs) is closed to the public. Its outline comes from BC’s [community watersheds](https://catalogue.data.gov.bc.ca/dataset/community-watersheds-current) (OGL-BC). The Lower Seymour Conservation Reserve is open. The [trail map](https://mtseymour.ca/sites/default/files/2024-10/Trail%20Map%2024_25.pdf) marks no closed area.
- **Other mapped ground:** from OpenStreetMap, 87 cliffs, 1 quarry and 3 industrial areas.
- **Uphill travel:** The [BC Parks trail report](https://nrs.objectstore.gov.bc.ca/kuwyyf/mount_seymour_trail_report_551fa058ae.pdf) tells tourers to stay off the ski runs. The config therefore sets `liftAccessOnly`, so no line needs a climb.
- **Not verified:** Lidar covers 36% of the map and it has no cliff flags. A line avoids a cliff only if OpenStreetMap maps it or the coarse model is too steep there. ParcelMap BC is not a legal survey, and land without a parcel counts as Crown land. Temporary closures and leases are not included. Nobody has checked the lines on the ground, and they give no right of access.
