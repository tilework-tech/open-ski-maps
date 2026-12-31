# Granite Peak Ski Area · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Extract and checks dated 2026-12-31.

- The [USGS 3DEP](https://www.usgs.gov/3d-elevation-program) survey WI_Statewide_2021_B21 covers the whole map at 1 m.
- The resort’s [report](https://www.skigranitepeak.com/mountain-info/mountain-report) lists six terrain parks: Aspen, Gem Stone, Red Quartz, Sky High, The Grom Park and Upper Dusky. OpenStreetMap tags Aspen and Sky High as freeride, and Gem Stone and Red Quartz as runs, so the config marks all four as parks. Aspen and Sky High have no grade.
- OpenStreetMap misspells [Sidewinder](https://www.openstreetmap.org/way/730208089).
- The ski area leases its ground in [Rib Mountain State Park](https://dnr.wisconsin.gov/topic/parks/ribmt). Skiing downhill outside of the lease is [not allowed](https://docs.legis.wisconsin.gov/code/admin_code/nr/001/45/13/10m) (NR 45.13(10m)). The map does not offer Backcountry, because no slope beside the lifts is large enough. The config also sets `navigation` to `false`, so that a later change of that limit cannot draw ski lines in the park.
- The report has an icon for each lift and run, and only its words have a date, so the map calls it undated. The time on the snow page is that of the visit. It lists some runs under two lifts, and both rows must agree. It spells four names its own way: Frosty Carpet, Carmie’s Couloir, Mamma Mie and Wedge Wood.
