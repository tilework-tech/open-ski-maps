# Snowshoe Mountain · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, extract of 2026-12-27. Terrain flags have no field verification.

## References

- Osm: <https://overpass-api.de/api/interpreter>
- Worldcover: ESA WorldCover 2021 v200 · CC BY 4.0
- Stats: <https://www.snowshoemtn.com/mountain-info/mountain-stats>
- Guide: <https://blog.snowshoemtn.com/discover-snowshoe/your-first-time-at-snowshoe-the-complete-guide/>
- Cabin: <https://www.snowshoemtn.com/things-to-do/dining/arbuckles>
- Silver: <https://www.snowshoemtn.com/plan-your-trip/lodging/silver-creek>
- Uphill: <https://www.snowshoemtn.com/things-to-do/activities/uphill-skiing>
- Boundary: <https://www.openstreetmap.org/way/1244062674>
- Boundary: <https://www.openstreetmap.org/way/1311361876>

## Terrain

USGS 3DEP 1 m lidar, 6 tiles: WV_FEMA_R3_East_2016, WV_FEMAHQ_2018_D18.

## Access review · 31 December 2026

The 5 computed ski lines stay on the ski area mapped in OpenStreetMap and on land that the layer below lists as open public land. `ski-line-exclusions.json` holds everything else.

- **Rules:** The resort allows climbs [on listed trails only](https://www.snowshoemtn.com/-/media/snowshoe/pdfs/uphill-access-policy-2122.pdf). That policy is from 2021–22. `liftAccessOnly` therefore keeps the lines on ground that needs no climb.
- **Land:** [USDA Forest Service ownership](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_BasicOwnership_01/MapServer/0) (public domain), with a 12 m margin. State park, wildlife refuge and preserve land counts as closed.
- **Closures:** [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL 1.0) for quarries, landfills, industrial and military land, closed areas, watershed land, cliffs with a 10 m margin, and, outside the ski area, major roads (55 m) and railways (30 m). [EPA Superfund boundaries](https://www.epa.gov/superfund/superfund-data-and-reports) list no site here. Lines keep 80 m from the mine features in [USGS USMIN](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer) (public domain).
- **Not verified:** temporary closures, and private lots inside the mapped ski area. Hike zones and cut-back lines ignore these limits. Public ownership alone does not prove access.
