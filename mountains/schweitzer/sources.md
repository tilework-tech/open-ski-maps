# Schweitzer · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Extract and checks dated 2026-12-30.

- The resort's [stats page](https://www.schweitzer.com/discover-schweitzer/stats-and-info) counts one high-speed six-pack, four high-speed quads, two triples, one double, a T-bar and a conveyor. OSM has the same ten lifts but no speed for Great Escape, so `config.json` adds it. Glade-iator, SARS Spur and Kohli's Big Timber are spelled as in the report.
- Sandpoint's [watershed plan](https://pendoreillepedalers.org/wp-content/uploads/2023/11/Little-Sand-Creek-Watershed-Management-Plan.pdf) says that gates limit public access to most of the city's land in the Little Sand Creek basin, which supplies its drinking water. We found no clear rule for skiing off the trails there. `ski-line-exclusions.json` keeps the computed ski lines out of the whole Sand Creek basin on this map, from the [USGS Watershed Boundary Dataset](https://www.usgs.gov/national-hydrography/watershed-boundary-dataset), public domain. Hike zones and cut-back lines still show the terrain, and a note says so.
- The resort allows access out of bounds [through its gates only](https://www.schweitzer.com/mountain-info/safety-and-conduct). OSM has no ski gate here. Three quarters of the map is private land, including the resort. We found no other published closure.
- No quarry, landfill, industrial or military area, Superfund site or closed public land in PAD-US lies on the map. Two routes tagged as winter hikes, Screech Owl and Rolling Thunder, are left out because they are not ski routes.
- [USGS 3DEP](https://www.usgs.gov/3d-elevation-program), public domain. ID_NorthernID_2019_D19 covers the whole map at 1 m.
- Observations come from [Sandpoint](https://api.weather.gov/stations/KSZT), because the sensor on the mountain reports no clouds. The resort confirms [twilight skiing](https://www.schweitzer.com/things-to-do/activities/twilight-skiing) on some evenings. Lit runs follow OSM.
- The [report](https://www.schweitzer.com/mountain-info/mountain-report) is read from the public [Mountain Powder directory](https://www.mtnpowder.com/feed/).
