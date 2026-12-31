# Pico Mountain · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, extract of 2026-12-26. Terrain flags have no field verification.

## References

- Uphill: <https://www.uphillnewengland.org/partner-mountains/pico-mountain>
- Outpost: <https://www.openstreetmap.org/way/1582405405>
- Bonanza: <https://unofficialnetworks.com/2026/11/25/pico-mountain-chair-replacement/>
- Lodge: <https://www.openstreetmap.org/way/731952318>
- Worldcover: ESA WorldCover 2021 v200 · CC BY 4.0

## Terrain

USGS 3DEP 1 m lidar, 9 tiles: VT_Statewide_A23.

## Computed ski lines

Checked on 2026-12-31.

- `ski-line-exclusions.json` (ODbL) holds the land that is neither inside the ski areas of [Pico](https://www.openstreetmap.org/way/1094586461) and [Killington](https://www.openstreetmap.org/way/1228774360) nor public. It is stored as rectangles of 20 m cells. Public land comes from [PAD-US 4.1](https://doi.org/10.5066/P96WBCHS) of the U.S. Geological Survey and the [ownership layer](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_BasicOwnership_02/MapServer/0) of the U.S. Forest Service, both public domain. Ground within 11 m of a mapped run or lift always stays open. The file also holds each closure below that lies on open ground.
- All 4 computed ski lines stay inside the ski area and off the closures listed below.
- PAD-US does not know the public access to the Rutland City Forest, and part of the map drains to the city's water intake on Mendon Brook. No line may enter that forest.
- Closures: the quarry, landfill, industrial, military, reservoir and closed areas and the cliffs in OpenStreetMap (ODbL), [Superfund boundaries](https://www.epa.gov/superfund/superfund-data-and-reports) from EPA and [mine features](https://doi.org/10.5066/F78W3CHG) from USGS (80 m around each point), both public domain. No line crosses one.
- Not verified: property lines on the ground, forest orders and seasonal closures. Hike zones and cut-back lines still show closed and private land, and public ownership alone does not prove access.
