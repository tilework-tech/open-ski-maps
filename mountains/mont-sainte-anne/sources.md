# Mont-Sainte-Anne · Québec, Canada

## Map evidence

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Overpass extract dated 2026-12-27T09:44:29Z. The combined vectors, individual render layers, location tables and derived masks contain OSM data. Empty contribution collections remain separate. See reviewed IDs and the original query in osm.json.

The winter sports area is way 391681261. Preserve La Beaupré’s grade changes and the lighting on each way independently. The lights on the map describe OSM tags only. They do not establish a night schedule. L’Étoile Filante is gondola 198869894. L’Express du Sud is a bubble quad. Montée A through D use touring relations 13370093–13370096. Estuary shoreline comes from relation 2426031.

Lodge ways include Chalet du Sommet (391681263), Chalet Principal (391681273), Refuge du Versant Nord (391681269), Chalet de la Crete (399353473). Positive downhill lighting IDs are 200092438, 200092439, 200092445, 200092446, 200092447, 200092451, 200092453, 200092454, 200092455, 200092787, 200092789, 200092799, 200092800, 200092801, 200092805, 200092806, 200092832, 204616334, 244087689. Joining requires matching name, grade, lighting and glade tags. Routes include mapped ski tours and forest tracks. Streams and rivers use OSM waterway tags. Gaps in mapped channels are possible.

## Terrain and forest

Natural Resources Canada, [High Resolution Digital Elevation Model](https://open.canada.ca/data/dataset/957782bf-847c-4644-a757-e383c0057995), Open Government Licence – Canada. Source tiles include QC-600015-34-1m, QC-600013-29_Quebec_CotedeBeaupre-1m. The source manifest records the query, raster URLs and counts. Bare-earth 1 m samples were reprojected to EPSG 32619 and averaged to 2 m. Coverage is 97.14% of the 12 km square. All downhill and touring lines passed the 1 m interval coverage check. [Mapzen Terrarium](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) supplies distant context and 40,649 missing 10 m display cells. No coarse data supplies cliff or pitch measurements.

Candidate cliffs require 50° slope, 3 m local relief, 24 m² footprint and 4 m vertical span. Smoothed trail pitches use thresholds above 32° and 38°. They are unverified estimates. Check local access and closures. Never rely on this map for navigation or hazard assessment.

[Meta and WRI Canopy Height Maps v2](https://registry.opendata.aws/dataforgood-fb-forestsv2/) (2026), imagery © 2016 Vantor, CC BY 4.0. Quadkeys 0302310332, 0302312110. Heights are resampled, smoothed and classified at 4.5 m and 8 m. Mapped glades thin existing cover. [ESA WorldCover 2021 v200](https://esa-worldcover.org/en/data-access) supplied 223,667 missing pixels only, with 214,978 tree pixels. Contains modified Copernicus Sentinel data (2021) where used. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Conditions

[Open-Meteo model sample](https://api.open-meteo.com/v1/forecast?latitude=47.0870059,47.0753109&longitude=-70.9304963,-70.9066565&elevation=786,177&current=temperature_2m,wind_speed_10m,snowfall,cloud_cover,weather_code,visibility&hourly=temperature_2m,wind_speed_10m,snowfall,cloud_cover,weather_code,visibility&past_days=2&forecast_days=2&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch&timeformat=unixtime) under CC BY 4.0. The saved times are 2026-12-27T09:45:00.000Z and 2026-12-26T17:00:00.000Z. Summit and base readings represent lodge locations. Lift models and travel times are illustrative where OSM lacks dimensions or timing. No resort feed was queried. A later snapshot from the national weather service replaced this one. See [live weather](../../docs/live-weather.md).

## Access review · 31 December 2026

The resort tells skiers [never to venture off the trail and prohibits skiing outside its boundary](https://mont-sainte-anne.com/en/mountain-safety-and-awareness/). The map therefore shows no computed ski lines. One rectangle over the whole map in `ski-line-exclusions.json` keeps them off. It is an editorial limit, not a property line. Hike zones and cut-back lines remain as terrain estimates and give no permission to ski there.
