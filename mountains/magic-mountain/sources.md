# Magic Mountain · Vermont

## Mapped features

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under ODbL 1.0. The [Vermont extract](https://download.geofabrik.de/north-america/us/vermont/vermont-261226.osm.pbf) is dated 26 December 2026, 21:21 UTC. Configuration records the [winter sports boundary](https://www.openstreetmap.org/way/452295412) and reviewed way IDs. Derived geometry, footprints, positions and texture masks retain that attribution. Empty GeoJSON files are reserved for original contributions.

Glebe Mountain is OSM node 356555041. Black Line Tavern node 2394443577 falls inside the base lodge, way 233021633. They share one marker. The [Black Line Quad](https://liftblog.com/black-line-magic-mountain-vt/) follows way 1230989230. Red Chair is way 233471851. The tubing tow is excluded.

The winter sports boundary separates ski runs here from adjacent Timber Ridge. The two connector paths are hiking context. No public ski connection is confirmed. Black Line and Red Line are expert. Upper and Lower Wizard are intermediate. Glades including Goniff, Twilight Zone and The Hallows use mapped centerlines. [Uphill New England](https://www.uphillnewengland.org/partner-mountains/magic-mountain) describes the low-snow alternative. This map follows its Upper Magic Carpet branch. No verified geometry was available for the dedicated woods ascent.

## Elevation, streams and forest

Terrain provenance records the USGS 3DEP ImageServer query, VT Statewide A23 lidar tiles and regional relief. [USGS elevation queries](https://epqs.nationalmap.gov/) supply the ground samples at the named peak and base. The exact USGS 3DHP layer 50 query is in osm.json under `hydroQuery`. Only channel lines enter the stream layer.

Elevation processing averages 1 m bare earth into 2 m cells. Cliff candidates require 50° slope, 3 m local relief, 24 m² of connected area and 4 m of elevation range. The 10 m display grid preserves candidate cells by maximum pooling. Trail flags use smoothed 2 m pitches sampled every metre along the mapped line. A crossing can pick up adjacent or underlying terrain. Difficulty follows OSM independently of pitch.

[Canopy Height Maps v2](https://registry.opendata.aws/dataforgood-fb-forestsv2/) from Meta and WRI (2026), imagery © 2016 Vantor. Accessed 27 December 2026. Tiles 0302330222, 0302330223 were resampled, smoothed and classified at 4.5 m and 8 m. Canopy inputs use [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Mapped glades thin existing tree cover. Tree spacing is illustrative.

## Weather and limitations

[Open-Meteo](https://open-meteo.com/) under CC BY 4.0 supplies modeled conditions at Glebe Mountain and Magic Mountain Base Lodge. The [NWS Albany forecast](https://api.weather.gov/gridpoints/ALY/101,93/forecast/hourly) and off-mountain [KVSF observations](https://api.weather.gov/stations/KVSF/observations) inform the sky. The snapshot covers 27 December 2026 at 03:45 EST and 26 December at noon EST. A later snapshot from the national weather service replaced this one. See [live weather](../../docs/live-weather.md).

Lift models and speeds are illustrative. No resort feed is used. Trails and tracks can cross private land. Verify access, closures and conditions locally. Terrain hazards are unverified. Do not use this visualization for navigation.

## Computed ski lines

Checked on 2026-12-31.

- `ski-line-exclusions.json` (ODbL) holds the land that is neither inside the [ski area](https://www.openstreetmap.org/way/452295412) nor public. It is stored as rectangles of 20 m cells. Public land comes from [PAD-US 4.1](https://doi.org/10.5066/P96WBCHS) of the U.S. Geological Survey and the [ownership layer](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_BasicOwnership_02/MapServer/0) of the U.S. Forest Service, both public domain. Ground within 11 m of a mapped run or lift always stays open. The file also holds each closure below that lies on open ground. The neighboring [Timber Ridge](https://www.openstreetmap.org/way/1092381874) and the nature preserve on Glebe Mountain are private land and stay out.
- All 3 computed ski lines stay inside the ski area and off the closures listed below.
- [Uphill travel](https://www.magicmtn.com/uphill-policy) is allowed only on designated paths. No line needs a climb.
- Closures: the quarry, landfill, industrial, military, reservoir and closed areas and the cliffs in OpenStreetMap (ODbL), [Superfund boundaries](https://www.epa.gov/superfund/superfund-data-and-reports) from EPA and [mine features](https://doi.org/10.5066/F78W3CHG) from USGS (80 m around each point), both public domain. No line crosses one.
- Not verified: property lines on the ground, forest orders and seasonal closures. Hike zones and cut-back lines still show closed and private land, and public ownership alone does not prove access.
