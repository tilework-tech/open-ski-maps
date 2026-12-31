# Mad River Glen · source notes

## Geography and access

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL, via the [Geofabrik Vermont extract](https://download.geofabrik.de/north-america/us/vermont.html) dated 26 December 2026 at 21:21 UTC. Configuration records the exact PBF and [resort polygon](https://www.openstreetmap.org/way/1094318196). [Stark Mountain](https://www.openstreetmap.org/node/356555292) lies south of the Single Chair summit. [Stark’s Nest](https://www.openstreetmap.org/way/31433309) and [Basebox](https://www.openstreetmap.org/way/31433179) use mapped building footprints. Labels do not identify entrances or staffing.

[Paradise](https://www.openstreetmap.org/way/893384612) and [Chute](https://www.openstreetmap.org/way/31477943) carry the OSM advanced grade. No downhill segment here has the expert tag. Ben’s Glade, Gazelle Glades and six unnamed segments have no grade and display as unrated. Lidar pitch never supplies a missing difficulty rating.

The [Long Trail](https://www.openstreetmap.org/relation/391736) follows the ridge as a hiking corridor. The [Catamount Trail](https://catamounttrail.org/ski-the-trail/ct-section-list/) crosses public and private land. Tracks can be restricted. Check winter access and permissions locally.

**19th Hole** is an [informal name associated with Antelope](https://vtskiandride.com/soul-revival-70-years-of-mad-river-glen/). Its community note provides context only. No verified descent, entrance, exit or separate woods polygon was available for that name or for the woods around Stark’s Nest.

## Terrain, forest and streams

Terrain provenance records the USGS 3DEP query, VT Statewide A23 tiles, NAVD 88 datum and distant relief. The exact USGS 3DHP request appears under `hydroQuery` in the vector pack. Only channel lines enter the stream layer. The 2 m analysis flags possible drops near Paradise and Gazelle Glades. These estimates lack field verification.

[Meta and WRI Canopy Height Maps v2](https://registry.opendata.aws/dataforgood-fb-forestsv2/) (2026), imagery © 2016 Vantor, accessed 27 December 2026. Tile `0302330022` was resampled, smoothed and classified. [ESA WorldCover 2021 v200](https://esa-worldcover.org/en/data-access) tile `N42W075` supplied a binary tree class only where heights were missing (0.41% of the texture). Both datasets use [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The thinning mask follows OSM glade tags plus the named Ben’s, Upper and Lower Glade ways. Tree spacing is illustrative.

## Lifts and weather

[Lift Blog’s inventory](https://liftblog.com/mad-river-glen-vt/) supplies chair types and published travel times in lift specifications. The [Single Chair rebuild](https://liftblog.com/2015/10/09/rebuilding-mad-river-glens-single-chair/) documents its lattice towers, vaulted base terminal and single-seat carriers. Both the Single Chair and [Sunnyside Double](https://liftblog.com/sunnyside-mad-river-glen-vt/) have intermediate unloads. Their modeled positions use approximate OSM vertices.

Weather points are Stark’s Nest and Basebox. [Open-Meteo](https://open-meteo.com/) (CC BY 4.0) models temperatures, wind and snowfall at those elevations. [NWS Burlington grid 100,45](https://api.weather.gov/gridpoints/BTV/100,45/forecast/hourly) and regional [KMPV observations](https://api.weather.gov/stations/KMPV/observations) inform sky conditions. The snapshot covers 27 December 2026 at 03:30 EST and 26 December at noon EST. The station is off mountain. A later snapshot from the national weather service replaced this one. See [live weather](../../docs/live-weather.md).

## Computed ski lines

Checked on 2026-12-31.

- The [woods policy](https://www.madriverglen.com/woods-skiing-policy/) says not to leave the ski area boundary. `ski-line-exclusions.json` (ODbL) therefore holds everything outside the [ski area](https://www.openstreetmap.org/way/1094318196), as rectangles of 20 m cells. Ground within 11 m of a mapped run or lift always stays open.
- All 2 computed ski lines stay inside the ski area and off the closures listed below.
- The cooperative [bought land around the ski area](https://www.madriverglen.com/20th_land_acquisition/) in 2026. OpenStreetMap does not include it yet, and the policy has not changed, so it stays out.
- Closures: the quarry, landfill, industrial, military, reservoir and closed areas and the cliffs in OpenStreetMap (ODbL), [Superfund boundaries](https://www.epa.gov/superfund/superfund-data-and-reports) from EPA and [mine features](https://doi.org/10.5066/F78W3CHG) from USGS (80 m around each point), both public domain. No line crosses one.
- Not verified: property lines on the ground, forest orders and seasonal closures. Hike zones and cut-back lines still show closed and private land, and public ownership alone does not prove access.
