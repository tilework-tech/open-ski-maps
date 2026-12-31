# Stratton Mountain · Vermont

## Mapped features

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under ODbL 1.0. The [Vermont extract](https://download.geofabrik.de/north-america/us/vermont/vermont-261226.osm.pbf) is dated 26 December 2026, 21:21 UTC. Configuration records the [winter sports boundary](https://www.openstreetmap.org/way/682228180) and reviewed way IDs. Derived geometry, footprints, positions and texture masks retain that attribution. Empty GeoJSON files are reserved for original contributions.

The geographic summit is OSM node 356555295, south of the top of the gondola. Its lidar ground height differs from the elevation of the lift-served ridge. Main Base Lodge, Mid Mountain Lodge and Sun Bowl Base Lodge are ways 1085119532, 1104412644 and 95659428. Stratton Village uses the footprint of 1 Village Square, way 1086449738.

[Gondola reference](https://www.skiresort.info/ski-resort/stratton/ski-lifts/l90150/) and OSM way 30907748 give a capacity of ten riders. The Ursa Express, American Express, Shooting Star and Sunrise Express chairs carry six. [Snow Bowl Express](https://liftblog.com/2018/03/12/alterra-building-new-lifts-at-stratton-tremblant-and-winter-park/) carries four. Slider serves tubing and is excluded.

OSM maps Test Pilot as expert and Moonbeam and Emerald Forest as intermediate. Diamond in the Rough is a boundary. Lad’s Legacy way 1117525835 lacks a grade even though way 1575915095 is easy. The four named ascents, Stratton Pond Trail and shared Long Trail / Appalachian Trail are hiking corridors. Catamount Trail relation 7137330 identifies a ski corridor. Check trail access separately.

## Elevation, streams and forest

Terrain provenance records the USGS 3DEP ImageServer query, VT Statewide A23 lidar tiles and regional relief. [USGS elevation queries](https://epqs.nationalmap.gov/) supply the ground samples at the named peak and base. The exact USGS 3DHP layer 50 query is in osm.json under `hydroQuery`. Only channel lines enter the stream layer.

Elevation processing averages 1 m bare earth into 2 m cells. Cliff candidates require 50° slope, 3 m local relief, 24 m² of connected area and 4 m of elevation range. The 10 m display grid preserves candidate cells by maximum pooling. Trail flags use smoothed 2 m pitches sampled every metre along the mapped line. A crossing can pick up adjacent or underlying terrain. Difficulty follows OSM independently of pitch.

[Canopy Height Maps v2](https://registry.opendata.aws/dataforgood-fb-forestsv2/) from Meta and WRI (2026), imagery © 2016 Vantor. Accessed 27 December 2026. Tiles 0302330222, 0302332000 were resampled, smoothed and classified at 4.5 m and 8 m. Canopy inputs use [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Mapped glades thin existing tree cover. Tree spacing is illustrative.

## Weather and limitations

[Open-Meteo](https://open-meteo.com/) under CC BY 4.0 supplies modeled conditions at Stratton Mountain and Main Base Lodge. The [NWS Albany forecast](https://api.weather.gov/gridpoints/ALY/96,87/forecast/hourly) and off-mountain [KDDH observations](https://api.weather.gov/stations/KDDH/observations) inform the sky. The snapshot covers 27 December 2026 at 03:45 EST and 26 December at noon EST. A later snapshot from the national weather service replaced this one. See [live weather](../../docs/live-weather.md).

Lift models and speeds are illustrative. No resort feed is used. Trails and tracks can cross private land. Verify access, closures and conditions locally. Terrain hazards are unverified. Do not use this visualization for navigation.

## Computed ski lines

Checked on 2026-12-31.

- `ski-line-exclusions.json` (ODbL) holds the land that is neither inside the [ski area](https://www.openstreetmap.org/way/682228180) and its [second outline](https://www.openstreetmap.org/way/1367311040) nor public. It is stored as rectangles of 20 m cells. Public land comes from [PAD-US 4.1](https://doi.org/10.5066/P96WBCHS) of the U.S. Geological Survey and the [ownership layer](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_BasicOwnership_02/MapServer/0) of the U.S. Forest Service, both public domain. Ground within 11 m of a mapped run or lift always stays open. The file also holds each closure below that lies on open ground.
- All 9 computed ski lines stay inside the ski area and off the closures listed below.
- No current policy on leaving the ski area was found. No line leaves it.
- Closures: the quarry, landfill, industrial, military, reservoir and closed areas and the cliffs in OpenStreetMap (ODbL), [Superfund boundaries](https://www.epa.gov/superfund/superfund-data-and-reports) from EPA and [mine features](https://doi.org/10.5066/F78W3CHG) from USGS (80 m around each point), both public domain. No line crosses one.
- Not verified: property lines on the ground, forest orders and seasonal closures. Hike zones and cut-back lines still show closed and private land, and public ownership alone does not prove access.
