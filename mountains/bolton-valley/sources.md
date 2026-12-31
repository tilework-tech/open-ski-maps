# Bolton Valley · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, extract of 2026-12-26. Terrain flags have no field verification.

## References

- Catamount: <https://catamounttrail.org/ski-the-trail/ct-section-list/section-22-bolton-valley-to-trapp-family-lodge/>
- NightWays: <https://www.openstreetmap.org/way/235537174>
- NightWays: <https://www.openstreetmap.org/way/235537180>
- NightWays: <https://www.openstreetmap.org/way/235542434>
- NightWays: <https://www.openstreetmap.org/way/235542436>
- NightWays: <https://www.openstreetmap.org/way/235542439>
- Worldcover: ESA WorldCover 2021 v200 · CC BY 4.0
- Boundary: <https://www.openstreetmap.org/way/905237707>
- Osm: <https://download.geofabrik.de/north-america/us/vermont/vermont-261226.osm.pbf>
- Lifts: <https://www.skiresort.info/ski-resort/bolton-valley/test-result/lifts-cable-cars/>

## Terrain

USGS 3DEP 1 m lidar, 4 tiles: VT_Statewide_A23.

## Computed ski lines

Checked on 2026-12-31.

- `ski-line-exclusions.json` (ODbL) holds the land that is neither inside the [ski area](https://www.openstreetmap.org/way/905237707) nor public. It is stored as rectangles of 20 m cells. Public land comes from [PAD-US 4.1](https://doi.org/10.5066/P96WBCHS) of the U.S. Geological Survey, public domain, and from the [state forest](https://www.openstreetmap.org/relation/12249971) in OpenStreetMap, because PAD-US still names the land trust that passed the Nordic and backcountry land on to the state. Ground within 11 m of a mapped run or lift always stays open. The file also holds each closure below that lies on open ground.
- Without this file, the search draws two lines, and both cross private land beside the ski area, one of them with its way up for 800 m. It finds no other line that meets its rules, so the map has no **Ski lines** button. This says nothing about the resort's own glades and touring routes.
- The [Ethan Allen Range](https://www.openstreetmap.org/way/510742171) of the Vermont National Guard covers the northwest of the map. The file excludes it.
- Closures: the quarry, landfill, industrial, military, reservoir and closed areas and the cliffs in OpenStreetMap (ODbL), [Superfund boundaries](https://www.epa.gov/superfund/superfund-data-and-reports) from EPA and [mine features](https://doi.org/10.5066/F78W3CHG) from USGS (80 m around each point), both public domain. No line crosses one.
- Not verified: property lines on the ground, forest orders and seasonal closures. Hike zones and cut-back lines still show closed and private land, and public ownership alone does not prove access.
