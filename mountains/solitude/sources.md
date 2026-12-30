# Solitude Mountain Resort · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Extract and checks dated 2026-12-30.

- The [ski area](https://www.openstreetmap.org/way/682230006) has an outline of its own, so the map leaves out the runs of [Brighton](https://www.openstreetmap.org/way/682230007) and [Alta](https://www.openstreetmap.org/way/1023308077).
- The Honeycomb and Black Bess chutes are tagged as freeride. They stay in Backcountry with a label, because Solitude opens such terrain through [gates](https://www.solitudemountain.com/mountain-and-village/mountain-information/mountain-safety). Uphill travel has its own [policy](https://solitudemountain.com/landing-pages/uphill-travel).
- [ski-line-exclusions.json](ski-line-exclusions.json) keeps computed ski lines off mapped mine ground, the neighboring ski areas and private land outside [Solitude](https://www.openstreetmap.org/way/682230006). Private land comes from the [Surface Management Agency map](https://gis.blm.gov/arcgis/rest/services/lands/BLM_Natl_SMA_LimitedScale/MapServer) of the U.S. Bureau of Land Management, public domain. It is drawn at a small scale, so its edges are approximate. Cut-back lines and hike zones still cross such land, and a note on the map says so. One cut-back line crosses the outline of an [old mine](https://www.openstreetmap.org/way/1189723101).
- No rule was found that closes the Salt Lake City watershed to skiers. The [published rules](https://cwc.utah.gov/watershed-101/) limit dogs, swimming, camping and vehicles. The text of the city code could not be read.
- [USGS 3DEP](https://www.usgs.gov/3d-elevation-program) 1 m lidar covers the whole map. The survey that is wrong at a lake above Snowbird agrees here with the 2018 and 2020 surveys within 7 m everywhere.
- There is no live status. The [conditions page](https://www.solitudemountain.com/mountain-and-village/conditions-and-maps) loads it from a service that asks for a key.
- The nearest weather station does not report clouds, so observations come from [Heber Valley Airport](https://api.weather.gov/stations/KHCR).
