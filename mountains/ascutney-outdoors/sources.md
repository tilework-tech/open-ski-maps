# Ascutney Outdoors · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, extract of 2026-12-27. Terrain flags have no field verification.

## References

- Osm: <https://overpass-api.de/api/interpreter>
- Worldcover: ESA WorldCover 2021 v200 · CC BY 4.0
- Operator: <https://www.ascutneyoutdoors.org/>
- Skiing: <https://www.ascutneyoutdoors.org/skiing/>
- Backcountry: <https://www.ascutneyoutdoors.org/backcountry/>
- Tubing: <https://www.ascutneyoutdoors.org/tubing/>

## Terrain

USGS 3DEP 1 m lidar, 23 tiles: NH_CT_River_North_L6_p3_2015, VT_Connecticut_River_2016, VT_Statewide_A23.

## Computed ski lines

Checked on 2026-12-31.

- `ski-line-exclusions.json` (ODbL) holds the land that is neither inside the [ski area](https://www.openstreetmap.org/way/1366784190) nor public. It is stored as rectangles of 20 m cells. Public land comes from [PAD-US 4.1](https://doi.org/10.5066/P96WBCHS) of the U.S. Geological Survey, public domain. Ground within 11 m of a mapped run or lift always stays open. The file also holds each closure below that lies on open ground.
- All 5 computed ski lines, and the ways up to them, stay inside the ski area or on public land, and off the closures listed below. Vermont's own [protected land layer](https://services1.arcgis.com/BkFxaEFNwHqX3tAw/arcgis/rest/services/FS_VCGI_OPENDATA_Cadastral_PROTECTEDLND_poly_SP_v2/FeatureServer/0) agrees.
- The upper mountain is the [West Windsor Town Forest](https://uvlt.org/2015/12/mount-ascutney-conserved-for-people-and-nature/), which an easement keeps open to the public. [Climb on the designated route](https://www.ascutneyoutdoors.org/backcountry/) by the lift. The ways up on this map are estimates and do not follow it. The easement also protects a drinking water source. No closure was found.
- Closures: the quarry, landfill, industrial, military, reservoir and closed areas and the cliffs in OpenStreetMap (ODbL), [Superfund boundaries](https://www.epa.gov/superfund/superfund-data-and-reports) from EPA and [mine features](https://doi.org/10.5066/F78W3CHG) from USGS (80 m around each point), both public domain. No line crosses one.
- Not verified: property lines on the ground, forest orders and seasonal closures. Hike zones and cut-back lines still show closed and private land, and public ownership alone does not prove access.
