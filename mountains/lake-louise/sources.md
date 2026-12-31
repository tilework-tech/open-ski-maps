# Lake Louise · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, Overpass extract of 2026-12-29. Terrain flags have no field verification.

## References

Read on 2026-12-29, for facts only:

- Boundary: <https://www.openstreetmap.org/way/1388611703>
- Richardson’s Ridge: <https://www.skilouise.com/latest-news/richardsons-ridge-new-lift-and-ski-area/>
- Avalanche forecast: <https://avalanche.ca/>

## Reviewed

- OpenStreetMap maps the two joined base lodges as one building. The map calls it Lodge of the Ten Peaks.
- The Prunepicker platter is only proposed and left out.
- OpenStreetMap maps no backcountry gate, so the map shows none.

## Terrain

No open 1 m lidar covers this map. [NRCan MRDEM-30](https://open.canada.ca/data/en/dataset/18752265-bda3-498c-a4ba-9dfe68cb98da), a 30 m ground model, supplies all of it. The Terrain Tiles used elsewhere are wrong here: they come from a coarse model that lies about 60 m off to the side at Lake Louise, with height errors of up to 200 m in the parks, and a false step along the provincial border near Sunshine. MRDEM-30 differs from three independent models (ALOS, NASADEM and Copernicus GLO-30) by 6 to 15 m (standard deviation), and Terrain Tiles by 23 to 28 m. No cliff flags are shown.

## Live status

None. The status page loads a public file, but its host answers for robots.txt with a web page, so its rules are unknown.

## Ski lines

Refreshed on 2026-12-31. [ski-line-exclusions.json](ski-line-exclusions.json) keeps the 18 computed ski lines off the ground described here. No line crosses it. Hike zones and cut-back lines still show it.

- **Closures:** The whole map is national park. Review limits cover the three permanently closed areas on the [front](https://www.skilouise.com/wp-content/uploads/2025/12/llsr-front-side-and-larch-trail-map-25-26-v1.jpg) and [back](https://www.skilouise.com/wp-content/uploads/2025/12/llsr-backside-trail-map-25-26-v1.jpg) maps. Another closes the ground outside and west of the ski area, because the [site guidelines](https://pcweb2.azureedge.net/-/media/pn-np/ab/banff/wet4/pdf/pdf/2015-llsa_sg-final.pdf) discourage descents into the Whitehorn Wildlife Corridor.
- **Other mapped ground:** from OpenStreetMap, 2 cliffs, 3 industrial areas, major roads with 55 m on each side and railways with 30 m on each side.
- **Uphill travel:** The [resort’s FAQ](https://www.skilouise.com/faq/) allows no uphill traffic. The config therefore sets `liftAccessOnly`, so no line needs a climb.
- **Not verified:** Review limits are drawn by hand from artistic trail maps or resort rules, so their edges are approximate. The map has no lidar and no cliff flags. A line avoids a cliff only if OpenStreetMap maps it or the coarse model is too steep there. Temporary closures and leases are not included. Nobody has checked the lines on the ground, and they give no right of access.
