# Keystone · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Reviewed on 2026-12-29.

- [Keystone boundary](https://www.openstreetmap.org/way/531000583). A separate gate-node search found no ski exit connected to a downhill way. Five mapped approaches and exits in the bowls are hikes. Zuma, Lightning Trees and the nearby hike belong to Arapahoe Basin.
- Checked against [Keystone lift and terrain status](https://www.keystoneresort.com/the-mountain/mountain-conditions/terrain-and-lift-status.aspx). The Outpost Gondola links Dercum Mountain and North Peak. Argentine is a trail. The map excludes the tubing carpet. The report splits Double Barrel into two lifts and combines Sun Kid, so those carpets have no individual status.
- USGS 3DEP 1 m lidar covers the map, with CO_Central_Western_2016 and CO_ParkFremontCuster_2018_C21 supplying the ground. Over 99.99% of display cells agree with USGS 10 m terrain within 4 m. ESA WorldCover fills 0.18% of the forest map where Meta and WRI canopy heights are missing. Terrain estimates have no field verification.
- The summit forecast uses NWS Boulder. Leadville (KLXV) supplies cloud observations because Copper Mountain (KCCU) returned no cloud layers.

## Ski lines and land

Checked on 2026-12-31 against the complete lines and their ways up.

- None of the 18 computed ski lines leaves the [ski area](https://www.openstreetmap.org/way/531000583), except onto land that the [Surface Management Agency layer](https://gis.blm.gov/arcgis/rest/services/lands/BLM_Natl_SMA_LimitedScale/MapServer/1) of the Bureau of Land Management lists as open federal land. National forest counts only where the [ownership layer](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_BasicOwnership_01/MapServer/0) of the Forest Service agrees. [ski-line-exclusions.json](ski-line-exclusions.json) holds everything else, including private, state and town land. Public ownership alone does not prove access.
- The resort lets skiers leave [only through its gates](https://www.keystoneresort.com/the-mountain/about-the-mountain/safety/our-multi-use-mountain.aspx). OpenStreetMap maps none here, so a line that crosses the boundary does not show a gate.
- The Forest Service proposed to [close Jones Gulch](https://keystone.colorado.gov/news-article/proposed-closure-of-jones-gulch) from November 1 to April 30 for lynx. No signed order or official outline was found, so the lines avoid the whole valley outside the resort, as computed from the terrain above its mapped stream.
- The exclusions also hold 80 m around the mine features of [USGS USMIN](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer); landfills and areas without public access in OpenStreetMap; 55 m on each side of major roads.
- Areas from state and local layers, and areas without an official outline, are stored as cells of a 50 m review grid, so their edges reach up to 50 m too far. No outline from those layers is copied.
- Hike zones and cut-back lines still cross excluded land. They describe terrain only. Current forest orders could not be read in full.
