# Map data and attribution

The MIT contribution layers in each mountain directory are separate from the following datasets.

## Explorer

- `index.json` is an Open Database License (ODbL) extract and adaptation of [OpenSkiData / OpenSkiMap.org](https://openskidata.org/#license), accessed 27 December 2026. © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), Skimap.org, Who’s On First and © Mapterhorn. See [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The source field links each record to the snapshot feature ID. Those IDs can change across upstream releases. Keep our slugs stable.
- The [ski area GeoJSON](https://tiles.openskimap.org/geojson/ski_areas.geojson) supplies viewport centers, state codes and statistics. Vertical drop is the elevation range in feet. Sum the counts of downhill features by difficulty and lift features by type. A signed trail can have several segments. [Run data](https://tiles.openskimap.org/csv/runs.csv) joined by ski area ID supplies lit, gladed and backcountry grooming flags on downhill runs. A false flag means no matching record. Never infer access from it.
- [Natural Earth](https://www.naturalearthdata.com/) 1:50m admin-1 polygons, land and lakes supply the regional shapes. City labels are approximate. Shaded relief uses [Mapzen Terrain Tiles](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) on AWS, Terrarium zoom 7, columns 34–41 and rows 43–48. Credits include USGS, NOAA and Natural Resources Canada. Contains information licensed under the [Open Government Licence – Canada](https://open.canada.ca/en/open-government-licence-canada).
- The sunset illustration is decorative. Only the explorer and viewer use geographic data.

## Killington render pack

- `killington/pack/osm.json`, the associated feature positions in `scene.json` and the OpenStreetMap-derived layers in the texture masks are credited to OpenStreetMap contributors under ODbL. The pack contains the derived data. Keep the attribution with redistributions.
- Terrain and streams use USGS 3DEP Vermont Statewide A23 bare-earth lidar, 3DHP channels and Mapzen Terrain Tiles. The slope and cliff interpretations are unverified.
- Canopy masks adapt [Meta and WRI Canopy Height Maps v2](https://registry.opendata.aws/dataforgood-fb-forestsv2/) (2026) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Source imagery © 2016 Vantor. The maps were resampled on the local terrain grid and combined with vector features.
- The bundled conditions use [Open-Meteo](https://open-meteo.com/) under CC BY 4.0 and National Weather Service Burlington and Rutland observations. Values are summarized in US units. Lift openings, closures, wait times and lodge activity are illustrative.
- Lodge references include the [Killington Pico Area Association](https://killingtonpico.org/dining-menus/) and [The Killington Group](https://www.killingtongroup.com/guide-to-skiing-killington/). Seasonal offerings can change.

## Sugarbush and Mad River Glen render packs

See the source notes for [Sugarbush](sugarbush/pack/sources.md) and [Mad River Glen](mad-river-glen/pack/sources.md) for ODbL vector data, mapped label positions, canopy and terrain sources, lift references, access caveats and weather attribution. Lift openings, closures and queues are examples.
