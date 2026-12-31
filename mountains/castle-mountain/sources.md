# Castle Mountain Resort · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Map and access review on 2026-12-30.

- NRCan HRDEM 1 m lidar from the 2016 East Kootenay survey covers 74.1%. MRDEM-30 fills 25.86% and Terrain Tiles fill the last 0.04%. Weather uses Environment and Climate Change Canada.
- The [resort’s description](https://www.skicastle.ca/hiking/) places the trailhead between the Day Lodge and T-Bar Pub. OSM places the pub in the smaller footprint. The larger adjacent building is the Day Lodge. The [conditions page](https://www.skicastle.ca/snowreport/) identifies Sundance and Tamarack with Blue and Red in parentheses. Minus One and Two use digits on the map. The snow update time is separate from the lift and run tables.
- The [uphill policy](https://www.skicastle.ca/uphill/) requires a ticket or pass and a designated route. The Stagecoach sector is closed to uphill travel. The [backcountry notice](https://www.skicastle.ca/wp-content/uploads/2016/12/Backcountry-skiing-statement.pdf) identifies Lower Haig Creek as closed.

## Ski lines

Refreshed on 2026-12-31. [ski-line-exclusions.json](ski-line-exclusions.json) keeps the 18 computed ski lines off the ground described here. No line crosses it. Hike zones and cut-back lines still show it.

- **Closures:** The [backcountry notice](https://www.skicastle.ca/wp-content/uploads/2016/12/Backcountry-skiing-statement.pdf) identifies Lower Haig Creek as closed, so a review limit closes everything outside the ski area. Two more cover the permanently closed areas of the [Haig](https://www.skicastle.ca/wp-content/uploads/2026/10/25-26-Mount-Haig-Med-Res-Web-scaled-1.jpg) and [Gravenstafel](https://www.skicastle.ca/wp-content/uploads/2026/10/25-26-Gravenstafel-Peak-Med-Res-Web-scaled-1.jpg) maps, below Cinch Traverse and below North Road.
- **Other mapped ground:** from OpenStreetMap, 1 cliff.
- **Uphill travel:** The [uphill policy](https://www.skicastle.ca/uphill/) allows one designated route. The config therefore sets `liftAccessOnly`, so no line needs a climb.
- **Not verified:** Review limits are drawn by hand from artistic trail maps or resort rules, so their edges are approximate. Temporary closures and leases are not included. Nobody has checked the lines on the ground, and they give no right of access.
