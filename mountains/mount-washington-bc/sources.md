# Mount Washington Alpine Resort · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, Overpass extract of 2026-12-29. Terrain flags have no field verification.

## References

Read on 2026-12-29, for facts only:

- Boundary: <https://www.openstreetmap.org/relation/10664978>
- Lifts, run names and status: <https://www.mountwashington.ca/the-mountain/snow-report/>
- Uphill rules: <https://www.mountwashington.ca/the-mountain/safety/>
- Night skiing and carpets: <https://www.mountwashington.ca/play/night-skiing/>
- Avalanche forecast: <https://avalanche.ca/>

## Reviewed

- This is the resort on Vancouver Island. Mount Washington in New Hampshire has no lifts.
- The Tube Carpet is left out. The lifts of Easy Acres are carpets, although OpenStreetMap tags them as rope tows.
- OpenStreetMap tags 25 unpatrolled streets of the village as downhill runs. They are left out.
- Wooded areas that the resort calls glades are drawn as glades.
- OpenStreetMap maps no backcountry gate, so the map shows none.

## Terrain

No 1 m survey covers this map. [NRCan MRDEM-30](https://open.canada.ca/data/en/dataset/18752265-bda3-498c-a4ba-9dfe68cb98da), a 30 m ground model, is the only source, so slopes are smoothed and no cliff flags are shown.

## Live status

The page lists every lift and run with its status. It has no grooming.

## Ski lines

Refreshed on 2026-12-31. [ski-line-exclusions.json](ski-line-exclusions.json) keeps the 16 computed ski lines off the ground described here. No line crosses it. Hike zones and cut-back lines still show it.

- **Private land:** land outside the ski area that [ParcelMap BC](https://catalogue.data.gov.bc.ca/dataset/parcelmap-bc-parcel-fabric) does not list as provincial or local government land is excluded, as rectangles of 20 m cells with a 10 m margin. The ski area mapped in OpenStreetMap and 40 m around the runs and lifts stay open to the lines. Contains information licensed under the [Open Government Licence – British Columbia](https://www2.gov.bc.ca/gov/content?id=A519A56BC2BF44E4A008B33FCF527F61).
- **Closures:** Most land around the resort is private forest, and 14 of the earlier 20 lines crossed it. The exclusions also hold a closed [shooting range](https://www.openstreetmap.org/way/365603707). Review limits cover the closures on the [frontside](https://www.mountwashington.ca/wp-content/uploads/migrated/downloads/resort/alpine-2025-trail-map.jpg) and [Outback](https://www.mountwashington.ca/wp-content/uploads/migrated/images/resort/outback-map.jpg) maps that a line could reach.
- **Other mapped ground:** from OpenStreetMap, 21 cliffs.
- **Uphill travel:** The [safety page](https://www.mountwashington.ca/the-mountain/safety/) allows no uphill travel on the alpine runs. The config therefore sets `liftAccessOnly`, so no line needs a climb.
- **Not verified:** Review limits are drawn by hand from artistic trail maps or resort rules, so their edges are approximate. The map has no lidar and no cliff flags. A line avoids a cliff only if OpenStreetMap maps it or the coarse model is too steep there. ParcelMap BC is not a legal survey, and land without a parcel counts as Crown land. Ten lines are in the Oyster River or Puntledge River community watershed. No ban on skiers was found there. Temporary closures and leases are not included. Nobody has checked the lines on the ground, and they give no right of access.
