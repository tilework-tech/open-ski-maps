# Gore Mountain · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, extract of 2026-12-26. Terrain flags have no field verification.

## References

- Quad: <https://liftblog.com/north-gore-mountain-ny/>
- Hudson: <https://liftblog.com/hudson-gore-mountain-ny-2/>
- Gondola: <https://extapps.dec.ny.gov/docs/lands_forests_pdf/gore2018ump5.pdf#page=18>
- Glades: <https://adirondackalpinelodge.com/gore-mountain-glades-101-myriad-options-for-all/>
- Tour: <https://public.warrencountyny.gov/gis/maps/Ski%20Bowl%20Connector%20-%20Johnsburg.pdf>
- Worldcover: ESA WorldCover 2021 v200 · CC BY 4.0
- Stations: <https://api.weather.gov/points/43.673,-74.0489>
- Stations: <https://api.weather.gov/points/43.673,-74.0075>
- Lit run · 252291354: <https://www.visitlakegeorge.com/listing/north-creek-ski-bowl/1484/>

## Terrain

USGS 3DEP 1 m lidar, 4 tiles: NY_NH_Gaps_D24.

## Access review · 31 December 2026

The 5 computed ski lines stay on the ski area mapped in OpenStreetMap and on land that the layer below lists as open public land. `ski-line-exclusions.json` holds everything else.

- **Rules:** A search excerpt of the resort’s [uphill page](https://goremountain.com/uphill-at-the-ski-bowl/) limits climbs to set routes. The page itself refuses programs, so read it before you change this. `liftAccessOnly` therefore keeps the lines on ground that needs no climb. State law tells skiers [not to ski in any area not designated for skiing](https://www.nysenate.gov/legislation/laws/GOB/18-105). We found no list of designated ground, so the lines are not matched to one.
- **Land:** [New York State DEC Lands](https://services6.arcgis.com/DZHaqZm9cxOD4CWM/arcgis/rest/services/NYS_DEC_Lands/FeatureServer/0), public use “Y”, with a 12 m margin. Private inholdings, conservation easements and New York City watershed land all count as closed, although the city opens some of its land.
- **Closures:** [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL 1.0) for quarries, landfills, industrial and military land, closed areas, watershed land, cliffs with a 10 m margin, and, outside the ski area, major roads (55 m) and railways (30 m). [EPA Superfund boundaries](https://www.epa.gov/superfund/superfund-data-and-reports) list no site here. Lines keep 80 m from the mine features in [USGS USMIN](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer) (public domain).
- **Not verified:** temporary closures, and posted land inside the mapped ski area. Hike zones and cut-back lines ignore these limits. Public ownership alone does not prove access.
