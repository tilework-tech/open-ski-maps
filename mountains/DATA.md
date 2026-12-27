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


## Pico and Okemo render packs

The two `pack/` directories use the same v6 grid conventions as Killington. Each `mountain.json` lists 3DEP tile URLs, USGS 3DHP channel service, weather locations, canopy quadkeys and references. The 26 December 2026 Vermont extract from Geofabrik supplies OpenStreetMap geometry. The derived vectors, label positions and mask overlays are © OpenStreetMap contributors under ODbL 1.0. Keep them separate from original contributor GeoJSON.

Terrain comes from USGS 3DEP VT Statewide A23 with USGS 1 arc-second distant elevations. Meta/WRI canopy v2 uses the same credits as Killington. ESA WorldCover 2021 v200 (CC BY 4.0) supplies tree classes for missing pixels in northwest Pico. Weather credits and sample operation caveats also match Killington. No field verification was performed. The 2 m cliff mask describes bare ground and can flag steep banks under bridges.

## Southern Vermont render packs

The source records for [Stratton](stratton/pack/sources.md), [Bromley](bromley/pack/sources.md) and [Magic Mountain](magic-mountain/pack/sources.md) describe ODbL features, lidar-derived warnings, tree cover, NWS Albany weather grids and mapped uphill segments. The catalog’s glade flag for Stratton reflects OSM glade lines and polygons including Test Pilot and Moonbeam. Catalog statistics count upstream features. Render packs consolidate matching trail segments and exclude tubing lifts.

## Bolton Valley, Stowe and Smugglers’ Notch

- The 26 December 2026 Vermont extract from Geofabrik supplies trails, lifts, lodge locations, boundaries, tracks and mask features. © OpenStreetMap contributors, ODbL 1.0. See each pack’s `config.json` for boundary IDs, reviewed exceptions and references. Night lighting follows tagged downhill ways. Closures, queues and waits are illustrative.
- The terrain uses USGS Vermont Statewide A23 1 m lidar and outer 1 arc-second DEM tiles. Cliff candidates and steepness samples use a 2 m grid of bare earth. Channels come from USGS 3DHP. None of this establishes safe passage.
- Forest masks resample Meta/WRI Canopy Height v2 (2026), CC BY 4.0, imagery © 2016 Vantor. ESA WorldCover 2021 v200, CC BY 4.0, fills missing classes at Stowe and Smugglers’ Notch. OpenStreetMap features influence clearing and thinning.
- Summit and base estimates use Open-Meteo, CC BY 4.0, with NWS Burlington forecasts and Morrisville–Stowe (KMVL) observations. Embedded snapshots are dated. Keep live refresh disabled for public use until provider terms are confirmed.

## Northern Vermont and White Mountains

Jay Peak, Cannon and Loon use OSM-derived vectors under ODbL. Each pack records its dated Geofabrik extract, winter sports boundary and reviewed exceptions in config.json. Cannon includes the retired Aerial Tramway II as a historical model from way 158306412 version 8. Loon excludes the retired Little Sister Double. These decisions are preserved when packs are regenerated.

See each pack’s mountain.json for USGS 3DEP terrain tiles, 3DHP streams, Meta/WRI canopy height v2, ESA WorldCover 2021 fallback and weather sources. Terrain flags mark unverified bare-earth slope and relief estimates. A hiking corridor shown on the Backcountry layer does not establish winter access or skiability.

## Ice Coast Wave 6

The render inputs for [Mount Snow](mount-snow/pack/sources.md), [Whiteface](whiteface/pack/sources.md) and [Sugarloaf](sugarloaf/pack/sources.md) use OpenStreetMap data under ODbL, USGS 3DEP and 3DHP, and canopy height from Meta and WRI. See each source record for credits and limitations.

## Waterville Valley, Bretton Woods and Sunday River

- Geofabrik’s New Hampshire and Maine extracts dated 26 December 2026 supply mapped boundaries, trails, lifts, lodge positions, tracks and features used in texture masks. © OpenStreetMap contributors, ODbL 1.0. Keep attribution with the derived data. See the configs for [Waterville Valley](waterville-valley/pack/config.json), [Bretton Woods](bretton-woods/pack/config.json) and [Sunday River](sunday-river/pack/config.json) for source links, lift references, lighting tags and reviewed exceptions.
- Each `mountain.json` records USGS 3DEP 1 m lidar tiles, outer 1 arc-second elevation tiles and the USGS 3DHP layer 50 channel source. Cliff candidates and trail steepness use a 2 m bare-earth grid. These estimates and mapped backcountry routes do not establish safe passage or permission to enter.
- Forest masks resample Meta/WRI Canopy Height Maps v2 (2026), CC BY 4.0, imagery © 2016 Vantor. ESA WorldCover 2021 v200, CC BY 4.0, supplies tree classes where canopy data is missing. See `sources.canopyFallback` for the affected pixels. OpenStreetMap features guide clearing and glade thinning.
- Summit and base estimates use Open-Meteo under CC BY 4.0. NWS Gray supplies forecasts. Regional observations come from KHIE for the New Hampshire maps and KBML for Sunday River. Snapshots are dated. Keep live refresh disabled for public use pending provider approval. Openings, waits, queues and lodge activity are illustrative.
