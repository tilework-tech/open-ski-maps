# Burke Mountain · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, extract of 2026-12-26. Terrain flags have no field verification.

## References

- Boundary: <https://www.openstreetmap.org/way/1094524069>
- Osm: <https://download.geofabrik.de/north-america/us/vermont/vermont-261226.osm.pbf>
- Worldcover: ESA WorldCover 2021 v200 · CC BY 4.0
- Uphill: <https://www.uphillnewengland.org/partner-mountains/burke-mountain>
- Glades: <https://nyskiblog.com/directory/vt-ski-areas/burke-mountain/>
- Kingdom: <https://www.kingdomtrails.org/cross-country-ski-trails>
- Victory: <https://anrmaps.vermont.gov/websites/wma/maps/Victory%20Basin.pdf>
- Lift · types: <https://www.skiresort.info/ski-resort/burke-mountain/ski-lifts/>

## Terrain

USGS 3DEP 1 m lidar, 4 tiles: VT_Statewide_A23.

## Computed ski lines

Checked on 2026-12-31.

- The [safety policy](https://skiburke.com/the-mountain/winter/safety-policy) does not allow skiing outside the resort boundary. `ski-line-exclusions.json` (ODbL) therefore holds everything outside the [ski area](https://www.openstreetmap.org/way/1094524069), as rectangles of 20 m cells. Ground within 11 m of a mapped run or lift always stays open.
- All 3 computed ski lines stay inside the ski area and off the closures listed below.
- Closures: the quarry, landfill, industrial, military, reservoir and closed areas and the cliffs in OpenStreetMap (ODbL), [Superfund boundaries](https://www.epa.gov/superfund/superfund-data-and-reports) from EPA and [mine features](https://doi.org/10.5066/F78W3CHG) from USGS (80 m around each point), both public domain. No line crosses one.
- Not verified: property lines on the ground, forest orders and seasonal closures. Hike zones and cut-back lines still show closed and private land, and public ownership alone does not prove access.
