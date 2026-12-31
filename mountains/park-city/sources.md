# Park City Mountain Resort · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, Overpass extract of 2026-12-29. Terrain flags and ski corridors have no field verification.

- The map follows the [Park City boundary](https://www.openstreetmap.org/way/918681867) alongside [Deer Valley](https://www.openstreetmap.org/way/682241434). Two ways share the name The Pines. Only [way 266249817](https://www.openstreetmap.org/way/266249817) carries a patrol tag. The [freeride line](https://www.openstreetmap.org/way/1421200362) stays in Backcountry.
- [Pick Axe](https://www.openstreetmap.org/way/10158573) uses the ski name of the Crescent Ridge track. The [resort report](https://www.parkcitymountain.com/the-mountain/mountain-conditions/terrain-and-lift-status.aspx) lists it as a terrain park, so the map leaves its difficulty blank.
- [Sunrise Gondola](https://www.parkcitymountain.com/the-mountain/about-the-mountain/sunrise-gondola-project.aspx) runs from Canyons Village to Red Pine. The map retains Eagle and omits Eaglet, which is absent from the lift report.
- [USGS 3DEP](https://www.usgs.gov/3d-elevation-program) 1 m lidar covers the full terrain despite missing catalog links. The depression near 40.6608, -111.6032 appears in both the 2020 survey and the USGS 10 m model.
- [NWS observations](https://api.weather.gov/stations/KHCR) come from Heber Valley Airport (KHCR).
- The lighted section of Town is a footbridge. The [resort FAQ](https://www.parkcitymountain.com/explore-the-resort/about-the-resort/park-city-basecamp.aspx) confirms that Park City has no night skiing.
- The 1 m surveys NV_USFSR4_D23 and UT_Central_QL1_B1_2018 both show a 2.4 m drop along [carpet 257815626](https://www.openstreetmap.org/way/257815626). Its path uses the same OSM endpoints in uphill order, relative to the configured center. The 6 km radius leaves at least 1 km beyond the outermost run.
- OSM marks [Flatiron](https://www.openstreetmap.org/way/257816729), [Quicksilver](https://www.openstreetmap.org/way/398430290), [Timberline](https://www.openstreetmap.org/way/32205939) and [Frostwood](https://www.openstreetmap.org/way/258163806) as two-way links. Flatiron crosses a dip with its endpoints less than a meter apart in elevation.

## Terrain parks

The [resort guide](https://www.parkcitymountain.com/the-mountain/about-the-mountain/terrain-parks.aspx) identifies Pick Axe as a park. The 2026-12-29 OSM extract describes 3 Kings and Pick'n Shovel as terrain parks. The nearby pipes lack distinct mapped lines.

## Ski lines and land

Checked on 2026-12-31 against the complete lines and their ways up.

- None of the 18 computed ski lines leaves the [ski area](https://www.openstreetmap.org/way/918681867), except onto land that the [Surface Management Agency layer](https://gis.blm.gov/arcgis/rest/services/lands/BLM_Natl_SMA_LimitedScale/MapServer/1) of the Bureau of Land Management lists as open federal land. National forest counts only where the [ownership layer](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_BasicOwnership_01/MapServer/0) of the Forest Service and the [state ownership layer](https://gis.trustlands.utah.gov/mapping/rest/services/Land_Ownership/FeatureServer/0) agree. [ski-line-exclusions.json](ski-line-exclusions.json) holds everything else, including private, state and town land. Public ownership alone does not prove access.
- The resort lets skiers leave [only through its gates](https://www.parkcitymountain.com/the-mountain/about-the-mountain/safety/our-multi-use-mountain.aspx). OpenStreetMap maps none here, so a line that crosses the boundary does not show a gate.
- They also avoid the neighboring ski areas and the Richardson Flat Superfund site, from [EPA](https://www.epa.gov/superfund/superfund-data-and-reports).
- The [forest order layer](https://apps.fs.usda.gov/fsgisx02/rest/services/r04/R04_Alerts_And_Closures_01/MapServer/0) has no order here that closes ground to skiers.
- The exclusions also hold 80 m around the mine features of [USGS USMIN](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer); quarries, industrial land, areas without public access and cliffs in OpenStreetMap; 55 m on each side of major roads.
- Hike zones and cut-back lines still cross excluded land. They describe terrain only.
