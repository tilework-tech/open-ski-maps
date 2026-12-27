# Contributing

Local knowledge is what this project needs most. Small pull requests are welcome, including a single glade.

## Add a trail, glade, place or backcountry line

1. Open the layer in `mountains/<mountain>/`:

   | File | Contents | Shape | Required properties |
   | --- | --- | --- | --- |
   | `trails.geojson` | Named trails | LineString or Polygon | `name`, `difficulty`, `source` |
   | `glades.geojson` | Tree skiing inside the boundary | LineString or Polygon | `name`, `difficulty`, `source` |
   | `backcountry.geojson` | Lines and zones outside the boundary | LineString or Polygon | `name`, `difficulty`, `egress`, `source` |
   | `pois.geojson` | Lodges, food, patrol, parking, viewpoints | Point | `name`, `kind`, `source` |

2. Add a feature to `features`. [geojson.io](https://geojson.io) can draw the shape for you.

   ```json
   {
     "type": "Feature",
     "properties": {
       "name": "Your glade",
       "difficulty": "black",
       "source": "My GPS track, February 2026"
     },
     "geometry": { "type": "LineString", "coordinates": [[-72.81, 43.61], [-72.811, 43.612]] }
   }
   ```

3. Run `npm run check:mountains`, or open the pull request and let the checks run.

Details:

- Coordinates are longitude first, then latitude.
- `difficulty` is `green`, `blue`, `black` or `double-black`.
- `kind` is `summit`, `lodge`, `restaurant`, `patrol`, `parking`, `viewpoint` or `other`.
- `egress` says how skiers get back to a lift or road. Backcountry entries can also list `hazards`, such as `["cliff band at 900 m"]`.
- `notes` is optional on every feature. Other properties are rejected, so typing mistakes do not lose data.

## Where data may come from

Use your own GPS tracks, your own visits, or public-domain data such as USGS. Say which in `source`.

Do not copy from resort trail maps, guidebooks or commercial apps.

Do not add OpenStreetMap data to these files either. They are MIT licensed, and OpenStreetMap data must stay under the Open Database License (ODbL). Anything the project derives from OpenStreetMap goes in separate files marked ODbL, with credit to OpenStreetMap contributors.

## Before you share a backcountry line

- Leave out lines that cross closed terrain or private land without permission.
- Describe hazards plainly. Someone may read your entry before skiing it.
- Leave out unofficial glades if the people who maintain them want them kept quiet.

## Add a mountain

1. Add one object to [mountains/index.json](mountains/index.json). Set a unique lowercase, hyphenated `slug`, `name`, two-letter `state`, `region` (VT, NH, ME, NY, SNE or QC), `center` as [longitude, latitude], `status` (queued or planned), `vertical` in feet, numeric `trails` and `lifts`, booleans `glades` and `night`, and a `source` URL. See [data provenance](mountains/DATA.md). The site computes straight-line miles and 3D availability.
2. To add MIT contribution layers, copy only the root `mountain.json` and four GeoJSON files from Killington. Set the new ID to the folder name and replace the metadata and contents with the new mountain’s data. All features must fall within its bounds. **Never copy another mountain’s pack.**
3. To activate the 3D view, place the new mountain’s baked v6 files under `mountains/<slug>/pack/`. This works without the contribution layers. [Required filenames](mountains/schema/pack-files.json) are shared between the registry and the file check. No edits to the UI or status are necessary. Rebuild after adding or replacing pack files.
4. Run `npm run check:mountains`, then verify the pin, row, deep link and switcher. The file check verifies presence. Inspect the data and rendering separately.

### Import a Vermont Wave 2 pack

After registering the slug, run `npm run import:pack -- /path/to/mountains/<slug>` with the complete unpacked v1 directory. This adapter expects the Wave 2 presentation, lift specifications and source records. It keeps the local projection from `config.json`, resolves place labels against the vectors and writes the viewer files and source notes. Review the weather and data credits for other sources. It refuses to overwrite an existing pack. Run the checks above and rebuild.

### Render pack inputs

- `mountain.json` holds a unique `id`, `latitude`, `longitude`, `eastScale` and `southScale` in meters per degree. Local X increases east and Z south. Include reviewed access metadata when available.
- `field.json` stores base64 zlib grids. The inner 1201 × 1201 grid has 10 m cells. Heights (`h`) and the distant 321 × 321 grid (`far`, 125 m cells) are little-endian uint16 quarter meters. Inner `slope` (thirds of degrees) and `flags` are uint8.
- `osm.json` contains projected `trails`, `lifts`, `offmap`, `roads`, `buildings` and `water` arrays. Keep data under the appropriate license. Provide matching 3072 × 3072 `cover.png` and `lighting.png` masks and a `snapshot.json` with today and previous weather reports. Use Killington as the field reference.
- Optional `notes.json` supplies curated notes. Optional `scene.json` supplies camera presets, area jumps, labels with official URLs, lodge descriptions, model overrides, reviewed sample closures, weather locations and credits. Without a scene the engine starts in Overview. See [web architecture](web/docs.md).

## Change code

Run `npm test` and `npm run build` before you open a pull request. Add a test when you change behavior. [AGENTS.md](AGENTS.md) lists the rules that are easy to miss.
