# Fairmont Hot Springs · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Extract and checks dated 2026-12-31.

- **Status:** the [resort's page](https://www.fairmonthotsprings.com/fairmont-hot-springs-ski-area) says that the hill is open with the carpet and the platter, and that the chair opens soon. The chair [failed two inspections](https://www.columbiavalleypioneer.com/chairlift-finally-opens-at-fairmont-ski-hill) last season and opened on 19 February 2026. Everyone may ski.
- The page lists the same three lifts as OpenStreetMap. The [Sundance chair](https://www.openstreetmap.org/way/258194983) is a triple.
- The page calls the terrain parks "tentatively closed for the 2026/2027 season". The map marks its three park lines as out of service. Remove `outOfService` when they open.
- OpenStreetMap tags [Moonshine](https://www.openstreetmap.org/way/305921473) as lit, but the resort lists only day hours. The map shows no night skiing.
- [Ski Out](https://www.openstreetmap.org/way/1126769627) leads west to the resort below the hill, as on the resort's trail map. No lines or ratings come from the resort.
- NRCan and LidarBC surveys cover 97% of the terrain at 1 m. MRDEM-30 fills the rest.
- The time zone is Mountain Time, like the rest of the Columbia Valley. The nearest climate station suggested Pacific Time.
- The map shows no live status. This hill is outside the resorts that the project reads.

## Ski lines

[ski-line-exclusions.json](ski-line-exclusions.json) keeps the 8 computed ski lines off the ground described here. No line crosses it. Hike zones and cut-back lines still show it.

- **Private land:** the file holds land outside the ski area that [ParcelMap BC](https://catalogue.data.gov.bc.ca/dataset/parcelmap-bc-parcel-fabric) does not list as provincial or local government land. The nearest is 40 m from a line. The ski hill itself is Crown land.
- **Water supply:** the Cold Spring and Tatley [community watersheds](https://catalogue.data.gov.bc.ca/dataset/community-watersheds-current) are excluded outside the ski area and 40 m around its runs and lifts. We found no ban on skiing in them, but no line needs them.
- **Crown land with another use:** two proposed treaty areas, a waste site and a communication site from the [Crown tenures of British Columbia](https://catalogue.data.gov.bc.ca/dataset/tantalis-crown-tenures) are excluded too. Contains information licensed under the [Open Government Licence – British Columbia](https://www2.gov.bc.ca/gov/content?id=A519A56BC2BF44E4A008B33FCF527F61).
- **Cliffs:** lidar flags cliffs on the map, and the lines avoid them. The three cliffs in OpenStreetMap are 1 km or more from every line.
- **Uphill travel:** the resort allows skinning and hiking only before the hill opens for the day. `liftAccessOnly` therefore starts every line where a lift leads, without a way up. A note says so.
- **Way back:** four lines end on Ski Out, below every lift. It leads down to the resort, not back to a lift. A note says so.
- **Not verified:** we found no boundary policy. One line leaves the controlled recreation area for other Crown land. ParcelMap BC is not a legal survey, and land without a parcel counts as Crown land. Nobody has checked the lines on the ground, and they give no right of access.
