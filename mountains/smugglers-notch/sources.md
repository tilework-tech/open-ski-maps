# Smugglers’ Notch Resort · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, extract of 2026-12-26. Terrain flags have no field verification.

## References

- Notch: <https://www.vtstateparks.com/parks/smugglers-notch>
- BlackHole: <https://www.onthesnow.com/northern-vermont/smugglers-notch-resort/trailmap>
- SterlingTBar: <https://liftblog.com/sterling-t-bar-smugglers-notch-vt/>
- Worldcover: ESA WorldCover 2021 v200 · CC BY 4.0
- Boundary: <https://www.openstreetmap.org/way/1228354294>
- Osm: <https://download.geofabrik.de/north-america/us/vermont/vermont-261226.osm.pbf>
- Lifts: <https://www.skiresort.info/ski-resort/smugglers-notch/ski-lifts/>

## Terrain

USGS 3DEP 1 m lidar, 6 tiles: VT_Statewide_A23.

## Computed ski lines

Checked on 2026-12-31.

- `ski-line-exclusions.json` (ODbL) holds the land that is neither inside the [ski area](https://www.openstreetmap.org/way/1228354294) nor public. It is stored as rectangles of 20 m cells. Public land comes from [PAD-US 4.1](https://doi.org/10.5066/P96WBCHS) of the U.S. Geological Survey, public domain. Ground within 11 m of a mapped run or lift always stays open. The file also holds each closure below that lies on open ground.
- The one computed ski line stays inside the ski area and off the closures listed below.
- Closures: the quarry, landfill, industrial, military, reservoir and closed areas and the cliffs in OpenStreetMap (ODbL), [Superfund boundaries](https://www.epa.gov/superfund/superfund-data-and-reports) from EPA and [mine features](https://doi.org/10.5066/F78W3CHG) from USGS (80 m around each point), both public domain. No line crosses one.
- Not verified: property lines on the ground, forest orders and seasonal closures. Hike zones and cut-back lines still show closed and private land, and public ownership alone does not prove access.
