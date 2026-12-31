# Belleayre Mountain Ski Center · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, extract of 2026-12-26. Terrain flags have no field verification.

## References

- Boundary: <https://www.openstreetmap.org/relation/6373343>
- Osm: <https://download.geofabrik.de/north-america/us/new-york/new-york-261226.osm.pbf>
- Worldcover: ESA WorldCover 2021 v200 · CC BY 4.0
- Highmount: <https://extapps.dec.ny.gov/docs/lands_forests_pdf/belleayreamend2pt1.pdf#page=84>
- Nordic: <https://extapps.dec.ny.gov/docs/lands_forests_pdf/bellhikebike.pdf#page=9>
- Lift · types: <https://liftblog.com/belleayre-ny/>
- Lift · names: <https://orda.org/wp-content/uploads/sites/7/2025/08/Venue-Naming-Reference-Guide-August-2025.pdf>

## Terrain

USGS 3DEP 1 m lidar, 13 tiles: NY_FEMAR2_Central_2018_D19, NY_Sandy_Ul_Du_Or_2013, NY_SouthEast4County_A22.

## Access review · 31 December 2026

The one computed ski line stays on the ski area mapped in OpenStreetMap and on land that the layer below lists as open public land. `ski-line-exclusions.json` holds everything else.

- **Rules:** A search excerpt of the resort’s [uphill page](https://www.belleayre.com/todo/uphill-program/) limits climbs to set routes. The page itself refuses programs, so read it before you change this. `liftAccessOnly` therefore keeps the lines on ground that needs no climb. State law tells skiers [not to ski in any area not designated for skiing](https://www.nysenate.gov/legislation/laws/GOB/18-105). We found no list of designated ground, so the lines are not matched to one.
- **Land:** [New York State DEC Lands](https://services6.arcgis.com/DZHaqZm9cxOD4CWM/arcgis/rest/services/NYS_DEC_Lands/FeatureServer/0), public use “Y”, with a 12 m margin. Private inholdings, conservation easements and New York City watershed land all count as closed, although the city opens some of its land.
- **Closures:** [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL 1.0) for quarries, landfills, industrial and military land, closed areas, watershed land, cliffs with a 10 m margin, and, outside the ski area, major roads (55 m) and railways (30 m). [EPA Superfund boundaries](https://www.epa.gov/superfund/superfund-data-and-reports) list no site here. Lines keep 80 m from the mine features in [USGS USMIN](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer) (public domain).
- **Not verified:** temporary closures, and posted land inside the mapped ski area. Hike zones and cut-back lines ignore these limits. Public ownership alone does not prove access.
