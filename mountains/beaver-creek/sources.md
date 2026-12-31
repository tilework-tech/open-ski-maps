# Beaver Creek Resort · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Reviewed on 2026-12-29.

- [Resort boundary](https://www.openstreetmap.org/way/531009608). A separate gate-node search found no ski exit connected to the runs. The [resort report](https://www.beavercreek.com/the-mountain/mountain-conditions/terrain-and-lift-status.aspx) lists the Saddleridge, Ridgepoint and Charter skiways that cross the outline near the village.
- Centennial carries chairs and cabins. Riverfront is a transfer gondola. Upper and Lower Beaver Creek Mountain Express have separate status entries. The [resort FAQ](https://www.beavercreek.com/explore-the-resort/about-the-resort/beaver-creek-basecamp) rules out night skiing despite a lighting tag on the Bachelor Gulch ski school slope.
- USGS 3DEP 1 m lidar, CO_Central_Western_2016, covers the map. Over 99.99% of display cells agree with USGS 10 m terrain within 4 m. Terrain estimates have no field verification.
- The summit forecast uses NWS Grand Junction. Eagle County Regional (KEGE) supplies cloud observations.

## Ski lines and land

Checked on 2026-12-31 against the complete lines and their ways up.

- None of the 18 computed ski lines leaves the [ski area](https://www.openstreetmap.org/way/531009608), except onto land that the [Surface Management Agency layer](https://gis.blm.gov/arcgis/rest/services/lands/BLM_Natl_SMA_LimitedScale/MapServer/1) of the Bureau of Land Management lists as open federal land. National forest counts only where the [ownership layer](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_BasicOwnership_01/MapServer/0) of the Forest Service agrees. [ski-line-exclusions.json](ski-line-exclusions.json) holds everything else, including private, state and town land. Public ownership alone does not prove access.
- The resort lets skiers leave [only through its gates](https://www.beavercreek.com/the-mountain/about-the-mountain/safety/our-multi-use-mountain.aspx). OpenStreetMap maps none here, so a line that crosses the boundary does not show a gate.
- The [seasonal closure layer](https://services5.arcgis.com/ttNGmDvKQA7oeDQ3/arcgis/rest/services/SCs_All_COTREX_Sept2025_Final/FeatureServer/0) of the Colorado trails program closes ground here only from May 6 to June 30.
- The exclusions also hold 80 m around the mine features of [USGS USMIN](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer); quarries, industrial land, areas without public access and cliffs in OpenStreetMap; 55 m on each side of major roads.
- Hike zones and cut-back lines still cross excluded land. They describe terrain only. Current forest orders could not be read in full.
