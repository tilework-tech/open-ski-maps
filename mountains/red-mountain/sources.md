# RED Mountain Resort · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, Overpass extract of 2026-12-29. Terrain flags have no field verification.

## References

Read on 2026-12-29, for facts only:

- Boundary: <https://www.openstreetmap.org/way/397735832>
- Lifts, run names and status: <https://www.redresort.com/report/>
- Boundary rules and gates: <https://www.redresort.com/safety-awareness/> and <https://www.redresort.com/backcountry-touring/>
- Dining and night skiing: <https://www.redresort.com/dining/> and <https://www.redresort.com/hours/>
- Avalanche forecast: <https://avalanche.ca/>

## Reviewed

- OpenStreetMap maps no backcountry gate. The resort places one at the fork of Silver Sheep and Rino’s Run, where the two mapped runs share a point, so the map marks that point as approximate. The resort also names a gate at Long May You Run, but not where it stands, so the map leaves it out.
- OpenStreetMap grades The Chute Show as freeride. The resort lists it as a run on Grey Mountain and grades it double black, so it is an expert run.
- The runs on Mount Kirkup are reached by snowcat. No lift goes there.
- The report names a run Huckleberry Flats where the map has Indian Flats. No source says that they are the same, so the map keeps its name and shows no status for it.
- The resort runs the T-Bar and the Magic Carpet at night. OpenStreetMap maps no lit run.

## Terrain

[LidarBC](https://lidar.gov.bc.ca/) 1 m lidar from 2018 covers 89% of the map. [NRCan MRDEM-30](https://open.canada.ca/data/en/dataset/18752265-bda3-498c-a4ba-9dfe68cb98da), a 30 m ground model, fills the rest, on the edges away from the lifts.

## Live status

The report page loads one file with every lift and run, and another with the snow at the weather station. Runs keep their own status after the lifts close for the day. The date is the newest time of any lift or run.

## Ski lines

Refreshed on 2026-12-31. [ski-line-exclusions.json](ski-line-exclusions.json) keeps the 18 computed ski lines off the ground described here. No line crosses it. Hike zones and cut-back lines still show it.

- **Private land:** land outside the ski area that [ParcelMap BC](https://catalogue.data.gov.bc.ca/dataset/parcelmap-bc-parcel-fabric) does not list as provincial or local government land is excluded, as rectangles of 20 m cells with a 10 m margin. The ski area mapped in OpenStreetMap and 40 m around the runs and lifts stay open to the lines. Contains information licensed under the [Open Government Licence – British Columbia](https://www2.gov.bc.ca/gov/content?id=A519A56BC2BF44E4A008B33FCF527F61).
- **Closures:** The trail map allows no access between Red and Granite below Southside Road, so a review limit covers that ground. It was read from an [older copy](https://www.snow-forecast.com/resorts/Red-Mountain/pistemap), because the site refuses programs.
- **Other mapped ground:** from OpenStreetMap, 2 quarries and major roads with 55 m on each side.
- **Uphill travel:** The [safety page](https://www.redresort.com/safety-awareness/) allows no hiking or touring inside the boundary. The config therefore sets `liftAccessOnly`, so no line needs a climb.
- **Not verified:** Review limits are drawn by hand from artistic trail maps or resort rules, so their edges are approximate. ParcelMap BC is not a legal survey, and land without a parcel counts as Crown land. Most lines are in the Topping Creek community watershed, as is much of the resort, and one is in the West Little Sheep Creek watershed. A [2008 report](https://www.bctwa.org/ToppingReport-July9-08.pdf) shows a no-trespassing sign at the intake, and the city’s current rule was not found. No ban on skiers was found there. Temporary closures and leases are not included. Nobody has checked the lines on the ground, and they give no right of access.
