# Hudson Bay Mountain

- [Skyline](https://www.openstreetmap.org/way/101303259) starts where [Rotary Trail to Town](https://www.openstreetmap.org/way/732797379) begins. The trail continues another 615 m down to town. Keep the whole trail on the map, but use the lower chair terminal and its terrain height (1,143 m) for the base weather and ski area vertical.
- The [parks guide](https://www.hudsonbaymountain.com/parksandtrails) and [snow report](https://www.hudsonbaymountain.com/snowreport) name Local Terrain Park. The map has one [snow park outline](https://www.openstreetmap.org/way/1163931312). The report's carpet has no verified match to the mapped handle tow.
- The repeated run names are adjoining sections or branches within 20 m of each other. Grooming lists do not establish opening status. A date on one lift cannot refresh the trail to town.

Geometry and IDs © OpenStreetMap contributors, ODbL 1.0. Terrain from NRCan (OGL Canada 2.0) and LidarBC (OGL BC 2.0). The pack credits the individual data sources.

## Ski lines

Refreshed on 2026-12-31. [ski-line-exclusions.json](ski-line-exclusions.json) keeps the 18 computed ski lines off the ground described here. No line crosses it. Hike zones and cut-back lines still show it.

- **Private land:** land outside the ski area that [ParcelMap BC](https://catalogue.data.gov.bc.ca/dataset/parcelmap-bc-parcel-fabric) does not list as provincial or local government land is excluded, as rectangles of 20 m cells with a 10 m margin. The ski area mapped in OpenStreetMap and 40 m around the runs and lifts stay open to the lines. Contains information licensed under the [Open Government Licence – British Columbia](https://www2.gov.bc.ca/gov/content?id=A519A56BC2BF44E4A008B33FCF527F61).
- **Closures:** The [trail map](https://www.hudsonbaymountain.com/_files/ugd/736eb6_18e11b76be004a9b9e319654db6acfd8.pdf) warns of gullies and cliffs beyond the boundary, so a review limit closes the ground north and west of the ski area.
- **Other mapped ground:** from OpenStreetMap, 1 industrial area, 3 reservoirs, major roads with 55 m on each side and railways with 30 m on each side.
- **Uphill travel:** The [safety page](https://www.hudsonbaymountain.com/safetyandrisk) allows skinning only on the Ptarmigan uptrack or outside the recreation area. The config therefore sets `liftAccessOnly`, so no line needs a climb.
- **Not verified:** Review limits are drawn by hand from artistic trail maps or resort rules, so their edges are approximate. ParcelMap BC is not a legal survey, and land without a parcel counts as Crown land. Temporary closures and leases are not included. Nobody has checked the lines on the ground, and they give no right of access.
