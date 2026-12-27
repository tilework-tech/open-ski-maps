# Map data and attribution

The MIT contribution layers in each mountain directory are separate from the following datasets.

## Explorer

- `index.json` is an Open Database License (ODbL) extract and adaptation of [OpenSkiData / OpenSkiMap.org](https://openskidata.org/#license), accessed 27 December 2026. © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), Skimap.org, Who’s On First and © Mapterhorn. See [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The source field links each record to the snapshot feature ID. Those IDs can change across upstream releases. Keep our slugs stable.
- The [ski area GeoJSON](https://tiles.openskimap.org/geojson/ski_areas.geojson) supplies viewport centers, state codes and statistics. Vertical drop is the elevation range in feet. Sum the counts of downhill features by difficulty and lift features by type. A signed trail can have several segments. [Run data](https://tiles.openskimap.org/csv/runs.csv) joined by ski area ID supplies lit, gladed and backcountry grooming flags on downhill runs. A false flag means no matching record. Never infer access from it.
- [Natural Earth](https://www.naturalearthdata.com/) 1:50m admin-1 polygons, land and lakes supply the regional shapes. City labels are approximate. Shaded relief uses [Mapzen Terrain Tiles](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) on AWS, Terrarium zoom 7, columns 34–41 and rows 43–48. Credits include USGS, NOAA and Natural Resources Canada. Contains information licensed under the [Open Government Licence – Canada](https://open.canada.ca/en/open-government-licence-canada).
- The sunset illustration is decorative. Only the explorer and viewer use geographic data.

## Map packs

`<slug>/config.json` and `<slug>/notes.json` are written by people. The builder generates `<slug>/pack/`. [LICENSE.md](LICENSE.md) lists the license of each file. `mountain.json` in every pack holds the credits that the map shows, the surveys used and any warnings. `<slug>/sources.md` records the evidence behind reviewed runs, lifts, lodges and access warnings.

- **Runs, lifts, lodges, roads and routes:** © OpenStreetMap contributors, ODbL 1.0. The first 41 maps use Geofabrik extracts of 26 December 2026 and, in Québec, Overpass extracts of 27 December 2026.
- **Areas:** Some glades and learning areas are mapped only as an outline. They have a grade but no length, drop or pitch, and an outline is not a route. Woods that OpenStreetMap does not tag as a ski run stay plain forest, even if they have a glade's name.
- **Elevation:** USGS 3DEP 1 m lidar in the United States. In Québec, NRCan HRDEM under the [Open Government Licence – Canada](https://open.canada.ca/en/open-government-licence-canada), and lidar from the Gouvernement du Québec under CC BY 4.0. Slopes and cliffs are measured at 2 m and shown on a 10 m grid. Nobody has checked them on the ground. Le Massif has 72% and Mont-Sainte-Anne 97% lidar coverage, and cliffs elsewhere are not marked.
- **Forest:** Meta and WRI Canopy Height Maps v2 (2026), CC BY 4.0, imagery © 2016 Vantor. ESA WorldCover 2021 v200, CC BY 4.0, fills gaps.
- **Streams:** USGS 3DHP in the United States and OpenStreetMap in Québec, where some may be missing.
- **Weather:** Dated snapshots from [Open-Meteo](https://open-meteo.com/), CC BY 4.0. United States maps add the National Weather Service. Keep live refresh off for public use until the provider approves it.
- **Night skiing:** Lit runs follow OpenStreetMap tags, except at Gore and Middlebury Snow Bowl, where the pack names the published source. Lighting does not establish opening hours.
- **Status, waits and lodge activity:** Samples. No resort is polled.
- Cannon's Aerial Tramway II is retired. The map keeps it as history, from OpenStreetMap way 158306412 version 8.
- A mapped corridor, track or cut does not establish access or safe passage.

The trail and lift counts of live mountains in `index.json` come from their packs. Retired lifts and areas are not counted.
