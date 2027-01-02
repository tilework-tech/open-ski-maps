# Breckenridge · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, Overpass extract of 2026-12-28. Lodges and places use an extract of 2027-01-02. Terrain flags have no field verification.

## References

Read on 2026-12-29, for facts only:

- Boundary: <https://www.openstreetmap.org/way/531005985>
- Detachable lifts, including Imperial SuperChair: <https://www.skiresort.com/en/ski-resort/breckenridge/ski-lifts/>
- Access gates and unpatrolled terrain: <https://www.breckenridge.com/the-mountain/about-the-mountain/safety/our-multi-use-mountain.aspx>
- No night skiing: <https://www.breckenridge.com/explore-the-resort/about-the-resort/breck-basecamp.aspx>
- Avalanche forecast: <https://avalanche.state.co.us/>

## Reviewed

- OpenStreetMap maps no backcountry gate here. The map shows none and says so in a note.
- Willow and Engleman are snowshoe trails, so they show as hikes and not as ski tours.
- Restaurants on the streets of the town are left out, even where a lift is near. Those in the ski base buildings stay.
- Cabin Juice and Sauce On The Maggie are in hotels at the Peak 9 base, more than 75 m from a run or the end of a lift. The config keeps them.
- OpenStreetMap calls two buildings Vista House and Skill Hill Grill. The resort calls them Vista Haus and Ski Hill Grill.

## Terrain

USGS 3DEP 1 m lidar: CO_Central_Western_2016. It agrees with the USGS 10 m elevation model within 4 m on 99.98% of the ground, and has no false steps.

## Terrain parks

The 2026-12-29 OSM extract adds [Freeway](https://www.openstreetmap.org/way/127129007) and [Eldorado](https://www.openstreetmap.org/way/129586765), both tagged `snow_park`. Freeway's one line covers the combined park and pipe. The map lacks a separate pipe alignment. The [resort report](https://www.breckenridge.com/the-mountain/mountain-conditions/terrain-and-lift-status) identifies [Park Lane](https://www.openstreetmap.org/way/127129017) as a terrain park.

## Ski lines and land

Checked on 2026-12-31 against the complete lines and their ways up.

- None of the 18 computed ski lines leaves the [ski area](https://www.openstreetmap.org/way/531005985), except onto land that the [Surface Management Agency layer](https://gis.blm.gov/arcgis/rest/services/lands/BLM_Natl_SMA_LimitedScale/MapServer/1) of the Bureau of Land Management lists as open federal land. National forest counts only where the [ownership layer](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_BasicOwnership_01/MapServer/0) of the Forest Service agrees. [ski-line-exclusions.json](ski-line-exclusions.json) holds everything else, including private, state and town land. Public ownership alone does not prove access.
- The resort lets skiers leave [only through its gates](https://www.breckenridge.com/the-mountain/about-the-mountain/safety/our-multi-use-mountain.aspx). OpenStreetMap maps none here, so a line that crosses the boundary does not show a gate.
- The lines also avoid [Cucumber Gulch Preserve](https://www.openstreetmap.org/way/1356985289), a town wetland with seasonal wildlife closures.
- The exclusions also hold 80 m around the mine features of [USGS USMIN](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer); industrial land and areas without public access in OpenStreetMap; 55 m on each side of major roads.
- Hike zones and cut-back lines still cross excluded land. They describe terrain only. Current forest orders could not be read in full.
