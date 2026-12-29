# Mount Snow · Vermont

## Geography

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. The [Geofabrik Vermont extract](https://download.geofabrik.de/north-america/us/vermont/vermont-261226.osm.pbf) is dated 26 December 2026 at 21:21 UTC. Keep derived geometry, positions and masks separate from the empty MIT GeoJSON contribution layers.

- Configuration uses [winter sports way 860260235](https://www.openstreetmap.org/way/860260235) to exclude the nearby [Hermitage Club](https://www.openstreetmap.org/way/1107767240). Private ways 893979141 and 1025050854 are excluded. The Catamount Trail ski corridor comes from [relation 7137330](https://www.openstreetmap.org/relation/7137330).
- [Bluebird Express](https://www.openstreetmap.org/way/143874600) uses a blue bubble six. Sundance Express uses an open six and Sunbrook Express a quad. Main Base, Carinthia, Summit and Sundance lodges use building ways 255720183, 255718060, 101265270 and 255718547.
- Ripcord is the North Face double black. Its demo status keeps that grade visible. Plummet, Jaws and Challenger retain separate single-black lines. Mineshaft, Tunnel Vision, Olympic and One More Time are ungraded glade outlines. Carinthia lines do not locate individual park features.

## Terrain and weather

Terrain provenance records the [USGS 3DEP](https://www.usgs.gov/3d-elevation-program) query and 1 m VT_Statewide_A23 tiles in EPSG:26918. The [USGS 3DHP layer 50](https://hydro.nationalmap.gov/arcgis/rest/services/3DHP_all/MapServer/50) channel query is in osm.json under `hydroQuery`. Both USGS sources are public domain.

[Canopy Height Maps v2](https://registry.opendata.aws/dataforgood-fb-forestsv2/) by Meta and WRI (2026), imagery © 2016 Vantor, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Tile 0302332000 was resampled, smoothed, classified and thinned within glades. No gap filling was necessary.

[Open-Meteo](https://open-meteo.com/) (CC BY 4.0) models conditions at the summit and Main Base Lodge using 3DEP ground heights at OSM node 356555273 and building way 255720183. The [NWS Albany forecast](https://api.weather.gov/gridpoints/ALY/97,82/forecast/hourly) and [KDDH observations](https://api.weather.gov/stations/KDDH/observations) inform the sky. The snapshot covers December 27, 2026 at 04:00 EST and December 26 at noon EST. A later snapshot from the national weather service replaced this one. See [live weather](../../docs/live-weather.md).

Animation speeds are illustrative. The analysis method flags possible drops on bare ground. Terrain hazards and winter access are unverified. Check conditions and closures locally. Do not use this visualization for navigation.

## Terrain parks

The [Carinthia guide](https://www.mountsnow.com/the-mountain/about-the-mountain/terrain-parks.aspx) identifies the park runs. The two OSM sections of Fool's Gold stay separate. All nine lines match the 2026-12-29 OSM extract.
