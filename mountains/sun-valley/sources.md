# Sun Valley · Bald Mountain source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, Overpass extract of 2026-12-29. Terrain flags and ski corridors have no field verification.

- The [mountain report](https://www.sunvalley.com/the-mountain/mountain-report/) covers Bald and Dollar Mountains. Only the Bald Mountain tables match this [ski area](https://www.openstreetmap.org/way/1244099443). The [Sunrise Bowl run](https://www.openstreetmap.org/way/907060416) and the [out-of-bounds line](https://www.openstreetmap.org/way/1340804770) are separate. The latter appears in Backcountry with an access warning.
- [Sun Valley’s 2026 lift announcement](https://www.sunvalley.com/blog/news/sun-valley-opening-day-2026) identifies Lookout Express as a detachable six and Christmas as a detachable quad.
- [USA Structures](https://www.arcgis.com/home/item.html?id=0ec8512ad21e4bb987d7e848d14e7e24), Oak Ridge National Laboratory and FEMA, CC BY 4.0, supplies the outlines of Seattle Ridge Lodge (3536050) and Roundhouse (3536365).
- [USGS 3DEP](https://www.usgs.gov/3d-elevation-program) 1 m lidar covers the terrain. About 2.5% of the forest map uses [ESA WorldCover](https://esa-worldcover.org/) 2021 v200, CC BY 4.0, where canopy heights are missing.
- [NWS observations](https://api.weather.gov/stations/KSUN) come from Friedman Memorial Airport (KSUN).

## Ski lines and land

Checked on 2026-12-31 against the complete lines and their ways up.

- None of the 18 computed ski lines leaves the [ski area](https://www.openstreetmap.org/way/1244099443), except onto land that the [Surface Management Agency layer](https://gis.blm.gov/arcgis/rest/services/lands/BLM_Natl_SMA_LimitedScale/MapServer/1) of the Bureau of Land Management lists as open federal land. National forest counts only where the [ownership layer](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_BasicOwnership_01/MapServer/0) of the Forest Service agrees. [ski-line-exclusions.json](ski-line-exclusions.json) holds everything else, including private, state and town land. Public ownership alone does not prove access.
- The Forest Service has closed the national forest [north of Warm Springs Road](https://idfg.idaho.gov/press/fish-and-game-begins-feed-elk-bullwacker-feed-site-west-ketchum) in past winters for elk and deer. No outline or order for 2026/27 was found, so the lines avoid all ground north of the road.
- The exclusions also hold 80 m around the mine features of [USGS USMIN](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer); areas without public access in OpenStreetMap; 55 m on each side of major roads.
- Areas from state and local layers, and areas without an official outline, are stored as cells of a 50 m review grid, so their edges reach up to 50 m too far. No outline from those layers is copied.
- Hike zones and cut-back lines still cross excluded land. They describe terrain only.
