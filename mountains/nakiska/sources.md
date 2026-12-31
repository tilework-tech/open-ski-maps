# Nakiska · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Extract and checks dated 2026-12-30.

- OpenStreetMap has no outline of the ski area. The map takes the runs and lifts that connect to its center.
- The [patrol platter](https://www.openstreetmap.org/way/1325579254) is private and left out. The [Gold Chair](https://liftblog.com/nakiska-ab/) is detachable.
- OpenStreetMap names neither magic carpet. The resort calls them Monster and Ninja, but no open source shows which is which, so they have no status.
- The Rabbit Track is tagged as freeride and stays in Backcountry.
- No open lidar covers this map: the NRCan HRDEM 1 m mosaic is empty here. [NRCan MRDEM-30](https://open.canada.ca/data/en/dataset/18752265-bda3-498c-a4ba-9dfe68cb98da), a 30 m ground model, supplies the terrain, so the map shows no cliff flags.
- Land: Alberta designated the [Nakiska All-Season Resort Area](https://www.alberta.ca/system/files/ts-all-season-resort-area-map-nakiska.pdf) in December 2025. It borders the Evan-Thomas Provincial Recreation Area and Bow Valley Wildland Provincial Park, which are open to the public. The [Centennial Ridge trail](https://albertaparks.ca/parks/kananaskis/kananaskis-country/advisories-public-safety/annual-trail-closures) closes from April 1 to June 21. The resort [discourages leaving the ski area](https://skinakiska.com/discover-nakiska/mountain-safety/).
- None of the 18 computed ski lines or the ways up to them crosses mapped quarry, landfill, industrial, military or private land. [ski-line-exclusions.json](ski-line-exclusions.json) keeps them off the one [cliff](https://www.openstreetmap.org/way/1327141997) that OpenStreetMap maps here. A separate search found no mapped ski area gate.
- The nearest climate station gives the time zone of Winnipeg, so the config names the zone of Alberta.
- The [report](https://skinakiska.com/refresh/refresh.php) shares the system of Fernie and Kimberley and dates its lifts. Its [list of open runs](https://skinakiska.com/conditions/open-runs-report/) has no date. It counts only while the dated report gives the same number of open runs. A run that is not on the list has no status. The date of the bowls is from last season, so they are left out.
