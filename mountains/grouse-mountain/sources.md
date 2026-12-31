# Grouse Mountain · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Extract and checks dated 2026-12-30.

- The [handle tow](https://www.openstreetmap.org/way/1120473840) is mapped as Side Cut Handle Tow. The [status report](https://www.grousemountain.com/current_conditions) calls it Short Cut Handle Tow. A [short run](https://www.openstreetmap.org/way/1122811645) that joins Centennial has its name misspelled in OpenStreetMap.
- The [Jib Park](https://www.openstreetmap.org/way/1352837826) starts on Paradise, so it takes the report’s Paradise Jib Park. The other four parks of the [park guide](https://www.grousemountain.com/terrain-parks) have no outline in OpenStreetMap.
- The lines under the Inferno and Olympic chairs are tagged as freeride and are not on the resort’s run list. They stay in Backcountry with a label.
- The [Capilano Watershed](https://www.openstreetmap.org/relation/13691312) west of the resort is closed to the public. The [Grouse Mountain Regional Park plan](https://metrovancouver.org/services/regional-parks/Documents/grouse-mountain-regional-park-management-plan-2018.pdf) says that it is closed to protect drinking water. Its outline in [ski-line-exclusions.json](ski-line-exclusions.json) keeps computed ski lines out. Mapped tracks that lie at least half inside carry a label. The [Snowshoe Grind](https://www.openstreetmap.org/way/39996490), a public trail along the edge, does not. The hike zones and one cut-back line still cover the watershed, and a note on the map says so.
- A separate search found no mapped ski area gate. The computed ski lines have no field verification and imply no right of access. No ski line crosses mapped quarry, landfill, industrial or military land.
- NRCan HRDEM 1 m lidar (Lower Mainland 2016) covers 34% of the map. NRCan MRDEM-30, a 30 m ground model, fills the rest, so the map shows no cliff flags and the pitch of the upper runs is smoother than the ground. See [data licences](../DATA.md).
- The report gives no date. Lifts on standby count as on hold. An open run with a note such as “To Midstation” is partly open, because only a part is meant. It lists Blazes and Upper Blazes, and Side Cut and Lower Side Cut, where the map has one name, so the run is partly open when only one of the two is.

## Ski lines

Refreshed on 2026-12-31. [ski-line-exclusions.json](ski-line-exclusions.json) keeps the only computed ski line off the ground described here. The line does not cross any of it. Hike zones and cut-back lines still show it.

- **Private land:** land outside the ski area that [ParcelMap BC](https://catalogue.data.gov.bc.ca/dataset/parcelmap-bc-parcel-fabric) does not list as provincial or local government land is excluded, as rectangles of 20 m cells with a 10 m margin. The ski area mapped in OpenStreetMap and 40 m around the runs and lifts stay open to the lines. Contains information licensed under the [Open Government Licence – British Columbia](https://www2.gov.bc.ca/gov/content?id=A519A56BC2BF44E4A008B33FCF527F61).
- **Closures:** The [trail map](http://files.grousemountain.com/Maps/InfoboardWinterMap_2025-Web%20Size.pdf) puts “Closed” signs along the whole boundary, so a review limit closes everything outside it. Four more cover its permanently closed areas. The [glades](https://www.openstreetmap.org/way/1497392515) and two lift lines that OpenStreetMap marks as no access are excluded too, as is the Capilano Watershed. Of the earlier 16 lines, 13 crossed private land.
- **Other mapped ground:** from OpenStreetMap, 62 cliffs, 2 quarries, 8 industrial areas and 1 construction site.
- **Uphill travel:** No uphill policy was found. No line needs a climb.
- **Not verified:** Review limits are drawn by hand from artistic trail maps or resort rules, so their edges are approximate. Lidar covers 34% of the map and it has no cliff flags. A line avoids a cliff only if OpenStreetMap maps it or the coarse model is too steep there. ParcelMap BC is not a legal survey, and land without a parcel counts as Crown land. Temporary closures and leases are not included. Nobody has checked the lines on the ground, and they give no right of access.
