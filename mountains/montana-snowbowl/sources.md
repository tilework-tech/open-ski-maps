# Montana Snowbowl · source notes

Reviewed 30 December 2026. Map features and building outlines © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0.

[USGS 3DEP](https://www.usgs.gov/3d-elevation-program) 1 m lidar (public domain) from `MT_Statewide_Phase3_2021_B21`. Weather uses the summit and base NWS forecasts and [station KMSO](https://api.weather.gov/stations/KMSO) observations. The station can be far from the slopes.

The [base facilities](https://montanasnowbowl.com/building-rentals-and-policies/) include Last Run Inn and the day lodge. The OSM alpine hut beside the ski shop is the day lodge. The [trail report](https://www.montanasnowbowl.com/trails-report/index.php) identifies the rope tow. Scheduled chair hours give no opening status. Only the explicit Groomed mark counts for grooming.

The exclusion grid covers the private base and conservatively leaves out the Rattlesnake Wilderness and National Recreation Area. This does not imply that the entire recreation area is closed. Follow the [uphill policy](https://montanasnowbowl.com/safety-and-policies/).

## Ski line review

Checked each complete line against OSM private and no-access areas, military land, industry, landfills, quarries and mines, [Montana parcels and public lands](https://msl.mt.gov/geoinfo/msdi/cadastral/), and [Montana DEQ](https://gis.mtdeq.us/hosting/rest/services/Hosted) abandoned mine areas and problem sites, opencut permits and active and closed hard-rock permits. Reviewed the [source-water assessment](https://deq.mt.gov/files/Water/WPB/NRISReports/MT0000844.pdf) and found no closed watershed crossing. Temporary forest orders could not be verified.

The exclusion file groups 100 m review cells into rectangles. It keeps ski lines on land identified as Forest Service or BLM land, excluding uncertain parcels. The review used 60 m around OSM hazards and 70 m around state mine features, then a 20 m margin before marking intersecting cells. The rectangles are conservative search limits. They omit parcel records and mine geometry. Hike zones and cut-back lines still describe terrain only.

Checked again on 2026-12-31, when the lines were computed with the search that starts at lifts and runs. None of the 18 lines, or their ways up, leaves the [ski area](https://www.openstreetmap.org/way/1335348646), except onto land that is federal in the [Surface Management Agency layer](https://gis.blm.gov/arcgis/rest/services/lands/BLM_Natl_SMA_LimitedScale/MapServer/1) of the Bureau of Land Management, the [ownership layer](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_BasicOwnership_01/MapServer/0) of the Forest Service and [Montana public lands](https://msl.mt.gov/geoinfo/msdi/cadastral/). The exclusions now also hold the private land outside the ski area from the two federal layers. The exclusions also hold the [Flathead Reservation](https://www.openstreetmap.org/relation/10000473), where skiing needs a [tribal license](https://cskt.org/wp-content/uploads/2026/03/2026-2027_NonMembers_Pdf.pdf). State parcels list all land under the lines outside the ski area as federal.
