# Mont Adstock · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, extract of 2026-12-27. Terrain flags have no field verification.

## References

- Hrdem: <https://open.canada.ca/data/dataset/957782bf-847c-4644-a757-e383c0057995>
- Osm: <https://overpass-api.de/api/interpreter>
- Worldcover: ESA WorldCover 2021 v200 · CC BY 4.0
- Boundary: OSM way/1580785155 · reviewed piste and lift IDs
- Conditions: <https://montadstock.ca/cartes-des-sentiers-et-conditions/>
- Operator · sources: <https://montadstock.ca/cartes-des-sentiers-et-conditions/>
- Operator · sources: <https://montadstock.ca/hors-piste/>
- Operator · sources: <https://montadstock.ca/ski-et-planche-a-neige/>
- Provincial: <https://donneesquebec.ca/recherche/dataset/produits-derives-de-base-du-lidar>

## Terrain

Lidar from NRCan HRDEM. Contains information licensed under the Open Government Licence – Canada. Lidar © Gouvernement du Québec, Ministère des Ressources naturelles et des Forêts.

## Access review · 31 December 2026

No computed ski line is left. The search may use only the ski area mapped in OpenStreetMap. `ski-line-exclusions.json` holds everything else.

- **Rules:** [Québec’s code of conduct for ski areas](https://www.quebec.ca/tourisme-loisirs-sport/securite-loisir-sport/reglementation/reglementation-securite-ski-alpin) tells skiers never to leave the marked runs. The resort opens [one off-piste sector on the east side and sets the climbing trails](https://montadstock.ca/hors-piste/). `liftAccessOnly` therefore keeps the lines on ground that needs no climb.
- **Land:** Nothing outside the ski area is open to the lines, so no ownership layer decides them.
- **Closures:** [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL 1.0) for quarries, landfills, industrial and military land, closed areas, watershed land, cliffs with a 10 m margin, and, outside the ski area, major roads (55 m) and railways (30 m). The Québec layer of [protected areas](https://geo.environnement.gouv.qc.ca/donnees/rest/services/Biodiversite/Aires_protegees/MapServer/23) (Gouvernement du Québec, CC BY 4.0) adds the reserves.
- **Not verified:** old mine openings, leases on public land, municipal bylaws, and private lots inside the mapped ski area. We found no closed drinking-water watershed, which does not prove that there is none. Hike zones and cut-back lines ignore these limits. Public ownership alone does not prove access.
