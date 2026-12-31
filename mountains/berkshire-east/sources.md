# Berkshire East · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, extract of 2026-12-26. Terrain flags have no field verification.

## References

- Stations: <https://api.weather.gov/points/42.6136,-72.8701>
- Stations: <https://api.weather.gov/points/42.6209,-72.877>
- Worldcover: ESA WorldCover 2021 v200 · CC BY 4.0
- Chairs: <https://www.skiresort.com/en/ski-resort/berkshire-east/ski-lifts/>
- Routes: <https://www.mass.gov/location-details/mohican-mohawk-trail>
- Turbine: <https://energy.usgs.gov/uswtdb/assets/data/uswtdbCSV.zip>
- Lodge: <https://franklincc.rhymedigital.com/business/businesses/crazy-horse-bar-grill>

## Terrain

USGS 3DEP 1 m lidar, 6 tiles: MA_Western_B24.

## Computed ski lines

Checked on 2026-12-31.

- `ski-line-exclusions.json` (ODbL) holds the land that is neither inside the [ski area](https://www.openstreetmap.org/way/256781770) nor public. It is stored as rectangles of 20 m cells. Public land comes from [PAD-US 4.1](https://doi.org/10.5066/P96WBCHS) of the U.S. Geological Survey, public domain. Ground within 11 m of a mapped run or lift always stays open. The file also holds each closure below that lies on open ground.
- All 2 computed ski lines stay inside the ski area and off the closures listed below.
- The [resort](https://berkshireeast.com/the-resort/policies) is private. It allows uphill travel only on open uphill trails, with a pass and at set hours, and treats the rest as trespassing. The search therefore requires lift access (`liftAccessOnly`).
- Closures: the quarry, landfill, industrial, military, reservoir and closed areas and the cliffs in OpenStreetMap (ODbL), [Superfund boundaries](https://www.epa.gov/superfund/superfund-data-and-reports) from EPA and [mine features](https://doi.org/10.5066/F78W3CHG) from USGS (80 m around each point), both public domain. No line crosses one.
- Not verified: property lines on the ground, forest orders and seasonal closures. Hike zones and cut-back lines still show closed and private land, and public ownership alone does not prove access.
