# Bromont · source notes

© OpenStreetMap contributors, [ODbL 1.0](https://www.openstreetmap.org/copyright). Overpass base 2026-12-27T10:01:50Z. Geometry and derived masks are separate from MIT code. Only positive lighting tags on individual ways count. Streams and rivers can be incomplete.

Winter sports way 1244097962 contains the seven slopes. The seven camera presets use the mapped lift lines. Lighting was checked on each downhill way across this entire polygon. The 67 positive ways include shared touring segments 758138607, 877672078 and 877672089. Petawawa 1343237652 has lighting and 1343237651 has no confirmation. Three ways are explicitly named fermé. The 21 closed rings tagged with a nonstandard difficulty are opt-in area perimeters. They do not supply surveyed descents or grades. Relations 13371881, 13371882, 13371883 and 13371959 supply touring routes.

Ways 843267761 and 76960277 supply the upper and base lodges. Mixed lift 198872993 uses six-seat chairs and eight-person cabins, consistent with [Lift Blog](https://liftblog.com/2018/04/21/bromont-announces-construction-of-canadas-second-chondola/) and the [independent lift directory](https://www.skiresort.com/en/ski-resort/bromont/ski-lifts/). The animation follows [four chairs per cabin](https://www.youtube.com/watch?v=E80ly7mmsmw), also reported by [SlopeEdge](https://www.slopeedge.ca/profile/3-shane/content/page/27/?all_activity=1). Spacing and speed are illustrative.

## Elevation and forest

NRCan High Resolution Digital Elevation Model, [Open Government Licence – Canada](https://open.canada.ca/en/open-government-licence-canada). Native 1 m DTM samples warped to UTM 18N and averaged to 2 m for terrain flags. Coverage across the 12 km frame is 100.00000%. Every sampled ski line has lidar. Mapzen Terrarium supplies regional relief. Terrain flags are estimates without field verification. Do not use this display for navigation or safety decisions.

- [NRCAN-Monteregie_2020-1m](https://canelevation-dem.s3.ca-central-1.amazonaws.com/hrdem-lidar/NRCAN-Monteregie_2020-1m-dtm.tif)
- [QC-600021_48_RiviereYamaskaChateauguay_2021-1m](https://canelevation-dem.s3.ca-central-1.amazonaws.com/hrdem-lidar/QC-600021_48_RiviereYamaskaChateauguay_2021-1m-dtm.tif)

Adapted from Meta and WRI Canopy Height v2 (2026), CC BY 4.0, imagery © 2016 Vantor. The mask uses 0 ESA WorldCover 2021 v200 gap pixels (CC BY 4.0), of which 0 are tree class. Thinning illustrates mapped glades.

- [0302312221](https://dataforgood-fb-data.s3.amazonaws.com/forests/v2/global/dinov3_global_chm_v2_ml3/chm/0302312221.tif)
- [0302312223](https://dataforgood-fb-data.s3.amazonaws.com/forests/v2/global/dinov3_global_chm_v2_ml3/chm/0302312223.tif)

Open-Meteo model estimates, CC BY 4.0. Summit and base elevations come from the display terrain. Snowfall and previous noon are grouped in America/Toronto. A later snapshot from the national weather service replaced this one. See [live weather](../../docs/live-weather.md).

## Access review · 31 December 2026

The resort tells skiers [never to venture off the trails](https://www.bromontmontagne.com/en/first-visit/ski-code-of-conduct/). The map therefore shows no computed ski lines. One rectangle over the whole map in `ski-line-exclusions.json` keeps them off. It is an editorial limit, not a property line. Hike zones and cut-back lines remain as terrain estimates and give no permission to ski there.
