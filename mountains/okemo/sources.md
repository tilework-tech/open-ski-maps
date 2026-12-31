# Okemo Mountain Resort · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, extract of 2026-12-26. Terrain flags have no field verification.

## References

- Buckhorn: <https://www.okemozone.com/trails/buckhorn>
- Evergreen: <https://www.okemozone.com/lifts/evergreen-summit-express>
- Quantum: <https://newenglandskiindustry.com/viewstory.php?storyid=938>
- Lodges: <https://en.wikipedia.org/wiki/Okemo_Mountain#Lodges>
- Uphill: <https://skivermont.com/uphill-travel>

## Terrain

USGS 3DEP 1 m lidar, 4 tiles: VT_Statewide_A23.

## Computed ski lines

Checked on 2026-12-31.

- `ski-line-exclusions.json` (ODbL) holds the land that is neither inside the [ski area](https://www.openstreetmap.org/way/1236284348) nor public. It is stored as rectangles of 20 m cells. Public land comes from [PAD-US 4.1](https://doi.org/10.5066/P96WBCHS) of the U.S. Geological Survey and the [ownership layer](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_BasicOwnership_02/MapServer/0) of the U.S. Forest Service, both public domain. Ground within 11 m of a mapped run or lift always stays open. The file also holds each closure below that lies on open ground. PAD-US does not know the access to part of Okemo State Forest, but Vermont lists it as public with limits.
- All 7 computed ski lines stay inside the ski area and off the closures listed below.
- Closures: the quarry, landfill, industrial, military, reservoir and closed areas and the cliffs in OpenStreetMap (ODbL), [Superfund boundaries](https://www.epa.gov/superfund/superfund-data-and-reports) from EPA and [mine features](https://doi.org/10.5066/F78W3CHG) from USGS (80 m around each point), both public domain. No line crosses one.
- Not verified: property lines on the ground, forest orders and seasonal closures. Hike zones and cut-back lines still show closed and private land, and public ownership alone does not prove access.
