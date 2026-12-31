# Mont-Orford · source notes

© OpenStreetMap contributors, [ODbL 1.0](https://www.openstreetmap.org/copyright). Overpass base 2026-12-27T10:01:50Z. Geometry and derived masks are separate from MIT code. Only positive lighting tags on individual ways count. Streams and rivers can be incomplete.

Winter sports relation 15656310 uses outer ways 1157946490 and 105241457. The peak labels come from nodes 453949165, 712812583 and 712807459. Abri Orford node 10592449454 lies within building 894079851. The base building 42529030 contains locker node 4346673572. Rental node 4346673569 is in the separate building 435351533. Its label is descriptive. The three carpet labels describe location.

Way 105241452 describes three six-seat chairs alternating with one eight-person gondola. The occupancy tag alone would produce an incorrect eight-seat chair. Check the [independent lift directory](https://www.skiresort.com/en/ski-resort/mont-orford/ski-lifts/). The map shows both. Le Carcajou and the two Mille-Pattes sections have approximate alignments. On Le Lièvre, way 894061162 carries a membership or day permit caveat. Chemin de la Tour way 88278389 also carries a piste name and appears in both touring and tracks. No line establishes permission to ski in the park.

## Elevation and forest

NRCan High Resolution Digital Elevation Model, [Open Government Licence – Canada](https://open.canada.ca/en/open-government-licence-canada). Native 1 m DTM samples warped to UTM 18N and averaged to 2 m for terrain flags. Coverage across the 12 km frame is 100.00000%. Every sampled ski line has lidar. Mapzen Terrarium supplies regional relief. Terrain flags are estimates without field verification. Do not use this display for navigation or safety decisions.

- [QC-600024_71_Lidar_Estrie_zone_Ouest_2024-1m](https://canelevation-dem.s3.ca-central-1.amazonaws.com/hrdem-lidar/QC-600024_71_Lidar_Estrie_zone_Ouest_2024-1m-dtm.tif)

Adapted from Meta and WRI Canopy Height v2 (2026), CC BY 4.0, imagery © 2016 Vantor. The mask uses 96,512 ESA WorldCover 2021 v200 gap pixels (CC BY 4.0), of which 65,208 are tree class. Thinning illustrates mapped glades.

- [0302312230](https://dataforgood-fb-data.s3.amazonaws.com/forests/v2/global/dinov3_global_chm_v2_ml3/chm/0302312230.tif)
- [0302312232](https://dataforgood-fb-data.s3.amazonaws.com/forests/v2/global/dinov3_global_chm_v2_ml3/chm/0302312232.tif)
- [N45W075](https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N45W075_Map.tif)

Open-Meteo model estimates, CC BY 4.0. Summit and base elevations come from the display terrain. Snowfall and previous noon are grouped in America/Toronto. A later snapshot from the national weather service replaced this one. See [live weather](../../docs/live-weather.md).

## Access review · 31 December 2026

The resort tells skiers [never to leave the runs](https://montorford.com/fr-ca/hiver/condition-randonnee/). The national park around it allows alpine touring [only in set zones](https://sepaq.com/resources/docs/pq/mor/mor_guide_sentiers_hiver.pdf). The map therefore shows no computed ski lines. One rectangle over the whole map in `ski-line-exclusions.json` keeps them off. It is an editorial limit, not a property line. Hike zones and cut-back lines remain as terrain estimates and give no permission to ski there.
