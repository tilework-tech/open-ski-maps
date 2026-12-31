# Banff Sunshine · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, Overpass extract of 2026-12-29. Terrain flags have no field verification.

## References

Read on 2026-12-29, for facts only:

- Boundary: <https://www.openstreetmap.org/way/739168515>
- Freeride zones: <https://www.skibanff.com/the-mountain/lifts-terrain/freeride-zones>
- Lift and trail names: <https://www.skibanff.com/the-mountain/mountain-report/lifts-trails-report>
- Avalanche forecast: <https://avalanche.ca/>

## Reviewed

- Delirium Dive and Wild West are on the resort’s trail list, so each zone is an expert run drawn as an outline. The 34 freeride lines inside them are not on the list. They show in Backcountry, with the gear that the resort asks for.
- Side Door is out of bounds by its mapped name, so it is a ski tour.
- OpenStreetMap gives the whole ride time of the gondola to each of its three parts. It is shared out by length.
- Skiers may enter the freeride zones only through the resort’s gates. OpenStreetMap does not map them, so the map shows none.

## Terrain

No open 1 m lidar covers this map. [NRCan MRDEM-30](https://open.canada.ca/data/en/dataset/18752265-bda3-498c-a4ba-9dfe68cb98da), a 30 m ground model, supplies all of it. The Terrain Tiles used elsewhere are wrong here: they come from a coarse model that lies about 60 m off to the side at Lake Louise, with height errors of up to 200 m in the parks, and a false step along the provincial border near Sunshine. MRDEM-30 differs from three independent models (ALOS, NASADEM and Copernicus GLO-30) by 6 to 15 m (standard deviation), and Terrain Tiles by 23 to 28 m. No cliff flags are shown.

## Live status

The status page marks each lift and run as open, closed or on standby. The map shows standby as on hold.

## Ski lines

Refreshed on 2026-12-31. [ski-line-exclusions.json](ski-line-exclusions.json) keeps the 18 computed ski lines off the ground described here. No line crosses it. Hike zones and cut-back lines still show it.

- **Closures:** The map covers Banff National Park and, in the southwest, 14% of it is Mount Assiniboine Provincial Park, where one line runs. No ban on skiing there was found. Parks Canada closes the slopes of Mount Bourgeau and Eagle Mountain above the access road for [avalanche control](https://parks.canada.ca/pn-np/mtn/securiteenmontagne-mountainsafety/avalanche/declenchementpreventif-controlareas). The exclusions hold their [outline](https://services2.arcgis.com/wCOMu5IS7YdSyPNx/arcgis/rest/services/Closures_Restrictions_Fermetures_APCA_OpenOuvert/FeatureServer/0) (Open Government Licence – Canada) and the out-of-bounds Side Door. Review limits cover Delirium Dive, the Wild West and the safety closures beside them on the [Goat’s Eye](https://www.skibanff.com/sites/default/files/2026-07/25_TrailMap_GoatsEye_web.pdf) and [Lookout](https://www.skibanff.com/sites/default/files/2026-07/SSV25_TrailMap_LookOut_web.pdf) maps, because both zones [open only at times](https://www.skibanff.com/the-mountain/lifts-terrain/freeride-zones) and need a partner and avalanche gear. Two small closures on the Standish map are not outlined. No line comes near them.
- **Other mapped ground:** from OpenStreetMap, 3 cliffs.
- **Uphill travel:** The [uphill policy](https://www.skibanff.com/safety-policies/uphill-travel) allows uphill travel only on marked routes. The config therefore sets `liftAccessOnly`, so no line needs a climb.
- **Not verified:** Review limits are drawn by hand from artistic trail maps or resort rules, so their edges are approximate. The map has no lidar and no cliff flags. A line avoids a cliff only if OpenStreetMap maps it or the coarse model is too steep there. Temporary closures and leases are not included. Nobody has checked the lines on the ground, and they give no right of access.
