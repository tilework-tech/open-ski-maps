# Snowbird · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, Overpass extract of 2026-12-28. Terrain flags have no field verification.

## References

Read on 2026-12-29, for facts only:

- Boundaries: <https://www.openstreetmap.org/way/1023308078> and, for Alta, <https://www.openstreetmap.org/way/1023308077>
- Backcountry exits: <https://www.snowbird.com/the-mountain/visitors-guide/safety/>
- Interlodge: <https://www.snowbird.com/the-mountain/visitors-guide/interlodge/>
- The Nest: <https://www.snowbird.com/mid-gad-updates/>
- The Summit: <https://snowbird.com/dining/the-summit>
- Chickadee quad: <https://liftblog.com/2026/04/04/skytrac-to-build-new-chickadee-at-snowbird/>, and listed as a quad in <https://api.snowbird.com/api/v1/dor/agent-friendly/lifts>
- Avalanche forecast: <https://utahavalanchecenter.org/forecast/salt-lake>

## Reviewed

- The Summit is missing from OpenStreetMap. Its outline is USA Structures BUILD_ID 50871162, CC BY 4.0, from Oak Ridge National Laboratory and FEMA.
- Snowbird names two backcountry exits but publishes no coordinates, so notes on the lift and the run describe them.
- Alta's runs and lifts are left out. Its mapped touring routes stay, with a warning.
- OpenStreetMap tags the run Chickadee as lit. No night hours were found for this season.
- The nearest weather station does not report clouds, so the map uses Heber Valley Airport.

## Terrain

USGS 3DEP 1 m lidar: UT_Central_QL1_B1_2018 and UT_StatewideNCentral_2020_A20.

NV_USFSR4_D23 ranks first in the USGS catalog but is left out. It flattens the lake at 40.5584, -111.6167 about 88 m too low, which drew a ring of false cliffs. The USGS 10 m model repeats the error. Elsewhere it agrees with the 2018 survey within 1 m on 98% of the ground.

## Ski lines and land

Checked on 2026-12-31 against the complete lines and their ways up.

- [ski-line-exclusions.json](ski-line-exclusions.json) limits the 18 computed ski lines. Private land inside the ski area is not marked as closed.
- The [boundary is closed](https://snowbird.com/safety) except at two exits, and no uphill travel is allowed in winter. The exclusions keep the lines inside the [ski area](https://www.openstreetmap.org/way/1023308078), and `liftAccessOnly` leaves out every line that needs a climb.
- The exclusions also hold 80 m around the mine features of [USGS USMIN](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer); quarries, areas without public access, reservoirs and cliffs in OpenStreetMap.
- Hike zones and cut-back lines still cross excluded land. They describe terrain only.
