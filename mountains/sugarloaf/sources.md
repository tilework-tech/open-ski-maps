# Sugarloaf · Maine

## Geography

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. The [Geofabrik Maine extract](https://download.geofabrik.de/north-america/us/maine/maine-261226.osm.pbf) is dated 26 December 2026 at 21:21 UTC. Keep derived geometry, positions and masks separate from the empty MIT GeoJSON contribution layers.

- Configuration assembles the outer ring of [winter sports relation 18484946](https://www.openstreetmap.org/relation/18484946) from ways 304116178, 1347469454 and 1347469455. The adjacent Sugarloaf Outdoor Center has a separate boundary.
- Snubber joins [lower way 137779428](https://www.openstreetmap.org/way/137779428) and [upper way 1549238938](https://www.openstreetmap.org/way/1549238938) at their shared endpoint and counts the duration once. West Mountain is a double and Bucksaw Express a detachable quad. Sugarloaf Base Lodge and Bullwinkle’s use building ways 372416479 and 280169682.
- Much of Brackett Basin and Burnt Mountain extends outside the resort polygon. Backcountry preserves the mapped perimeters of Brackett Basin, Eastern Territory and Burnt Mountain as boundaries. Only individual mapped routes such as [Golden Road](https://www.openstreetmap.org/way/1510195777) represent lines through the area. Awesome retains its source grade of `extreme` in the parent route data.
- The [Appalachian Trail](https://www.openstreetmap.org/relation/2007932), Sugarloaf Side Trail and Burnt Mountain Trail are hiking corridors. The map preserves gaps. OSM labels the eastern high point [Burnt Hill](https://www.openstreetmap.org/node/358212726).

## Terrain and weather

Terrain provenance records the [USGS 3DEP](https://www.usgs.gov/3d-elevation-program) query and 1 m ME_WesternMtns_B24 tiles in EPSG:26919. The [USGS 3DHP layer 50](https://hydro.nationalmap.gov/arcgis/rest/services/3DHP_all/MapServer/50) channel query is in osm.json under `hydroQuery`. Both USGS sources are public domain.

[Canopy Height Maps v2](https://registry.opendata.aws/dataforgood-fb-forestsv2/) by Meta and WRI (2026), imagery © 2016 Vantor, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Tiles 0302330111 and 0302331000 were resampled, smoothed and classified. The summit Snowfields retain the open ground measured by the canopy model. Broad sidecountry areas retain more of the original canopy than the individual mapped glade lines within them. No gap filling was necessary.

[Open-Meteo](https://open-meteo.com/) (CC BY 4.0) models conditions at Sugarloaf Mountain and Sugarloaf Base Lodge using 3DEP ground heights at OSM node 2690721108 and building way 372416479. The [NWS Gray forecast](https://api.weather.gov/gridpoints/GYX/59,120/forecast/hourly) and [K8B0 observations](https://api.weather.gov/stations/K8B0/observations) inform the sky. The snapshot covers December 27, 2026 at 04:00 EST and December 26 at noon EST. A later snapshot from the national weather service replaced this one. See [live weather](../../docs/live-weather.md).

Operations, waits, queues and animation speeds are illustrative. The analysis method flags possible bare-earth drops. Terrain hazards and winter access are unverified. Check conditions and closures locally. Do not use this visualization for navigation.
