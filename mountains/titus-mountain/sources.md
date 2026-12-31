# Titus Mountain · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, extract of 2026-12-26. Terrain flags have no field verification.

## References

- Boundary: <https://www.openstreetmap.org/way/691518491>
- Osm: <https://overpass-api.de/api/interpreter>
- Worldcover: ESA WorldCover 2021 v200 · CC BY 4.0
- Lifts: <https://liftblog.com/titus-mountain-ny/>
- Retired · chair · iI: <https://unofficialnetworks.com/2026/03/09/titus-mountain-fire-lift-shack/>
- Lift · inventory: <https://www.skiresort.com/en/ski-resort/titus-mountain/test-result/lifts-cable-cars/>
- Lodges: <https://static1.squarespace.com/static/633c4a9e700ecc046900dffb/t/6373e1dd9e5383040de83701/1668538856102/Upper%2BLodge%2BMenu.pdf#page=5>
- Lower · lodge: <https://nysgeohub.ny.gov/arcgis/rest/services/Address/NYS_Address_Points/MapServer/0/query?where=NYSAddressPointID%3D%27FRAN016699%27&outFields=AddressLabel%2CBusinessName&outSR=4326&f=geojson>
- Glades: <https://www.skicentral.com/titus.html>

## Terrain

USGS 3DEP 1 m lidar, 6 tiles: NY_FEMA_R2_B2_2016.

## Access review · 31 December 2026

No computed ski line is left. The search may use only the ski area mapped in OpenStreetMap and on land that the layer below lists as open public land. `ski-line-exclusions.json` holds everything else.

- **Rules:** The resort sells uphill tickets for [the side of its trails](https://www.titusmountain.com/xc-uphill-tickets). `liftAccessOnly` therefore keeps the lines on ground that needs no climb. State law tells skiers [not to ski in any area not designated for skiing](https://www.nysenate.gov/legislation/laws/GOB/18-105). We found no list of designated ground, so the lines are not matched to one.
- **Land:** [New York State DEC Lands](https://services6.arcgis.com/DZHaqZm9cxOD4CWM/arcgis/rest/services/NYS_DEC_Lands/FeatureServer/0), public use “Y”, with a 12 m margin. Private inholdings, conservation easements and New York City watershed land all count as closed, although the city opens some of its land.
- **Closures:** [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL 1.0) for quarries, landfills, industrial and military land, closed areas, watershed land, cliffs with a 10 m margin, and, outside the ski area, major roads (55 m) and railways (30 m). [EPA Superfund boundaries](https://www.epa.gov/superfund/superfund-data-and-reports) list no site here. Lines keep 80 m from the mine features in [USGS USMIN](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer) (public domain).
- **Not verified:** temporary closures, and posted land inside the mapped ski area. Hike zones and cut-back lines ignore these limits. Public ownership alone does not prove access.
