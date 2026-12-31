# Harper Mountain · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Extract and checks dated 2026-12-31.

- **Status:** the [website](https://harpermountain.com/hours/) lists daily opening in the 2026-27 holidays. Everyone may ski.
- The lift names follow the resort's [trail map](https://harpermountain.com/wp-content/uploads/2020/10/Map-Only-Web.jpg). It lists the [Huser](https://www.openstreetmap.org/way/101303253) as a triple chair. The [Tube Tow](https://www.openstreetmap.org/way/1100753271) serves the tubing park and is left out.
- OpenStreetMap has Bush Wacker where the trail map has Bush Whacker. The config follows the trail map. No lines or ratings come from the resort.
- [Night skiing](https://harpermountain.com/night-skiing/) runs on Spillway, Midway and the terrain park. OpenStreetMap marks these and three others near the lodge as lit.
- No 1 m lidar covers the ski area. NRCan MRDEM-30 (OGL Canada 2.0) supplies the ground, so the map marks no cliffs. A note says so.
- The map shows no live status. This hill is outside the resorts that the project reads.

## Ski lines

[ski-line-exclusions.json](ski-line-exclusions.json) keeps the 12 computed ski lines off the ground described here. No line crosses it. Hike zones and cut-back lines still show it.

- **Boundary:** the resort asks skiers to [stay in bounds](https://harpermountain.com/mountain-safety/). The lines stay inside its controlled recreation area, Crown land file 0335335 in the [Crown tenures of British Columbia](https://catalogue.data.gov.bc.ca/dataset/tantalis-crown-tenures).
- **Private land:** the file also holds land that [ParcelMap BC](https://catalogue.data.gov.bc.ca/dataset/parcelmap-bc-parcel-fabric) does not list as provincial or local government land. The nearest is more than 900 m from a line. Contains information licensed under the [Open Government Licence – British Columbia](https://www2.gov.bc.ca/gov/content?id=A519A56BC2BF44E4A008B33FCF527F61).
- **Uphill travel:** the safety page says that uphill skiing is not permitted. The [touring page](https://harpermountain.com/touring/) sells a ticket for one marked route, Powder Hwy. `liftAccessOnly` therefore keeps the lines on ground that a lift serves, without a way up.
- **Water supply:** the hill lies in the Paul and Paul Lake community watersheds. We found no ban on skiing in them.
- **Other checks:** no line crosses Kamloops 1 reserve, a quarry, a grazing or home lease, or the one [cliff](https://www.openstreetmap.org/way/1580003843) that OpenStreetMap maps, 1.6 km from the lines.
- **Not verified:** the 30 m model smooths the ground, so cliffs and short steep pitches may be missing. ParcelMap BC is not a legal survey. Nobody has checked the lines on the ground, and they give no right of access.
