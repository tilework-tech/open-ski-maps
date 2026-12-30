# Arctic Valley Ski Area · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Extract and checks dated 2026-12-30.

- The [2023 master plan](https://arcticvalley.org/wp/wp-content/uploads/2024/11/231009-Arctic-Valley-Master-Plan-Final.pdf) gives the capacity, rope speed and chair spacing of both chairlifts. They work out to two seats. The beginner rope tow is not in OSM, so the map leaves it out.
- OSM has Randy Bowl where the resort's [trail map](https://arcticvalley.org/winter/ski-lifts/) has Rondy Bowl. No lines or ratings come from the resort.
- The national 1 m catalog omits the [2015 Anchorage survey](https://www.usgs.gov/3d-elevation-program), so `usgsSurveys` names it. It covers the whole map.
- [Joint Base Elmendorf-Richardson](https://www.openstreetmap.org/relation/14483029) covers 35% of the map, beginning just west of the lifts. The master plan says that part of it is off limits. `ski-line-exclusions.json` (ODbL) keeps the computed ski lines out of it. Hike zones and cut-back lines still show the terrain there, and a note says so.
- None of the 30 computed ski lines crosses a quarry, landfill, industrial or military area. No raw OSM way here has a `fixme` tag.
- Uphill routes come from the resort's [conditions page](https://arcticvalley.org/conditions/).
- NWS lists no station for this forecast cell. Observations come from [Bryant Army Airfield](https://api.weather.gov/stations/PAFR), 8 km away and about 1,100 m lower than the summit. It is the nearest station that reports clouds.
- The conditions page gives planned hours for the lifts, not an opening status. The hours stay on the page on days when the area is closed. The map has no live status.
