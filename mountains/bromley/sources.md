# Bromley Mountain · Vermont

## Mapped features

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under ODbL 1.0. The [Vermont extract](https://download.geofabrik.de/north-america/us/vermont/vermont-261226.osm.pbf) is dated 26 December 2026, 21:21 UTC. Configuration records the [winter sports boundary](https://www.openstreetmap.org/way/1096045891) and reviewed way IDs. Derived geometry, footprints, positions and texture masks retain that attribution. Empty GeoJSON files are reserved for original contributions.

Bromley Mountain is OSM node 553722154. The base marker uses unnamed OSM building 995018876 at [124 Bromley Lodge Road](https://skivermont.com/pr-contacts), matched against Vermont E911. [Lift inventory](https://liftblog.com/bromley-vt/) and [lift history](https://www.newenglandskihistory.com/Vermont/bromley.php) supplement OSM. Lord’s Prayer is mapped as a T-bar. Sun Mountain Express is a detachable quad and Blue Ribbon is a fixed quad.

Orion is a centerline. OSM maps Everglade, Avalanche Glade and The Plunge as areas. The outlines show the boundaries. Twenty unnamed downhill segments have no grade. The Long Trail and Appalachian Trail share a hiking corridor. Catamount Trail relation 7137330 is a ski corridor. [Uphill New England](https://www.uphillnewengland.org/partner-mountains/bromley) identifies the Twister ascent. Only matched sections are shown, leaving a gap at the piste called Route 100.

## Elevation, streams and forest

Terrain provenance records the USGS 3DEP ImageServer query, VT Statewide A23 lidar tiles and regional relief. [USGS elevation queries](https://epqs.nationalmap.gov/) supply the ground samples at the named peak and base. The exact USGS 3DHP layer 50 query is in osm.json under `hydroQuery`. Only channel lines enter the stream layer.

Elevation processing averages 1 m bare earth into 2 m cells. Cliff candidates require 50° slope, 3 m local relief, 24 m² of connected area and 4 m of elevation range. The 10 m display grid preserves candidate cells by maximum pooling. Trail flags use smoothed 2 m pitches sampled every metre along the mapped line. A crossing can pick up adjacent or underlying terrain. Difficulty follows OSM independently of pitch.

[Canopy Height Maps v2](https://registry.opendata.aws/dataforgood-fb-forestsv2/) from Meta and WRI (2026), imagery © 2016 Vantor. Accessed 27 December 2026. Tiles 0302330222 were resampled, smoothed and classified at 4.5 m and 8 m. [ESA WorldCover 2021 v200](https://esa-worldcover.org/en/data-access) N42W075 supplied the missing tree class for 82,034 pixels (0.87%). © ESA WorldCover project 2021. Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium. Canopy inputs use [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Mapped glades thin existing tree cover. Tree spacing is illustrative.

## Weather and limitations

[Open-Meteo](https://open-meteo.com/) under CC BY 4.0 supplies modeled conditions at Bromley Mountain and Bromley Base Lodge. The [NWS Albany forecast](https://api.weather.gov/gridpoints/ALY/95,94/forecast/hourly) and off-mountain [KRUT observations](https://api.weather.gov/stations/KRUT/observations) inform the sky. The snapshot covers 27 December 2026 at 03:45 EST and 26 December at noon EST. A later snapshot from the national weather service replaced this one. See [live weather](../../docs/live-weather.md).

Lift models and speeds are illustrative. No resort feed is used. Trails and tracks can cross private land. Verify access, closures and conditions locally. Terrain hazards are unverified. Do not use this visualization for navigation.

## Computed ski lines

Checked on 2026-12-31.

- The [ski patrol](https://bromley.com/ski-patrol) asks skiers to stay in bounds, although national forest lies beyond the boundary. `ski-line-exclusions.json` (ODbL) therefore holds everything outside the [ski area](https://www.openstreetmap.org/way/1096045891), as rectangles of 20 m cells. Ground within 11 m of a mapped run or lift always stays open.
- All 2 computed ski lines stay inside the ski area and off the closures listed below.
- Closures: the quarry, landfill, industrial, military, reservoir and closed areas and the cliffs in OpenStreetMap (ODbL), [Superfund boundaries](https://www.epa.gov/superfund/superfund-data-and-reports) from EPA and [mine features](https://doi.org/10.5066/F78W3CHG) from USGS (80 m around each point), both public domain. No line crosses one.
- Not verified: property lines on the ground, forest orders and seasonal closures. Hike zones and cut-back lines still show closed and private land, and public ownership alone does not prove access.
