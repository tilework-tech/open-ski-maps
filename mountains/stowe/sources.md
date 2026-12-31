# Stowe Mountain Resort · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, extract of 2026-12-26. Terrain flags have no field verification.

## References

- Notch: <https://www.vtstateparks.com/parks/smugglers-notch>
- OverEasy: <https://liftblog.com/over-easy-stowe-vt/>
- Derby: <https://www.openstreetmap.org/way/684185091>
- Worldcover: ESA WorldCover 2021 v200 · CC BY 4.0
- Boundary: <https://www.openstreetmap.org/way/620836496>
- Osm: <https://download.geofabrik.de/north-america/us/vermont/vermont-261226.osm.pbf>
- Lifts: <https://www.skiresort.info/ski-resort/stowe/ski-lifts/>
- Mansfield: <https://fpr.vermont.gov/mt-mansfield-state-forest-0>

## Terrain

USGS 3DEP 1 m lidar, 6 tiles: VT_Statewide_A23.

## Computed ski lines

Checked on 2026-12-31.

- `ski-line-exclusions.json` (ODbL) holds the land that is neither inside the [ski area](https://www.openstreetmap.org/way/620836496) nor public. It is stored as rectangles of 20 m cells. Public land comes from [PAD-US 4.1](https://doi.org/10.5066/P96WBCHS) of the U.S. Geological Survey, public domain. Ground within 11 m of a mapped run or lift always stays open. The file also holds each closure below that lies on open ground. The land of the [Trapp Family Lodge](https://www.openstreetmap.org/way/1363367352) and the Stowe town forests stay out, because no federal layer lists them as open.
- All 11 computed ski lines, and the ways up to them, stay inside the ski area or on public land, and off the closures listed below. Vermont's own [state land](https://anrmaps.vermont.gov/arcgis/rest/services/Open_Data/OPENDATA_ANR_CADASTRAL_SP_NOCACHE_v2/MapServer/39) and [protected land](https://services1.arcgis.com/BkFxaEFNwHqX3tAw/arcgis/rest/services/FS_VCGI_OPENDATA_Cadastral_PROTECTEDLND_poly_SP_v2/FeatureServer/0) layers agree.
- Part of the Mount Mansfield ridge belongs to the University of Vermont, which [allows](https://www.uvm.edu/d10-files/documents/2026-10/UVM_PublicResources.pdf) hiking, snowshoeing and cross-country skiing there. It does not mention other skiing, and Vermont's layers do not state the access. The resort asks skiers to cross the summit only on [thick and stable snow](https://www.stowe.com/the-mountain/about-the-mountain/mountain-safety.aspx), because rare plants grow there.
- [Uphill travel](https://www.stowe.com/the-mountain/about-the-mountain/uphill-access-policy.aspx) inside the resort follows designated routes at set hours. Four lines need a climb, and each way up leaves the ski area within its first 25 m.
- The [Ethan Allen Range](https://www.openstreetmap.org/way/510742171) of the Vermont National Guard touches the southwest of the map. The file excludes it.
- Closures: the quarry, landfill, industrial, military, reservoir and closed areas and the cliffs in OpenStreetMap (ODbL), [Superfund boundaries](https://www.epa.gov/superfund/superfund-data-and-reports) from EPA and [mine features](https://doi.org/10.5066/F78W3CHG) from USGS (80 m around each point), both public domain. No line crosses one.
- Not verified: property lines on the ground, forest orders and seasonal closures. Hike zones and cut-back lines still show closed and private land, and public ownership alone does not prove access.
