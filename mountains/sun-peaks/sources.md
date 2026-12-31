# Sun Peaks · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, Overpass extract of 2026-12-29. Terrain flags have no field verification.

## References

Read on 2026-12-29, for facts only:

- Boundary: <https://www.openstreetmap.org/way/1138470815>
- Lift and trail names: <https://www.sunpeaksresort.com/ski-ride/weather-conditions-cams/lifts-trail-status>
- Avalanche forecast: <https://avalanche.ca/>

## Reviewed

- The time zone is Pacific. The nearest climate station carries Mountain time, so the config names it.
- The Tube Time carpet is left out.
- OpenStreetMap draws the Morrisey Platter as the loop of its rope. The map keeps the way up.
- OpenStreetMap maps one lit run, Gentle Giant.
- OpenStreetMap maps no backcountry gate, so the map shows none.

## Terrain

[LidarBC](https://lidar.gov.bc.ca/) 1 m lidar covers the south edge, 8% of the map. [NRCan MRDEM-30](https://open.canada.ca/data/en/dataset/18752265-bda3-498c-a4ba-9dfe68cb98da), a 30 m ground model, fills the rest. Against the lidar it is off by 3.6 m (standard deviation). No cliff flags are shown.

## Live status

The status page has one mark for each run. Its legend lists “groomed” beside “open”, so a groomed run is an open one.

## Ski lines

Refreshed on 2026-12-31. [ski-line-exclusions.json](ski-line-exclusions.json) keeps the 18 computed ski lines off the ground described here. No line crosses it. Hike zones and cut-back lines still show it.

- **Private land:** land outside the ski area that [ParcelMap BC](https://catalogue.data.gov.bc.ca/dataset/parcelmap-bc-parcel-fabric) does not list as provincial or local government land is excluded, as rectangles of 20 m cells with a 10 m margin. The ski area mapped in OpenStreetMap and 40 m around the runs and lifts stay open to the lines. Contains information licensed under the [Open Government Licence – British Columbia](https://www2.gov.bc.ca/gov/content?id=A519A56BC2BF44E4A008B33FCF527F61).
- **Closures:** The [West Bowl trail map](https://www.sunpeaksresort.com/sites/default/files/2025-10/sun-peaks-resort-west-bowl-trail-map-winter-2025-26.pdf) marks a permanently closed area outside the boundary. A review limit closes all ground on that side of the ski area.
- **Other mapped ground:** from OpenStreetMap, 1 construction site.
- **Uphill travel:** The [boundary page](https://www.sunpeaksresort.com/ski-resort-boundary-backcountry-safety) prohibits uphill travel inside the ski area. The config therefore sets `liftAccessOnly`, so no line needs a climb.
- **Not verified:** Review limits are drawn by hand from artistic trail maps or resort rules, so their edges are approximate. Lidar covers 8% of the map and it has no cliff flags. A line avoids a cliff only if OpenStreetMap maps it or the coarse model is too steep there. ParcelMap BC is not a legal survey, and land without a parcel counts as Crown land. Temporary closures and leases are not included. Nobody has checked the lines on the ground, and they give no right of access.
