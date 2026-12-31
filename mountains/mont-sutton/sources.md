# Mont Sutton · source notes

© OpenStreetMap contributors, [ODbL 1.0](https://www.openstreetmap.org/copyright). Overpass base 2026-12-27T10:01:50Z. Geometry and derived masks are separate from MIT code. Only positive lighting tags on individual ways count. Streams and rivers can be incomplete.

Sutton lacks an OSM winter sports polygon. The reviewed list in the configuration includes the Paisible relation 20270140 and its track member 842873181. Relation 12178413 supplies Piste d’Ascension. Its repeated way 842503569 is counted once per route. Sous-bois Startlet is an opt-in descent with unverified access. The expert wood polygons for Séduction, Extase and Fantaisie thin existing canopy without adding duplicate centerlines. Names containing Sous-bois, mapped wooded piste polygons and explicit tags support the glade decisions. Two segments lack difficulty. The map makes no claim about the percentage of gladed acreage.

The ski summit uses chair VII’s upper terminal. Round Top is a separate peak. The upper refuge uses way 332022177. Building 111032935 contains Bar Le Tucker node 5093500725. Chalet Altitude 400 is a descriptive label. The six retained lift lines use [mapped capacities and independent listings](https://www.skiresort.com/en/ski-resort/mont-sutton/ski-lifts/). The [2026 replacement](https://www.peakrankings.com/content/ski-resort-upgrades-2026-27) supersedes I, I Ouest and II Ouest. Their old double-chair alignments are excluded. The new quad and carpet have no verified lines here.

## Elevation and forest

NRCan High Resolution Digital Elevation Model, [Open Government Licence – Canada](https://open.canada.ca/en/open-government-licence-canada). Native 1 m DTM samples warped to UTM 18N and averaged to 2 m for terrain flags. Coverage across the 12 km frame is 99.99926%. Every sampled ski line has lidar. Mapzen Terrarium supplies regional relief. Terrain flags are estimates without field verification. Do not use this display for navigation or safety decisions.

- [NRCAN-FHIMP_PICAI_Richelieu_2022-1m](https://canelevation-dem.s3.ca-central-1.amazonaws.com/hrdem-lidar/NRCAN-FHIMP_PICAI_Richelieu_2022-1m-dtm.tif)
- [QC-600021_48_RiviereYamaskaChateauguay_2021-1m](https://canelevation-dem.s3.ca-central-1.amazonaws.com/hrdem-lidar/QC-600021_48_RiviereYamaskaChateauguay_2021-1m-dtm.tif)
- [QC-600024_71_Lidar_Estrie_zone_Ouest_2024-1m](https://canelevation-dem.s3.ca-central-1.amazonaws.com/hrdem-lidar/QC-600024_71_Lidar_Estrie_zone_Ouest_2024-1m-dtm.tif)

Adapted from Meta and WRI Canopy Height v2 (2026), CC BY 4.0, imagery © 2016 Vantor. The mask uses 0 ESA WorldCover 2021 v200 gap pixels (CC BY 4.0), of which 0 are tree class. Thinning illustrates mapped glades.

- [0302312223](https://dataforgood-fb-data.s3.amazonaws.com/forests/v2/global/dinov3_global_chm_v2_ml3/chm/0302312223.tif)
- [0302330001](https://dataforgood-fb-data.s3.amazonaws.com/forests/v2/global/dinov3_global_chm_v2_ml3/chm/0302330001.tif)

Open-Meteo model estimates, CC BY 4.0. Summit and base elevations come from the display terrain. Snowfall and previous noon are grouped in America/Toronto. A later snapshot from the national weather service replaced this one. See [live weather](../../docs/live-weather.md).

## Access review · 31 December 2026

The resort tells skiers [never to venture between trails or out of bounds](https://montsutton.com/en/safety-and-ski-patrol/). The Réserve naturelle des Montagnes-Vertes beside it [forbids off-trail skiing](https://sutton.ca/en/alpine-touring-and-off-piste-skiing-a-place-for-everything2023/). The map therefore shows no computed ski lines. One rectangle over the whole map in `ski-line-exclusions.json` keeps them off. It is an editorial limit, not a property line. Hike zones and cut-back lines remain as terrain estimates and give no permission to ski there.
