# Sugarbush Resort · source notes

## Geography and access

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL, via the [Geofabrik Vermont extract](https://download.geofabrik.de/north-america/us/vermont.html) dated 26 December 2026 at 21:21 UTC. Configuration records the exact PBF and [resort polygon](https://www.openstreetmap.org/way/1094579154). The map preserves individual OSM grades, including the double black on [Paradise](https://www.openstreetmap.org/way/44972406). A trail can have multiple segments.

The [Gate House Lodge](https://www.openstreetmap.org/way/44972489) and [Mt. Ellen Lodge](https://www.openstreetmap.org/way/32587077) labels use their mapped buildings. Lincoln Peak Village uses the [Sugarbush Resort hotel footprint](https://www.openstreetmap.org/way/44972333) as a landmark. These points do not identify entrances or establish opening hours.

The [Long Trail](https://www.openstreetmap.org/relation/391736) is a hiking corridor. The [Catamount Trail](https://catamounttrail.org/ski-the-trail/ct-section-list/) crosses both public and private land. Mapped tracks, including Slide Brook Road, carry no guarantee of permission or winter passage.

**Slide Brook Basin** is an area reference where [the inter-peak lift](https://www.openstreetmap.org/way/44992147) crosses USGS channel 4K1VJ. The [historical access description](https://vtskiandride.com/know-before-you-go-resorts-policies-on-backcountry-access/) identifies unpatrolled terrain. No descent, skiable glade boundary or exit was verified there. Check current restrictions locally.

## Terrain, forest and streams

Terrain provenance records the 3DEP query, VT Statewide A23 tiles, NAVD 88 datum and distant elevation sources. The USGS 3DHP query is stored under `hydroQuery`. Only channel lines enter the stream layer. The terrain analysis preserves 2 m cliff candidates independently of display slopes. Lift Line in the Castlerock sector intersects a candidate cell. This is a terrain estimate without field verification.

[Meta and WRI Canopy Height Maps v2](https://registry.opendata.aws/dataforgood-fb-forestsv2/) (2026), imagery © 2016 Vantor, accessed 27 December 2026. Tile `0302330022` was resampled, smoothed and classified. Where heights were missing (0.31% of the texture), [ESA WorldCover 2021 v200](https://esa-worldcover.org/en/data-access) tile `N42W075` provided a binary tree class. Both datasets use [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Eden and [Paradise Woods](https://www.openstreetmap.org/way/44972423) use named wood polygons for thinning alongside OSM glade lines such as Deeper Sleeper. The woods polygon supplies no trail centerline.

## Lifts and weather

[Lift Blog's inventory](https://liftblog.com/sugarbush-vt/) supplies chair types and published ride times in lift specifications. [Slide Brook Express](https://liftblog.com/slide-brook-express-sugarbush-vt/) is a two-way transfer. Former GMVS T-Bar and Poma alignments are excluded. The current KBRA T-Bar lacks verified geometry in this extract. Tommy’s Toy uses a generic surface model because the equipment type is uncertain. Operations, queues and waits are illustrative.

Weather points are Lincoln Peak and Gate House Lodge. [Open-Meteo](https://open-meteo.com/) (CC BY 4.0) models temperatures, wind and snow at those elevations. [NWS Burlington grid 101,42](https://api.weather.gov/gridpoints/BTV/101,42/forecast/hourly) and regional [KMPV observations](https://api.weather.gov/stations/KMPV/observations) inform sky conditions. The snapshot covers 27 December 2026 at 03:30 EST and 26 December at noon EST. These are regional and modeled data, independent of resort reporting. A later snapshot from the national weather service replaced this one. See [live weather](../../docs/live-weather.md).
