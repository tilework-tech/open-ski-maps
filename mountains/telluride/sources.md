# Telluride Ski Area · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Extract and checks dated 2026-12-29.

- The [ski area](https://www.openstreetmap.org/way/528965906) has four separately mapped exits at Gold Hill, Palmyra and Bald Mountain. Marker IDs retain the OSM node numbers. Senior’s descends toward the ski area from near Palmyra and appears in the [resort report](https://tellurideskiresort.com/snow-report/). Gate locations and terrain estimates have no field verification.
- The free town gondola runs through San Sophia. The report covers both legs together. The Intercept connection is separate. [Lift details](https://www.skiresort.com/en/ski-resort/telluride/ski-lifts/) distinguish the Chondola, Plunge Express and Ute Park.
- [Dining locations](https://tellurideskiresort.com/dine/) identify the lodge footprints in [USA Structures](https://www.arcgis.com/home/item.html?id=0ec8512ad21e4bb987d7e848d14e7e24) (ORNL and FEMA, CC BY 4.0). Gorrono sits by Misty Maiden, Allred’s at San Sophia, High Camp by Prospect Express and Bon Vivant by Polar Queen.
- The 2020 San Luis Juan Miguel [USGS 3DEP](https://www.usgs.gov/3d-elevation-program) survey covers the terrain at 1 m. Steep canyon walls account for the largest differences with coarser ground samples. [ESA WorldCover](https://esa-worldcover.org/) fills 0.7% of the canopy map. Observations come from [Telluride Regional Airport](https://api.weather.gov/stations/KTEX).

## Ski lines and land

Checked on 2026-12-31 against the complete lines and their ways up.

- None of the 18 computed ski lines leaves the [ski area](https://www.openstreetmap.org/way/528965906), except onto land that the [Surface Management Agency layer](https://gis.blm.gov/arcgis/rest/services/lands/BLM_Natl_SMA_LimitedScale/MapServer/1) of the Bureau of Land Management lists as open federal land. National forest counts only where the [ownership layer](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_BasicOwnership_01/MapServer/0) of the Forest Service agrees. [ski-line-exclusions.json](ski-line-exclusions.json) holds everything else, including private, state and town land. Public ownership alone does not prove access.
- The resort lets skiers leave [only through its gates](https://tellurideskiresort.com/safety/). It also closes some terrain for good, but publishes no outline, so that is not checked. Upper Bear Creek holds many private mining claims, which the lines avoid.
- The exclusions also hold 80 m around the mine features of [USGS USMIN](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer); cliffs in OpenStreetMap; 55 m on each side of major roads.
- Hike zones and cut-back lines still cross excluded land. They describe terrain only. Current forest orders could not be read in full.
