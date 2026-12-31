# Middlebury Snow Bowl · Vermont

## Geography and access

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. The [Geofabrik Vermont extract](https://download.geofabrik.de/north-america/us/vermont/vermont-261226.osm.pbf) is dated 26 December 2026 at 21:21 UTC. Keep OSM-derived layers separate from the empty MIT GeoJSON contribution layers.

- [Winter sports way 32644222](https://www.openstreetmap.org/way/32644222) identifies the Snow Bowl. Its 27 mapped downhill features include two unnamed connectors, three glades and no OSM expert grade. [Rikert](https://www.openstreetmap.org/way/1367387224) is a separate Nordic area.
- Sheehan is a [fixed-grip quad](https://www.newenglandskiindustry.com/viewstory.php?storyid=1019). The [Worth Mountain](https://www.openstreetmap.org/way/255716279) and [Bailey Falls](https://www.openstreetmap.org/way/255716399) chairs are triples. The [Magic Carpet](https://www.openstreetmap.org/way/255716894) serves the beginner area. The [Neil Starr Shelter](https://www.openstreetmap.org/way/444989220) and [main base lodge](https://www.middlebury.edu/stories/archive/2004/06/middlebury-college-snow-bowl-feature-renovated-starr-shelter-start-new-ski-season) are one building.
- No downhill way carries a positive OSM lighting tag. The [Mountain Times](https://mountaintimes.info/2023/12/20/snowbowl-debuts-night-skiing/) identifies Lang, Cameron, Kelton and the Magic Carpet beginner area. The reviewed configuration assigns lighting to those mapped lines. This indicates installed lighting only.
- The [Long Trail](https://www.openstreetmap.org/relation/391736) is a hiking corridor. The [Catamount Trail](https://www.openstreetmap.org/relation/7137330) shares several segments with Rikert. Shared ways use the Catamount name, and other Rikert Nordic lines use OSM network and piste tags. Check passes, winter access and posted closures locally.

## Terrain and weather

Terrain provenance records the [USGS 3DEP](https://www.usgs.gov/3d-elevation-program) query and 1 m VT_Statewide_A23 tiles in EPSG:26918. The [USGS 3DHP layer 50](https://hydro.nationalmap.gov/arcgis/rest/services/3DHP_all/MapServer/50) channel query is in osm.json under `hydroQuery`. Both USGS sources are public domain.

[Canopy Height Maps v2](https://registry.opendata.aws/dataforgood-fb-forestsv2/) by Meta and WRI (2026), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Tile 0302330200 was resampled, smoothed, classified and thinned along mapped glade lines. Imagery © 2016 Vantor. [ESA WorldCover 2021 v200](https://esa-worldcover.org/en/data-access), © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021), CC BY 4.0, supplied tree classes for the 350,010 missing pixels (3.71%) from N42W075.

[Open-Meteo](https://open-meteo.com/) (CC BY 4.0) models conditions at the [Worth Mountain geographic summit](https://www.openstreetmap.org/node/356555357) and base lodge centroid. [USGS EPQS](https://epqs.nationalmap.gov/) 1 m raster 30252 gives 987 m and 556 m respectively. The geographic summit is about two kilometres south of the upper lift terminal. The [NWS Burlington hourly forecast](https://api.weather.gov/gridpoints/BTV/101,32/forecast/hourly) and [KRUT observations](https://api.weather.gov/stations/KRUT/observations) supply regional sky information for the snapshot. A later snapshot from the national weather service replaced this one. See [live weather](../../docs/live-weather.md).

The cliff and slope estimates have no field verification. Do not use this map for navigation.

## Computed ski lines

Checked on 2026-12-31.

- `ski-line-exclusions.json` (ODbL) holds the land that is neither inside the [ski area](https://www.openstreetmap.org/way/32644222) nor public. It is stored as rectangles of 20 m cells. Public land comes from [PAD-US 4.1](https://doi.org/10.5066/P96WBCHS) of the U.S. Geological Survey and the [ownership layer](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_BasicOwnership_02/MapServer/0) of the U.S. Forest Service, both public domain. Ground within 11 m of a mapped run or lift always stays open. The file also holds each closure below that lies on open ground.
- All 2 computed ski lines stay inside the ski area and off the closures listed below.
- The [uphill policy](https://middleburysnowbowl.com/uphill-policy/) asks people who climb to stay inside the ski area on the way down. No line needs a climb. No line enters the Breadloaf or Joseph Battell wilderness areas.
- Closures: the quarry, landfill, industrial, military, reservoir and closed areas and the cliffs in OpenStreetMap (ODbL), [Superfund boundaries](https://www.epa.gov/superfund/superfund-data-and-reports) from EPA and [mine features](https://doi.org/10.5066/F78W3CHG) from USGS (80 m around each point), both public domain. No line crosses one.
- Not verified: property lines on the ground, forest orders and seasonal closures. Hike zones and cut-back lines still show closed and private land, and public ownership alone does not prove access.
