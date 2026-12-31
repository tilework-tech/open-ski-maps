# Station de ski Mont-Édouard · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, extract of 2026-12-27. Terrain flags have no field verification.

## References

- Osm: <https://overpass-api.de/api/interpreter>
- Boundary: relation/10672845
- Hrdem: <https://open.canada.ca/data/dataset/957782bf-847c-4644-a757-e383c0057995>
- Worldcover: ESA WorldCover 2021 v200 · CC BY 4.0
- Conditions: <https://www.montedouard.com/fr/conditions-de-montagne>
- Provincial: <https://donneesquebec.ca/recherche/dataset/produits-derives-de-base-du-lidar>
- Access: <https://www.montedouard.com/fr/faq>

## Terrain

Lidar from NRCan HRDEM. Contains information licensed under the Open Government Licence – Canada.

## Access review · 31 December 2026

The 8 computed ski lines and any way up stay on the ski area mapped in OpenStreetMap and on land that the layer below lists as open public land. `ski-line-exclusions.json` holds everything else.

- **Rules:** The resort opens the off-piste sectors of its [Haute-Route](https://www.montedouard.com/fr/decourvirhauteroute-1) to skiers who climb. The map does not show the limits of these sectors.
- **Land:** [Québec forest land tenure](https://www.donneesquebec.ca/recherche/dataset/stf) (Gouvernement du Québec, CC BY 4.0), with a 32 m margin. National parks, ecological reserves, biological refuges, leased sugar bushes and land of unclear tenure count as closed. The layer is not the legal land register.
- **Closures:** [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL 1.0) for quarries, landfills, industrial and military land, closed areas, watershed land, cliffs with a 10 m margin, and, outside the ski area, major roads (55 m) and railways (30 m). The Québec layer of [protected areas](https://geo.environnement.gouv.qc.ca/donnees/rest/services/Biodiversite/Aires_protegees/MapServer/23) (Gouvernement du Québec, CC BY 4.0) adds the reserves.
- **Not verified:** old mine openings, leases on public land, municipal bylaws, and private lots inside the mapped ski area. We found no closed drinking-water watershed, which does not prove that there is none. Hike zones and cut-back lines ignore these limits. Public ownership alone does not prove access.
