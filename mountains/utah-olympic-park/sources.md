# Utah Olympic Park · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Extract and checks dated 2026-12-31.

- **Status:** the operator calls it [an athletic training facility, not a ski resort](https://utaholympiclegacy.org/2025-utah-olympic-park-uphill-season-pass-policy/). It has real downhill runs and lifts, so it is on the map. Teams train on them. The West Peak terrain is [not open to the general public](https://www.kpcw.org/summit-county/2023-03-01/west-peak-expansion-formally-opens-at-the-utah-olympic-park), and no public lift ticket was found for the rest.
- **Lifts:** OpenStreetMap calls [Game Changer](https://www.openstreetmap.org/way/844372243) the West Peak Lift. It is a [high-speed quad](https://www.skiresort.com/en/ski-resort/utah-olympic-park/ski-lifts/). The Nordic chair runs beside the ski jumps.
- **Runs:** three runs beside the Alpine chair have no name in OpenStreetMap. The map leaves out the West Peak lines that OpenStreetMap still tags as under construction, because no source confirms where they ended up. The training run Axios is not in OpenStreetMap by that name. Ski jumps, zip lines and the unnamed freestyle ramps are left out.
- **Lodge:** OpenStreetMap lacks the Joe Quinney Welcome Center. Its outline is BUILD_ID 51142906 of [USA Structures](https://www.arcgis.com/home/item.html?id=0ec8512ad21e4bb987d7e848d14e7e24), CC BY 4.0, the building where OpenStreetMap places both museums.
- **Access:** the [uphill season pass](https://utaholympiclegacy.org/2025-utah-olympic-park-uphill-season-pass-policy/) gives no lift access and keeps people off the training runs. The park treats access from its land to the private land around it as trespassing. `navigation` is therefore `false` and `reviewedRoutesOnly` is `true`, so the map shows no way out.
- **Night skiing:** West Peak has lights for training only, so the map claims none.
- **Weather:** the nearest station is a road sensor that reports no clouds, so the map uses [Heber Valley Airport](https://api.weather.gov/stations/KHCR).
- [USGS 3DEP](https://www.usgs.gov/3d-elevation-program) 1 m lidar: UT_StatewideNCentral_2020_A20, NV_USFSR4_D23 and UT_Central_QL1_B1_2018.
