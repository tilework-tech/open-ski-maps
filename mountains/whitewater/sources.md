# Whitewater Ski Resort · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, Overpass extract of 2026-12-29. Terrain flags have no field verification.

## References

Read on 2026-12-29, for facts only:

- Boundary: <https://www.openstreetmap.org/way/475723205>
- Lifts, run names and status: <https://whitewatermountainresort.com/lift-grooming-status/>
- Lodges: <https://whitewatermountainresort.com/trail-maps/>
- Boundary rules: <https://whitewatermountainresort.com/safety/>
- Avalanche forecast: <https://avalanche.ca/>

## Reviewed

- OpenStreetMap maps no backcountry gate. The resort’s map shows one near Glory without coordinates, so the map shows none.
- The Day Lodge has no name in OpenStreetMap. The Glory Lodge has no mapped building and is left out.
- The mapped ski tours to Evening Ridge, White Queen and 5 Mile Basin lie outside the boundary and stay in Backcountry.
- The resort says that Short Side is inside the boundary since this winter. OpenStreetMap does not map it yet.

## Terrain

[NRCan HRDEM](https://open.canada.ca/data/en/dataset/957782bf-847c-4644-a757-e383c0057995) and [LidarBC](https://lidar.gov.bc.ca/) 1 m lidar cover 93% of the map. [NRCan MRDEM-30](https://open.canada.ca/data/en/dataset/18752265-bda3-498c-a4ba-9dfe68cb98da), a 30 m ground model, fills the rest. Where the two meet on the ridge south of the Summit Chair, about 900 m from the lifts, the height steps by up to 20 m.

## Live status

The page names each lift and run, and a file that it loads has the status. Lifts and avalanche closures are open or closed. The end of an avalanche closure does not open a run. Other runs have only a grooming mark, so they have no status.

## Ski lines

Refreshed on 2026-12-31. [ski-line-exclusions.json](ski-line-exclusions.json) keeps the 18 computed ski lines off the ground described here. No line crosses it. Hike zones and cut-back lines still show it.

- **Private land:** land outside the ski area that [ParcelMap BC](https://catalogue.data.gov.bc.ca/dataset/parcelmap-bc-parcel-fabric) does not list as provincial or local government land is excluded, as rectangles of 20 m cells with a 10 m margin. The ski area mapped in OpenStreetMap and 40 m around the runs and lifts stay open to the lines. Contains information licensed under the [Open Government Licence – British Columbia](https://www2.gov.bc.ca/gov/content?id=A519A56BC2BF44E4A008B33FCF527F61).
- **Closures:** Review limits cover the two permanent closures of the [2026–27 trail map](https://whitewatermountainresort.com/site/assets/files/4827/trail_map_inside_2026_2027_rgb.png), above Jann’s Gully and beside Pipeline. The resort discourages leaving the ski area but does not ban it. The [park plan](https://nrs.objectstore.gov.bc.ca/kuwyyf/west_arm_pk_mp_20070213_5bbe4b6fa1.pdf) allows backcountry skiing in West Arm Park.
- **Uphill travel:** The [safety page](https://whitewatermountainresort.com/safety) allows no hiking or touring inside the boundary. The config therefore sets `liftAccessOnly`, so no line needs a climb.
- **Not verified:** Review limits are drawn by hand from artistic trail maps or resort rules, so their edges are approximate. ParcelMap BC is not a legal survey, and land without a parcel counts as Crown land. Temporary closures and leases are not included. Nobody has checked the lines on the ground, and they give no right of access.
