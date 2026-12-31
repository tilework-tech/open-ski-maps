# Map data licenses

This covers the map packs. The GeoJSON contribution layers use the repository's MIT license.

- `*/pack/trails.json`, `lifts.json`, `backcountry.json`, `lodges.json`, `streams.json` and `roads.json` contain information from [OpenStreetMap](https://www.openstreetmap.org/copyright) and are available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
- Computed ski lines and cut-back lines in `*/pack/navigation.json` use OpenStreetMap data and remain under ODbL 1.0. Each outline in `*/ski-line-exclusions.json` names its own source and license: OpenStreetMap under ODbL 1.0, a dataset of a U.S. government agency (public domain), or a dataset of British Columbia (Open Government Licence – British Columbia).
- Some buildings in `lodges.json` come from other sources. Each keeps its own license, and the map's credits name it:
  - Microsoft Building Footprints, ODbL 1.0, or CDLA Permissive 2.0 where the map says so.
  - FEMA USA Structures. The maps that use the ArcGIS edition take it under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
  - The New York State building footprints, which name no license.
  - City of Greater Sudbury rooflines, under the [Open Data Licence – City of Greater Sudbury](https://www.greatersudbury.ca/city-hall/open-government/open-data/licence/).
  - Outlines drawn over USGS National Map imagery (public domain), one of them placed with a Maine E911 address point (no restrictions on use).
  - Roofs estimated from NRCan HRDEM (Open Government Licence – Canada).
- One lift position in `lifts.json` at Mont-Bellevue was read from the GéoMont 2023 orthophoto, CC BY 4.0.
- The lines of Highline at Spirit Mountain and Chair 3 at Wild Mountain in `lifts.json` were read from USDA NAIP aerial imagery of 2025, public domain.
- `config.json`, `notes.json` and `sources.md` are written by contributors and available under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/), except for the coordinates, names and IDs that come from OpenStreetMap. Those stay under the ODbL 1.0.
- Elevation comes from USGS 3DEP and the archived National Elevation Dataset (public domain), NRCan HRDEM and MRDEM (Open Government Licence – Canada), the Gouvernement du Québec (CC BY 4.0), LidarBC ([Open Government Licence – British Columbia](https://www2.gov.bc.ca/gov/content/data/open-data/open-government-licence-bc)), the Ontario DTM (Open Government Licence – Ontario), the GeoNOVA DEM (Open Government Licence – Nova Scotia) and [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/). Streams include USGS 3DHP (public domain).
- `canopy.bin` adapts Meta and WRI Canopy Height Maps v2 (2026), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), imagery © 2016 Vantor. Gaps use ESA WorldCover 2021 v200, CC BY 4.0.
- `weather.json` is estimated from the National Weather Service, public domain, or from Environment and Climate Change Canada, [ECCC Data Services End-use Licence](https://eccc-msc.github.io/open-data/en/licence/).

Each `mountain.json` lists the credits that apply to it.
