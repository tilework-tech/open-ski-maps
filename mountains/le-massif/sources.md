# Le Massif de Charlevoix · Québec, Canada

## Map evidence

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Overpass extract dated 2026-12-27T09:44:29Z. The combined vectors, individual render layers, location tables and derived masks contain OSM data. Empty contribution collections remain separate. See reviewed IDs and the original query in osm.json.

Winter sports relation 8027590 uses outer way 392151496. The eight-seat [Massif Express gondola](https://liftblog.com/massif-express-le-massif-qc/) is 191007841. [Grande-Pointe Express](https://liftblog.com/grand-pointe-express-le-massif-qc/) is quad 50766723. The disused Transit gondola is omitted. Two unnamed carpets retain their way IDs. The base lodge marker uses an unnamed building by the access point in [Rando Québec’s trail sheet](https://medias.baliseqc.ca/pap.php?src=PaP_RE19_MassifCharlevoix_SentierdesCretes_1j.pdf). Its footprint association is approximate.

The Backcountry layer includes nine mapped Hors-Piste ways, including Zones 1–5 and the exit. The canopy is thinned for these wooded corridors as a visual treatment. No independent L’Abîme geometry was identified. The St. Lawrence shoreline uses relation 2427871. This map makes no claim about a record vertical drop.

Lodge ways include Chalet du Sommet (302833499), Chalet de la Base (300484454). Positive downhill lighting IDs are absent. Joining requires matching name, grade, lighting and glade tags. Routes include mapped ski tours and forest tracks. Streams and rivers use OSM waterway tags. Gaps in mapped channels are possible.

## Terrain and forest

Gouvernement du Québec, Ministère des Ressources naturelles et des Forêts, [Lidar – Modèles numériques](https://www.donneesquebec.ca/recherche/dataset/produits-derives-de-base-du-lidar), CC BY 4.0. MNT values outside official tile polygons are masked before analysis. The federal data at map center had 2 m spacing. Source tiles include 21M07SE, 21M02NE. The source manifest records the query, raster URLs and counts. Bare-earth 1 m samples were reprojected to EPSG 32619 and averaged to 2 m. Coverage is 72.42% of the 12 km square. All downhill and touring lines passed the 1 m interval coverage check. [Mapzen Terrarium](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) supplies distant context and 397,115 missing 10 m display cells. No coarse data supplies cliff or pitch measurements.

Candidate cliffs require 50° slope, 3 m local relief, 24 m² footprint and 4 m vertical span. Smoothed trail pitches use thresholds above 32° and 38°. They are unverified estimates. Check local access and closures. Never rely on this map for navigation or hazard assessment.

[Meta and WRI Canopy Height Maps v2](https://registry.opendata.aws/dataforgood-fb-forestsv2/) (2026), imagery © 2016 Vantor, CC BY 4.0. Quadkeys 0302310330, 0302310332, 0302310331, 0302310333. Heights are resampled, smoothed and classified at 4.5 m and 8 m. Mapped glades thin existing cover. [ESA WorldCover 2021 v200](https://esa-worldcover.org/en/data-access) supplied 0 missing pixels only, with 0 tree pixels. Contains modified Copernicus Sentinel data (2021) where used. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Conditions

[Open-Meteo model sample](https://api.open-meteo.com/v1/forecast?latitude=47.2791899,47.2779619&longitude=-70.6089638,-70.5747576&elevation=712,54&current=temperature_2m,wind_speed_10m,snowfall,cloud_cover,weather_code,visibility&hourly=temperature_2m,wind_speed_10m,snowfall,cloud_cover,weather_code,visibility&past_days=2&forecast_days=2&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch&timeformat=unixtime) under CC BY 4.0. The saved times are 2026-12-27T09:45:00.000Z and 2026-12-26T17:00:00.000Z. Summit and base readings represent lodge locations. Lift models and travel times are illustrative where OSM lacks dimensions or timing. No resort feed was queried. A later snapshot from the national weather service replaced this one. See [live weather](../../docs/live-weather.md).

## Access review · 31 December 2026

The 8 computed ski lines stay on the ski area mapped in OpenStreetMap. `ski-line-exclusions.json` holds everything else.

- **Rules:** The resort allows climbs [on designated routes only](https://www.lemassif.com/en/activities-events/charlevoix-attractions/backcountry-off-piste) and opens an off-piste area on Mont à Liguori, north of the ski area. The map does not show the limits of that area, so the lines stay inside the ski area. `liftAccessOnly` therefore keeps the lines on ground that needs no climb.
- **Land:** Nothing outside the ski area is open to the lines, so no ownership layer decides them.
- **Closures:** [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL 1.0) for quarries, landfills, industrial and military land, closed areas, watershed land, cliffs with a 10 m margin, and, outside the ski area, major roads (55 m) and railways (30 m). The Québec layer of [protected areas](https://geo.environnement.gouv.qc.ca/donnees/rest/services/Biodiversite/Aires_protegees/MapServer/23) (Gouvernement du Québec, CC BY 4.0) adds the reserves.
- **Not verified:** old mine openings, leases on public land, municipal bylaws, and private lots inside the mapped ski area. We found no closed drinking-water watershed, which does not prove that there is none. Hike zones and cut-back lines ignore these limits. Public ownership alone does not prove access.
