# Palisades Tahoe · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, Overpass extract of 2026-12-29. Terrain flags have no field verification.

## References

Read on 2026-12-29, for facts only:

- Boundaries: <https://www.openstreetmap.org/relation/13336421> (Olympic Valley) and <https://www.openstreetmap.org/relation/6704136> (Alpine Meadows)
- Treeline Cirque: <https://snowbrains.com/treeline-cirque-alpine-meadows-opens/>
- Avalanche forecast: <https://www.sierraavalanchecenter.org/>

## Reviewed

- OpenStreetMap maps Olympic Valley and Alpine Meadows as two ski areas, joined by the Base to Base Gondola. A box in the config holds both, so one map shows both.
- OpenStreetMap maps no backcountry gate, so the map shows none.
- The resort’s rental office is not a lodge and is left out.

## Terrain

USGS 3DEP 1 m lidar covers the whole map: CA_SierraNevada_B22. A scan of the grid found no spikes, false steps or lake pits.

## Live status

None. The report page loads its status from a service that needs a key.

## Ski lines

- The search found 18 lines. `ski-line-exclusions.json` (ODbL) holds everything outside the ski area mapped in OSM and 40 m around the runs and lifts, as rectangles of 20 m cells, so no line leaves it.
- The resort says that [uphill and backcountry travel is not permitted](https://blog.palisadestahoe.com/?p=10191) at either mountain. The post has no date, and no newer rule on leaving the ski area was found. Its [current policy](https://www.palisadestahoe.com/footer/safety/year-round-policies) allows no uphill traffic, so `liftAccessOnly` keeps every line on ground reached by lift, without a way up.
- The private [White Wolf](https://www.openstreetmap.org/relation/10622234) land between the two mountains lies outside both mapped ski areas. The first lines from this search crossed it.
- Every line and way up was tested against industrial, quarry, landfill, military and cliff features in OSM, private and closed ground there outside the ski area, major roads and railways, [Superfund sites](https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services/FAC_Superfund_Site_Boundaries_EPA_Public/FeatureServer/0), [mine features](https://energy.usgs.gov/arcgis/rest/services/Hosted/USMin_Prospect_and_mine_related_map_features/FeatureServer), [military land](https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/MIRTA_Polygons_A_view/FeatureServer/0) and [tribal land](https://biamaps.geoplatform.gov/server/rest/services/DivLTR/BIA_AIAN_National_LAR/FeatureServer/0). None touches any of them.
- Checked on 31 December 2026. No water agency's closure map was found for this area, and forest closure orders in California have no public map layer, so check posted closures. Hike zones and cut-back lines still cover closed and private land. Public ownership alone does not prove access.
