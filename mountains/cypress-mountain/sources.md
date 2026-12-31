# Cypress Mountain · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, Overpass extract of 2026-12-29. Terrain flags have no field verification.

## References

Read on 2026-12-29, for facts only:

- Boundary: <https://www.openstreetmap.org/relation/15317924>
- Lifts, run names and status: <https://www.cypressmountain.com/mountain-report>
- Uphill rules: <https://www.cypressmountain.com/policies/uphill-policy>
- Winter routes and the access corridor: <https://bcparks.ca/cypress-park/hike-ski/>
- Avalanche forecast: <https://avalanche.ca/>

## Reviewed

- The Fun Terrain Park lies in the cross-country area and is left out, as are the tube park and its tow.
- OpenStreetMap names one ski tour “Strachan (NOT IN BOUNDS)”. The map calls it Strachan and says so in its label.
- Wooded runs that the resort calls glades are drawn as glades.
- The lifts of Grouse Mountain are outside the map.
- BC Parks describes an access corridor without coordinates, so a note explains it and the map shows no gate.

## Terrain

[NRCan HRDEM](https://open.canada.ca/data/en/dataset/957782bf-847c-4644-a757-e383c0057995) and [LidarBC](https://lidar.gov.bc.ca/) 1 m lidar cover 44% of the map, and [NRCan MRDEM-30](https://open.canada.ca/data/en/dataset/18752265-bda3-498c-a4ba-9dfe68cb98da), a 30 m ground model, fills the rest. The survey of 2018 holds two false pits north of the ski area, up to 40 m deep, which the builder leaves out. The west edge reaches the sea at Howe Sound. No cliff flags are shown.

## Live status

Cypress uses the same report as the other resorts of Boyne. Its cross-country areas are left out, and the snow is that of the Mid Mountain station, because the base reports none.

## Ski lines

Refreshed on 2026-12-31. [ski-line-exclusions.json](ski-line-exclusions.json) keeps the 16 computed ski lines off the ground described here. No line crosses it. Hike zones and cut-back lines still show it.

- **Private land:** land outside the ski area that [ParcelMap BC](https://catalogue.data.gov.bc.ca/dataset/parcelmap-bc-parcel-fabric) does not list as provincial or local government land is excluded, as rectangles of 20 m cells with a 10 m margin. The ski area mapped in OpenStreetMap and 40 m around the runs and lifts stay open to the lines. Contains information licensed under the [Open Government Licence – British Columbia](https://www2.gov.bc.ca/gov/content?id=A519A56BC2BF44E4A008B33FCF527F61).
- **Closures:** The [Capilano Watershed](https://www.openstreetmap.org/relation/13691312) is [closed to the public](https://metrovancouver.org/services/water/watersheds-reservoirs), and five of the earlier 20 lines entered it. Its outlines in OpenStreetMap and in BC’s [community watersheds](https://catalogue.data.gov.bc.ca/dataset/community-watersheds-current) (OGL-BC) now keep them out. Municipal land in the south is excluded too, because its access rules were not checked. Review limits cover the three permanently closed areas on the [trail map](https://www.cypressmountain.com/trail-maps-and-stats).
- **Other mapped ground:** from OpenStreetMap, 38 cliffs, 3 industrial areas, major roads with 55 m on each side and railways with 30 m on each side.
- **Uphill travel:** The [uphill policy](https://www.cypressmountain.com/policies/uphill-policy) bans uphill travel in the downhill area. The config therefore sets `liftAccessOnly`, so no line needs a climb.
- **Not verified:** Review limits are drawn by hand from artistic trail maps or resort rules, so their edges are approximate. Lidar covers 44% of the map and it has no cliff flags. A line avoids a cliff only if OpenStreetMap maps it or the coarse model is too steep there. ParcelMap BC is not a legal survey, and land without a parcel counts as Crown land. Two lines are in the Montizambert Creek community watershed. No ban on skiers was found there. Temporary closures and leases are not included. Nobody has checked the lines on the ground, and they give no right of access.
