# Mont-Tremblant · Québec, Canada

## Map evidence

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Overpass extract dated 2026-12-27T09:43:28Z. The combined vectors, individual render layers, location tables and derived masks contain OSM data. Empty contribution collections remain separate. See reviewed IDs and the original query in osm.json.

The winter sports polygon is way 671144531. Include village approaches 653834193, 1289480894, 1280114477 and 1280114478 and lifts 30800613 and 31780320 outside its edge. The Voyageur tunnel is unlit in this map. Exclude the private chair 1293300645 and practice area 1359660371.

Pic White is the ski summit. Pic Johannsen is higher and farther north. The four face views center on the gondola, Duncan Express, Edge and Soleil Express. OSM 30794017 is Télécabine Express, also known as the [panoramic gondola](https://www.mont-tremblant.ca/fr/quoi-faire/f/122/telecabine-panoramique). The Émotion glade is way 31786838. Lac Tremblant uses relation 899762 with island cutouts.

Lodge ways include Le Grand Manitou (287963419), Chalet des Voyageurs (1289480849). Positive downhill lighting IDs are 653834193, 1007462120. Joining requires matching name, grade, lighting and glade tags. Routes include mapped ski tours and forest tracks. Streams and rivers use OSM waterway tags. Gaps in mapped channels are possible.

## Terrain and forest

Natural Resources Canada, [High Resolution Digital Elevation Model](https://open.canada.ca/data/dataset/957782bf-847c-4644-a757-e383c0057995), Open Government Licence – Canada. Source tiles include QC-600018-23_DIF_Grand_Mtl_2018-1m. The source manifest records the query, raster URLs and counts. Bare-earth 1 m samples were reprojected to EPSG 32618 and averaged to 2 m. Coverage is 100.00% of the 12 km square. All downhill and touring lines passed the 1 m interval coverage check. [Mapzen Terrarium](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) supplies distant context and 0 missing 10 m display cells. No coarse data supplies cliff or pitch measurements.

Candidate cliffs require 50° slope, 3 m local relief, 24 m² footprint and 4 m vertical span. Smoothed trail pitches use thresholds above 32° and 38°. They are unverified estimates. Check local access and closures. Never rely on this map for navigation or hazard assessment.

[Meta and WRI Canopy Height Maps v2](https://registry.opendata.aws/dataforgood-fb-forestsv2/) (2026), imagery © 2016 Vantor, CC BY 4.0. Quadkeys 0302303033, 0302303122. Heights are resampled, smoothed and classified at 4.5 m and 8 m. Mapped glades thin existing cover. [ESA WorldCover 2021 v200](https://esa-worldcover.org/en/data-access) supplied 6,491 missing pixels only, with 963 tree pixels. Contains modified Copernicus Sentinel data (2021) where used. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Conditions

[Open-Meteo model sample](https://api.open-meteo.com/v1/forecast?latitude=46.2200615,46.2098472&longitude=-74.5534083,-74.5853408&elevation=866,234&current=temperature_2m,wind_speed_10m,snowfall,cloud_cover,weather_code,visibility&hourly=temperature_2m,wind_speed_10m,snowfall,cloud_cover,weather_code,visibility&past_days=2&forecast_days=2&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch&timeformat=unixtime) under CC BY 4.0. The saved times are 2026-12-27T09:45:00.000Z and 2026-12-26T17:00:00.000Z. Summit and base readings represent lodge locations. Lift models and travel times are illustrative where OSM lacks dimensions or timing. No resort feed was queried. A later snapshot from the national weather service replaced this one. See [live weather](../../docs/live-weather.md).

## Access review · 31 December 2026

Nearly all of the ski area mapped in OpenStreetMap lies in Parc national du Mont-Tremblant, which allows [only the activities on its list](https://www.sepaq.com/sites/default/files/documents/mot_activites.pdf). The resort asks people who climb to use [designated trails and to come down on open runs](https://blogue.tremblant.ca/tips-alpine-touring-tremblant/). The map therefore shows no computed ski lines. One rectangle over the whole map in `ski-line-exclusions.json` keeps them off. It is an editorial limit, not a property line. Hike zones and cut-back lines remain as terrain estimates and give no permission to ski there.
