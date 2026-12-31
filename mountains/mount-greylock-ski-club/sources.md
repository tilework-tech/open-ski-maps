# Mount Greylock Ski Club · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, extract of 2026-12-27. Terrain flags have no field verification.

## References

- Osm: <https://overpass-api.de/api/interpreter>
- Catalog: <https://tnmaccess.nationalmap.gov/api/v1/products?datasets=Digital%20Elevation%20Model%20(DEM)%201%20meter&bbox=-73.29699,42.57118,-73.13119,42.69360&outputFormat=JSON>
- Worldcover: ESA WorldCover 2021 v200 · CC BY 4.0
- Operator: <http://www.mtgreylockskiclub.com/>
- Faq: <http://www.mtgreylockskiclub.com/faq.htm>
- Map: <http://www.mtgreylockskiclub.com/images/trailmap2025.jpg>
- Access: <http://www.mtgreylockskiclub.com/membership.info.htm>
- Road: <http://www.mtgreylockskiclub.com/directions.htm>
- Terrain: <http://www.mtgreylockskiclub.com/trails.htm>
- State: <https://www.mass.gov/doc/mount-greylock-trail-map/download>

## Terrain

USGS 3DEP 1 m lidar, 4 tiles: MA_Western_B24.

## Computed ski lines

Checked on 2026-12-31.

- `ski-line-exclusions.json` (ODbL) holds the land that is neither inside the [ski area](https://www.openstreetmap.org/way/29785325) nor public. It is stored as rectangles of 20 m cells. Public land comes from [PAD-US 4.1](https://doi.org/10.5066/P96WBCHS) of the U.S. Geological Survey, public domain. Ground within 11 m of a mapped run or lift always stays open. The file also holds each closure below that lies on open ground.
- The search finds no line that meets its rules, so the map has no **Ski lines** button. The 11 lines published before began partway up the mountain, without a way there from the club.
- Water supply land of Adams, Cheshire and North Adams stays out, because its [public access](https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/openspace/FeatureServer/0) is unknown for much of it.
- Closures: the quarry, landfill, industrial, military, reservoir and closed areas and the cliffs in OpenStreetMap (ODbL), [Superfund boundaries](https://www.epa.gov/superfund/superfund-data-and-reports) from EPA and [mine features](https://doi.org/10.5066/F78W3CHG) from USGS (80 m around each point), both public domain. No line crosses one.
- Not verified: property lines on the ground, forest orders and seasonal closures. Hike zones and cut-back lines still show closed and private land, and public ownership alone does not prove access.
