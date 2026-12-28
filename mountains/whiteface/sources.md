# Whiteface Mountain · New York

## Geography

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. The [Geofabrik New York extract](https://download.geofabrik.de/north-america/us/new-york/new-york-261226.osm.pbf) is dated 26 December 2026 at 21:21 UTC. Keep derived geometry, positions and masks separate from the empty MIT GeoJSON contribution layers.

- Configuration uses [winter sports way 428125408](https://www.openstreetmap.org/way/428125408). [Cloudsplitter Gondola](https://www.openstreetmap.org/way/32051122) carries eight to Little Whiteface. The geographic summit is a separate peak. The pack’s vertical range uses mapped lift and piste vertices.
- Main Base, Bear Den and Legacy use building ways 248729499, 238809856 and 1012174056. The Olympic Regional Development Authority’s *2020–2021 Annual Report* (p. 11) records that Legacy Lodge replaced the former Mid-Station Lodge. The map uses one current footprint. [The Notch](https://liftblog.com/the-notch-whiteface-ny/) has its own intermediate lift station.
- Slides 1–5 retain OSM expert grades. [Slide 6](https://www.openstreetmap.org/way/205297074) and [Slide 7](https://www.openstreetmap.org/way/205297077) appear under Backcountry. [Wilmington Trail](https://www.openstreetmap.org/relation/7221552) and [Marble Mountain Trail](https://www.openstreetmap.org/relation/7221551) are hiking corridors. The Wilmington downhill piste is separate.

## Terrain and weather

Terrain provenance records the [USGS 3DEP](https://www.usgs.gov/3d-elevation-program) query and 1 m 2014_New_York_Clinton_Essex_Lake_Champlain_QL2_LiDAR tiles in EPSG:26918. The [USGS 3DHP layer 50](https://hydro.nationalmap.gov/arcgis/rest/services/3DHP_all/MapServer/50) channel query is in osm.json under `hydroQuery`. Both USGS sources are public domain.

The analysis method detects cliff candidates along Slides 3 and 4. Upper Empire reaches an estimated 34.7° on the sampled line without intersecting a pooled cliff cell. Nearby drops can fall outside a line’s sampled cells.

[Canopy Height Maps v2](https://registry.opendata.aws/dataforgood-fb-forestsv2/) by Meta and WRI (2026), imagery © 2016 Vantor, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Tiles 0302321121, 0302321123, 0302321130 and 0302321132 were resampled, smoothed, classified and thinned within glades. No gap filling was necessary.

[Open-Meteo](https://open-meteo.com/) (CC BY 4.0) models conditions at Whiteface Mountain and the base lodge using 3DEP ground heights at OSM node 357598568 and building way 248729499. The [NWS Burlington forecast](https://api.weather.gov/gridpoints/BTV/67,48/forecast/hourly) and [KPBG observations](https://api.weather.gov/stations/KPBG/observations) inform the sky. KSLK lacked a usable report near the previous noon. The snapshot covers December 27, 2026 at 04:00 EST and December 26 at noon EST. A later snapshot from the national weather service replaced this one. See [live weather](../../docs/live-weather.md).

Operations, waits, queues and animation speeds are illustrative. Terrain hazards and winter access are unverified. Check gates, patrol instructions and closures locally. Do not use this visualization for navigation.
