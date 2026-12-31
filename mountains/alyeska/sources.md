# Alyeska Resort · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Extract and checks dated 2026-12-29.

- The [ski area](https://www.openstreetmap.org/way/934351306) outline leaves out the Wade’s Way carpet, so a box around the resort decides what belongs to it. A separate search found no mapped backcountry gate. The resort has a [closed boundary](https://www.alyeskaresort.com/ski-patrol/).
- The [Tanaka chair](https://www.openstreetmap.org/way/184077718) no longer runs and is left out. OSM does not say where the mid-station of Chair 7 is, so the map does not show one.
- The 2015 Anchorage [USGS 3DEP](https://www.usgs.gov/3d-elevation-program) survey covers 99% of the terrain at 1 m. The national 1 m catalog does not list it, so `usgsSurveys` names it. USGS 10 m data fills the rest. The lidar has no pits or spikes above 3 m.
- NWS lists no station for this forecast cell. Observations come from [Portage Glacier](https://api.weather.gov/stations/PATO), 24 km away and the nearest that reports clouds. It is at sea level and windier than the resort.
- The resort’s website answers programs with a bot challenge, so the map has no live lift or trail status.
- The resort has a [closed boundary](https://www.alyeskaresort.com/ski-patrol/), so `ski-line-exclusions.json` (ODbL) keeps the computed ski lines inside the [ski area](https://www.openstreetmap.org/way/934351306). It also holds a mapped cliff and a private helipad. `liftAccessOnly` keeps the lines on ground that a lift serves, without a way up. Of the 40 lines published before, 34 left the ski area. None of the 18 lines does now. The land around it is private, municipal, state and national forest land. Hike zones and cut-back lines still show the closed ground. Public ownership alone does not prove access. Nobody has checked the lines on the ground.
- We could not confirm the winter uphill policy, because the resort's website blocks automated access. Parts of the ski area open only through gates. The lines do not take them into account.
- On 31 December 2026 we also checked PAD-US access, EPA Superfund boundaries, USGS mines and watersheds, Bureau of Indian Affairs land, and the quarries, landfills, industrial, military and closed areas of OSM. We found no other closure, but some forest order pages were not available.
