# Station touristique du Massif du Sud · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, extract of 2026-12-27. Terrain flags have no field verification.

## References

- Osm: <https://overpass-api.de/api/interpreter>
- Boundary: way/1594098691
- Hrdem: <https://open.canada.ca/data/dataset/957782bf-847c-4644-a757-e383c0057995>
- Worldcover: ESA WorldCover 2021 v200 · CC BY 4.0
- Conditions: <https://massifdusud.net/fr/blog/nouveautes>
- Provincial: <https://donneesquebec.ca/recherche/dataset/produits-derives-de-base-du-lidar>
- Access: <https://massifdusud.net/fr/activites/randonnee-alpine>
- Park: <https://massifdusud.net/fr/activites/ski-de-montagne-parc-du-massif-du-sud>
- Lodge: <https://massifdusud.net/fr/evenements/quality-ski-time-presentation-de-films-de-ski-propulsee-par-salomon>

## Terrain

Lidar from NRCan HRDEM. Contains information licensed under the Open Government Licence – Canada. Lidar © Gouvernement du Québec, Ministère des Ressources naturelles et des Forêts.

## Access review · 31 December 2026

The 8 computed ski lines stay on the ski area mapped in OpenStreetMap and on land that the layer below lists as open public land. `ski-line-exclusions.json` holds everything else.

- **Rules:** The resort has [four marked climbing trails](https://massifdusud.net/fr/activites/randonnee-alpine). The regional park around it opens [two zones to skiers with a park pass](https://massifdusud.com/en/activities/backcountry-skiing/). The map does not show the limits of these zones. `liftAccessOnly` therefore keeps the lines on ground that needs no climb.
- **Land:** [Québec forest land tenure](https://www.donneesquebec.ca/recherche/dataset/stf) (Gouvernement du Québec, CC BY 4.0), with a 32 m margin. National parks, ecological reserves, biological refuges, leased sugar bushes and land of unclear tenure count as closed. The layer is not the legal land register.
- **Closures:** [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL 1.0) for quarries, landfills, industrial and military land, closed areas, watershed land, cliffs with a 10 m margin, and, outside the ski area, major roads (55 m) and railways (30 m). The Québec layer of [protected areas](https://geo.environnement.gouv.qc.ca/donnees/rest/services/Biodiversite/Aires_protegees/MapServer/23) (Gouvernement du Québec, CC BY 4.0) adds the reserves.
- **Not verified:** old mine openings, leases on public land, municipal bylaws, and private lots inside the mapped ski area. We found no closed drinking-water watershed, which does not prove that there is none. Hike zones and cut-back lines ignore these limits. Public ownership alone does not prove access.
