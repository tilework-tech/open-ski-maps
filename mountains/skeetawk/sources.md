# Skeetawk · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Extract and checks dated 2026-12-31.

- **Status:** the [website](https://www.skeetawk.com) said on 30 December 2026 that the hill is open, with few runs.
- The [chair](https://www.openstreetmap.org/way/881053565) is a triple of 2020 that the resort calls Lift 1. It is the only chair. [Lift 2](https://skeetawk.com/lift2) is a plan. The beginner conveyor is not in OpenStreetMap, so the map leaves it out.
- OpenStreetMap has Stewart's Drop where the [trail map](https://skeetawk.com/trail-map) has Stuart's Drop. The config follows the trail map. No lines or ratings come from the resort.
- The base building is a [yurt](https://skeetawk.com/info). The only [round building](https://www.openstreetmap.org/way/1023086865) at the foot of the chair is 12 m wide.
- The [hours](https://skeetawk.com/hours-events) include evenings under lights. OpenStreetMap does not say which runs are lit.
- The national 1 m catalog omits the 2019 Matanuska-Susitna survey of [USGS 3DEP](https://www.usgs.gov/3d-elevation-program), so `usgsSurveys` names it. Its heights are in US survey feet, and the build converts them. It covers 96% of the terrain. Compared with the USGS 10 m model, the heights differ by 1.3 m (standard deviation).
- Skeetawk [allows no uphill travel](https://skeetawk.com/backcountry-access) inside its operating boundary, apart from a marked route for backcountry users. A note says so. The lift climbs only 87 m, so the map does not qualify for Backcountry and computes no ski lines. `liftAccessOnly` guards against a way up if that ever changes.
- NWS lists no station for this forecast cell. Observations come from [Palmer airport](https://api.weather.gov/stations/PAAQ), 18 km away on the valley floor.
- The map shows no live status. This hill is outside the resorts that the project reads.
